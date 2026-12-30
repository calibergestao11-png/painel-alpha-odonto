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
STATUS_PENDENTE = ["D"]               # coluna STATUSPEDIDO
LIQUIDO = ("(COALESCE(VALORBRUTO,0) - COALESCE(VALORDESC,0)"
           " - COALESCE(VALORDESCITENS,0) - COALESCE(VALORDESP,0))")
ATIVO = "CODEMPRESA = %s AND _removido_em IS NULL AND COALESCE(STATUS,'') <> 'C'"

SEGREDOS = ("MYSQL_HOST", "MYSQL_BANCO", "MYSQL_USUARIO", "MYSQL_SENHA",
            "SUPABASE_URL", "SUPABASE_SECRET_KEY")


class Falha(Exception):
    """Erro com mensagem que pode aparecer no log."""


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
        "origem_em": origem,
    }


def texto(v):
    return v.isoformat() if isinstance(v, (datetime.date, datetime.datetime)) else str(v)


def gravar(env, carga):
    chave = env["SUPABASE_SECRET_KEY"].strip()
    cab = {"apikey": chave, "Content-Type": "application/json"}
    if chave.startswith("eyJ"):  # chave service_role antiga
        cab["Authorization"] = f"Bearer {chave}"
    pedido = urllib.request.Request(
        env["SUPABASE_URL"].strip().rstrip("/") + "/rest/v1/rpc/painel_gravar_carga",
        json.dumps({"carga": carga}, default=texto).encode(), cab)
    try:
        urllib.request.urlopen(pedido, timeout=120).close()
    except urllib.error.HTTPError as e:
        try:
            codigo = json.load(e).get("code", "")
        except ValueError:
            codigo = ""
        dica = {401: "chave recusada; confira SUPABASE_SECRET_KEY", 403: "chave sem permissão",
                404: "função não encontrada; rode criar_tabelas.sql"}
        raise Falha(f"Supabase, erro {e.code} {codigo}: {dica.get(e.code, 'gravação recusada')}") from None
    except urllib.error.URLError:
        raise Falha("Supabase não respondeu; confira SUPABASE_URL e se o projeto está pausado") from None


def faixa(a, b):  # nunca o número: só uma faixa
    if not b: return "sem base"
    p = 100 * float(a or 0) / float(b)
    return "nenhum" if p == 0 else "<5%" if p < 5 else "5-25%" if p < 25 else "25-50%" if p < 50 else "50-75%" if p < 75 else "75-95%" if p < 95 else ">95%" if p < 100 else "todos"


