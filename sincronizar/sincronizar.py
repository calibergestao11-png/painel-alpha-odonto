"""Leva os números do painel do MySQL da Hostinger para o Supabase.

No MySQL só consulta. O registro da execução (log) pode ser público, por isso
nunca mostra valores, nomes nem dados de conexão.
"""
import datetime
import json
import os
import sys
import urllib.error
import urllib.request

import pymysql

# ---- Regras do negócio ----
EMPRESA = 1
VENDA = ["2.2.01", "2.2.04"]
DEVOLUCAO = ["2.3.01", "2.3.05"]      # descontadas do faturamento
ORCAMENTO = ["2.1.03"]
PEDIDO = ["2.1.01"]
STATUS_PENDENTE = ["D"]               # coluna STATUSPEDIDO
LIQUIDO = ("(COALESCE(VALORBRUTO,0) - COALESCE(VALORDESC,0)"
           " - COALESCE(VALORDESCITENS,0) - COALESCE(VALORDESP,0))")
ATIVO = "CODEMPRESA = %s AND _removido_em IS NULL AND COALESCE(STATUS,'') <> 'C'"

SEGREDOS = ("MYSQL_HOST", "MYSQL_BANCO", "MYSQL_USUARIO", "MYSQL_SENHA",
            "SUPABASE_URL", "SUPABASE_SECRET_KEY")


class Falha(Exception):
    """Erro com mensagem que pode aparecer no log."""


class SemFuncao(Falha):
    """O banco do painel ainda não tem a função chamada."""


def conectar(env, ssl=True):
    try:
        return pymysql.connect(
            host=env["MYSQL_HOST"], port=int(env.get("MYSQL_PORTA") or 3306),
            user=env["MYSQL_USUARIO"], password=env["MYSQL_SENHA"],
            database=env["MYSQL_BANCO"], charset="utf8mb4", connect_timeout=20,
            read_timeout=300,
            **({"ssl": {"check_hostname": False, "verify_mode": "none"}} if ssl else {"ssl_disabled": True}))
    except pymysql.err.OperationalError as e:
        if ssl and e.args[0] == 2026:  # servidor sem criptografia
            return conectar(env, ssl=False)
        dica = {1045: "usuário ou senha recusados, ou acesso remoto não liberado",
                1044: "usuário sem acesso a esse banco", 1049: "banco não encontrado",
                2003: "servidor não respondeu; confira o endereço e o acesso remoto"}
        raise Falha(f"MySQL, código {e.args[0]}: {dica.get(e.args[0], 'falha na conexão')}") from None


def novos_clientes(linhas):
    """Clientes novos por mês de cadastro e vendedor: quantos foram cadastrados e quantos já compraram nesse mesmo mês.

    linhas: (cliente, mês do cadastro, tipo do movimento, vendedor, mês do movimento), em ordem de data; movimento nulo
    para quem não tem. O cadastro no ERP não diz de quem é o cliente: vale o vendedor do primeiro movimento até o fim do
    mês do cadastro e, na compra, o da primeira venda do mês. Cada cliente conta uma vez.
    """
    cadastro, compra = {}, {}
    for cliente, mes, tipo, ven, mes_mov in linhas:
        if not cadastro.get((mes, cliente)):
            cadastro[mes, cliente] = ven or ""
        if tipo in VENDA and mes_mov == mes:
            compra.setdefault((mes, cliente), ven or "")
    total = {}
    for campo, quem in (("cadastrados", cadastro), ("compraram", compra)):
        for (mes, _), ven in quem.items():
            linha = total.setdefault((mes, ven), {"mes": mes, "ven": ven, "cadastrados": 0, "compraram": 0})
            linha[campo] += 1
    return list(total.values())


def ler(con):
    def consulta(sql, args):
        with con.cursor() as c:
            c.execute(sql, args)
            return c.fetchall()

    with con.cursor() as c:  # todas as leituras na mesma foto do banco
        c.execute("SHOW STATUS LIKE 'Ssl_cipher'")
        if not (c.fetchone() or ("", ""))[1]:
            print("Aviso: a conexão com o MySQL está sem criptografia.")
        c.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        c.execute("START TRANSACTION READ ONLY")

    vendedores = consulta(
        "SELECT CODVEN, TRIM(NOME) FROM erp_tvendedor WHERE CODEMPRESA = %s AND _removido_em IS NULL",
        [EMPRESA])
    vendas = consulta(
        f"""SELECT DATE(DATAEMISSAO), COALESCE(CODVEN1,''), SUM(CODTMV IN %s),
                   SUM(IF(CODTMV IN %s, 1, -1) * {LIQUIDO})
            FROM erp_tmov WHERE {ATIVO} AND CODTMV IN %s AND DATAEMISSAO IS NOT NULL
            GROUP BY 1, 2""",
        [VENDA, VENDA, EMPRESA, VENDA + DEVOLUCAO])
    orcamentos = consulta(
        f"""SELECT DATE(DATAEMISSAO), COALESCE(CODVEN1,''), COUNT(*),
                   SUM(COALESCE(STATUSPEDIDO,'') IN %s),
                   SUM(IF(COALESCE(STATUSPEDIDO,'') IN %s, {LIQUIDO}, 0))
            FROM erp_tmov WHERE {ATIVO} AND CODTMV IN %s AND DATAEMISSAO IS NOT NULL
            GROUP BY 1, 2""",
        [STATUS_PENDENTE, STATUS_PENDENTE, EMPRESA, ORCAMENTO])
    abertos = consulta(
        f"""SELECT IDMOV, DATE(DATAEMISSAO), CODCFO, COALESCE(CODVEN1,''), {LIQUIDO}
            FROM erp_tmov WHERE {ATIVO} AND CODTMV IN %s AND STATUSPEDIDO IN %s AND DATAEMISSAO IS NOT NULL""",
        [EMPRESA, ORCAMENTO, STATUS_PENDENTE])
    clientes = dict(consulta(
        """SELECT CODCFO, COALESCE(NULLIF(TRIM(NOMEFANTASIA),''), TRIM(NOME))
           FROM erp_fcfo WHERE CODEMPRESA = %s AND _removido_em IS NULL""", [EMPRESA]))
    novos = consulta(
        """SELECT c.CODCFO, DATE_FORMAT(c.DATACRIACAO, '%%Y-%%m'), m.CODTMV, m.CODVEN1, DATE_FORMAT(m.DATAEMISSAO, '%%Y-%%m')
           FROM erp_fcfo c LEFT JOIN erp_tmov m ON m.CODCFO = c.CODCFO AND m.CODEMPRESA = c.CODEMPRESA
             AND m._removido_em IS NULL AND COALESCE(m.STATUS,'') <> 'C' AND m.CODTMV IN %s
             AND m.DATAEMISSAO < LAST_DAY(c.DATACRIACAO) + INTERVAL 1 DAY
           WHERE c.CODEMPRESA = %s AND c._removido_em IS NULL AND c.DATACRIACAO IS NOT NULL AND COALESCE(c.TIPO,'') <> 'F'
           ORDER BY m.DATAEMISSAO, m.IDMOV""", [VENDA + PEDIDO + ORCAMENTO, EMPRESA])
    origem = consulta("SELECT MAX(_atualizado_em) FROM erp_tmov", [])[0][0]
    if not vendas:
        raise Falha("a consulta de vendas voltou vazia; nada foi alterado no Supabase")
    return {
        "vendedores": [{"cod": c, "nome": n or f"Vendedor {c}"} for c, n in vendedores],
        "vendas": [{"dia": d, "ven": v, "qtd": int(q), "valor": x} for d, v, q, x in vendas],
        # Um total por dia. A coluna se chama "mes" porque antes era um por mês.
        "orcamentos": [{"mes": m, "ven": v, "emitidos": n, "pendentes": int(p), "valor_pendente": x}
                       for m, v, n, p, x in orcamentos],
        "abertos": [{"id": i, "data": d, "cliente": clientes.get(c) or "Sem cliente", "ven": v, "valor": x}
                    for i, d, c, v, x in abertos],
        "novos": novos_clientes(novos),
        "origem_em": origem,
    }


def texto(v):
    return v.isoformat() if isinstance(v, (datetime.date, datetime.datetime)) else str(v)


def gravar(env, funcao, dados):
    chave = env["SUPABASE_SECRET_KEY"].strip()
    cab = {"apikey": chave, "Content-Type": "application/json"}
    if chave.startswith("eyJ"):  # chave service_role antiga
        cab["Authorization"] = f"Bearer {chave}"
    pedido = urllib.request.Request(
        env["SUPABASE_URL"].strip().rstrip("/") + "/rest/v1/rpc/" + funcao,
        json.dumps(dados, default=texto).encode(), cab)
    try:
        urllib.request.urlopen(pedido, timeout=120).close()
    except urllib.error.HTTPError as e:
        try:
            codigo = json.load(e).get("code", "")
        except ValueError:
            codigo = ""
        if codigo == "PGRST202":
            raise SemFuncao("Supabase: função não encontrada; rode criar_tabelas.sql") from None
        dica = {401: "chave recusada; confira SUPABASE_SECRET_KEY", 403: "chave sem permissão",
                404: "função não encontrada; rode criar_tabelas.sql"}
        raise Falha(f"Supabase, erro {e.code} {codigo}: {dica.get(e.code, 'gravação recusada')}") from None
    except urllib.error.URLError:
        raise Falha("Supabase não respondeu; confira SUPABASE_URL e se o projeto está pausado") from None


def faixa(a, b):  # nunca o número: só uma faixa
    if not b: return "sem base"
    p = 100 * float(a or 0) / float(b)
    return "nenhum" if p <= 0 else "<1%" if p < 1 else "1-5%" if p < 5 else "5-25%" if p < 25 else "25-50%" if p < 50 else "50-75%" if p < 75 else "75-90%" if p < 90 else "90-95%" if p < 95 else "95-99%" if p < 99 else ">99%"


def main():
    con = conectar(os.environ)
    c = con.cursor()
    c.execute("SET SESSION TRANSACTION READ ONLY")

    def q(sql, args=None):
        c.execute(sql, args)
        return c.fetchall()
    for t in ("erp_tmovitens", "erp_tmov", "erp_tproduto", "erp_tprodsaldo"):
        print("colunas", t, " ".join(f"{a}:{b}" for a, b in q("SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s ORDER BY ORDINAL_POSITION", [t])))
    print("tabelas com custo:", " ".join(sorted({f"{a}.{b}" for a, b in q("SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND (COLUMN_NAME LIKE '%CUSTO%' OR COLUMN_NAME LIKE '%MARGEM%' OR COLUMN_NAME LIKE '%LUCRO%')")})))
    con.close()


if __name__ == "__main__":
    try:
        main()
    except Falha as e:
        sys.exit(f"Falhou: {e}")
    except Exception as e:  # sem detalhes: o log pode ser público
        codigo = e.args[0] if isinstance(e, pymysql.MySQLError) and e.args else ""
        sys.exit(f"Falhou: {type(e).__name__} {codigo}")