def main():
    con = conectar(os.environ)
    c = con.cursor()
    c.execute("SET SESSION TRANSACTION READ ONLY")

    def q(sql, args=None):
        c.execute(sql, args)
        return c.fetchall()
    cols = q("""SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'erp_fcfo' ORDER BY ORDINAL_POSITION""")
    print("colunas:", " ".join(f"{n}:{t}" for n, t in cols))
    vale = "FROM erp_fcfo f WHERE CODEMPRESA = 1 AND _removido_em IS NULL"
    # Clientes pela primeira venda, para medir o preenchimento em quem interessa.
    PRIM = """(SELECT m.CODCFO, MIN(m.DATAEMISSAO) d FROM erp_tmov m WHERE CODEMPRESA=1 AND _removido_em IS NULL AND COALESCE(STATUS,'') <> 'C'
               AND CODTMV IN ('2.2.01','2.2.04') AND DATAEMISSAO IS NOT NULL AND CODCFO IS NOT NULL GROUP BY 1)"""
    total = q(f"SELECT COUNT(*) FROM {PRIM} p")[0][0]
    print("venda sem cliente:", faixa(q(f"SELECT COUNT(*) FROM erp_tmov WHERE {ATIVO} AND CODTMV IN %s AND COALESCE(CODCFO,'')=''", [EMPRESA, VENDA])[0][0], total))
    novos = q(f"SELECT COUNT(*) FROM {PRIM} p JOIN erp_fcfo f USING (CODCFO) WHERE d >= '2026-01-01' AND f.CODEMPRESA=1 AND f._removido_em IS NULL")[0][0]
    print("tem primeira venda em 2026:", bool(novos), "| primeira venda em 2026 sobre todos:", faixa(novos, total))
    print("meses de 2026 com cliente de primeira venda:", q(f"SELECT COUNT(DISTINCT MONTH(d)) FROM {PRIM} p WHERE d >= '2026-01-01'")[0][0], "de 12")
    todos = q("SELECT COUNT(*) " + vale)[0][0]
    for n, t in cols:
        if t in ("date", "datetime", "timestamp"):
            f, dist = q(f"SELECT COUNT(`{n}`), COUNT(DISTINCT DATE(`{n}`)) {vale}")[0]
            top = q(f"SELECT COUNT(*) x {vale} AND `{n}` IS NOT NULL GROUP BY DATE(`{n}`) ORDER BY x DESC LIMIT 1")
            m = q(f"SELECT COUNT(DISTINCT MONTH(`{n}`)) {vale} AND `{n}` >= '2026-01-01' AND `{n}` < '2027-01-01'")[0][0]
            j = f"FROM {PRIM} p JOIN erp_fcfo f USING (CODCFO) WHERE d >= '2026-01-01' AND f.CODEMPRESA=1 AND f._removido_em IS NULL"
            r = q(f"SELECT SUM(`{n}` IS NOT NULL), SUM(DATE(`{n}`) <= DATE(d)), SUM(DATE(`{n}`) BETWEEN DATE(d) - INTERVAL 31 DAY AND DATE(d)) {j}")[0]
            print(f"DATA {n}: preenchida {faixa(f, todos)}; varia {'sim' if dist > 100 else 'pouco'}; dia mais repetido {faixa(top[0][0], f) if top else '-'}; meses de 2026: {m}; "
                  f"nos novos de 2026: preenchida {faixa(r[0], novos)}, até a 1a venda {faixa(r[1], novos)}, até 31 dias antes {faixa(r[2], novos)}")
        elif any(p in n.upper() for p in ("VEN", "USU", "REPR", "CRIA", "CAD", "INC", "TIPO", "PAGREC", "CLASS", "ATIV")):
            f, dist = q(f"SELECT SUM(COALESCE(TRIM(`{n}`),'')<>''), COUNT(DISTINCT `{n}`) {vale}")[0]
            v = q(f"SELECT COUNT(*) {vale} AND `{n}` IN (SELECT CODVEN FROM erp_tvendedor WHERE CODEMPRESA=1)")[0][0]
            j = f"FROM {PRIM} p JOIN erp_fcfo f USING (CODCFO) WHERE d >= '2026-01-01' AND f.CODEMPRESA=1 AND f._removido_em IS NULL"
            nv = q(f"SELECT SUM(COALESCE(TRIM(f.`{n}`),'')<>'') {j}")[0][0]
            ig = q(f"""SELECT COUNT(DISTINCT p.CODCFO) FROM {PRIM} p JOIN erp_fcfo f USING (CODCFO) JOIN erp_tmov m ON m.CODCFO=p.CODCFO AND m.DATAEMISSAO=p.d AND m.CODEMPRESA=1 AND m.CODTMV='2.2.04'
                      WHERE p.d >= '2026-01-01' AND f.CODEMPRESA=1 AND f._removido_em IS NULL AND m.CODVEN1=f.`{n}`""")[0][0]
            print(f"CAMPO {n}: preenchido {faixa(f, todos)}; valores diferentes {'1' if dist == 1 else '2-20' if dist <= 20 else '>20'}; é código de vendedor {faixa(v, f)}; nos novos de 2026: preenchido {faixa(nv, novos)}, igual ao vendedor da 1a venda {faixa(ig, novos)}")
    if any(n == "DATACRIACAO" for n, _ in cols):
        base = "FROM erp_fcfo f WHERE f.CODEMPRESA=1 AND f._removido_em IS NULL AND f.DATACRIACAO >= '2026-01-01'"
        v = "m.CODEMPRESA=1 AND m._removido_em IS NULL AND COALESCE(m.STATUS,'')<>'C' AND m.CODTMV IN ('2.2.01','2.2.04') AND m.CODCFO=f.CODCFO"
        n26 = q(f"SELECT COUNT(*) {base}")[0][0]
        mm = q(f"SELECT COUNT(*) {base} AND EXISTS (SELECT 1 FROM erp_tmov m WHERE {v} AND DATE_FORMAT(m.DATAEMISSAO,'%Y-%m')=DATE_FORMAT(f.DATACRIACAO,'%Y-%m'))")[0][0]
        an = q(f"SELECT COUNT(*) {base} AND EXISTS (SELECT 1 FROM erp_tmov m WHERE {v} AND DATE(m.DATAEMISSAO)<DATE(f.DATACRIACAO))")[0][0]
        md = q(f"SELECT COUNT(*) FROM (SELECT f.CODCFO FROM erp_fcfo f JOIN erp_tmov m ON {v} WHERE f.CODEMPRESA=1 AND f._removido_em IS NULL AND f.DATACRIACAO >= '2026-01-01' AND DATE_FORMAT(m.DATAEMISSAO,'%Y-%m')=DATE_FORMAT(f.DATACRIACAO,'%Y-%m') GROUP BY 1 HAVING COUNT(DISTINCT m.CODVEN1)>1) z")[0][0]
        top = q(f"SELECT COUNT(*) x {base} GROUP BY DATE(f.DATACRIACAO) ORDER BY x DESC LIMIT 1")
        print("cadastrados em 2026: compraram no mesmo mês", faixa(mm, n26), "| compra antes do cadastro", faixa(an, n26), "| mais de uma vendedora no mês", faixa(md, mm), "| maior dia", faixa(top[0][0], n26) if top else "-")
    tabs = q("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND (TABLE_NAME LIKE '%fcfo%' OR TABLE_NAME LIKE '%log%' OR TABLE_NAME LIKE '%usuario%' OR TABLE_NAME LIKE '%vendedor%')")
    print("tabelas:", " ".join(x[0] for x in tabs))
    con.close()


if __name__ == "__main__":
    try:
        main()
    except Falha as e:
        sys.exit(f"Falhou: {e}")
    except Exception as e:  # sem detalhes: o log pode ser público
        codigo = e.args[0] if isinstance(e, pymysql.MySQLError) and e.args else ""
        sys.exit(f"Falhou: {type(e).__name__} {codigo}")
