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
    from collections import defaultdict
    V = "m.CODEMPRESA=1 AND m._removido_em IS NULL AND COALESCE(m.STATUS,'')<>'C' AND m.DATAEMISSAO>='2026-01-01'"
    for t in ("erp_trelsld", "erp_tprodcustohist", "erp_foto_tprodsaldo"):
        print("colunas", t, " ".join(f"{a}:{b}" for a, b in q("SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=%s ORDER BY ORDINAL_POSITION", [t])), "| tem linhas:", bool(q(f"SELECT 1 FROM {t} LIMIT 1")))
    f = lambda x: float(x or 0)
    itens = q(f"""SELECT m.IDMOV, i.QUANTIDADE, i.PRECOUNITARIO, i.VALORDESC, i.VALORDESP, i.VALORTOTALITEM, i.VALORFINANCEIRO, i.VALORUNITARIO, i.PRECOLIQUIDO, i.PRECOBASE, i.PONTOEQUILIBRIO, i.MARGEMLUCRO, i.FATCONVUND, i.FATORCONVUND,
        p.CUSTOMEDIO, p.CUSTOUNITARIO, p.ULTPRECOCOMPRA, p.CUSTOREPOSICAOA, p.CUSTOREPOSICAOB, p.CODPRD, p.DATACUSTOMEDIO, p.DTCUSTOUNITARIO, m.DATAEMISSAO, p.NAOESTOCAVEL, i.IDMOVORIGEM, i.CODPRD, m.CODTMV, i.CODVEN1, m.CODVEN1
        FROM erp_tmov m JOIN erp_tmovitens i ON i.IDMOV=m.IDMOV AND i.CODEMPRESA=m.CODEMPRESA AND i._removido_em IS NULL
        LEFT JOIN erp_tproduto p ON p.CODPRD=i.CODPRD AND p.CODEMPRESA=i.CODEMPRESA AND p._removido_em IS NULL WHERE {V} AND m.CODTMV IN ('2.2.04','2.3.01','2.3.05')""")
    N = "IDMOV QTD PU DESC DESP TOT VFIN VUNIT PLIQ PBASE PEQ MARG FCU FCU2 cmedio cunit ultcompra repA repB PRD dmed dunit DIA NAOEST ORIG PROD TMV VEN MVEN".split()
    itens = [dict(zip(N, r)) for r in itens]
    vd, dv = [x for x in itens if x["TMV"] == "2.2.04"], [x for x in itens if x["TMV"] != "2.2.04"]
    liq = lambda x: f(x["QTD"]) * f(x["PU"]) - f(x["DESC"])
    T = sum(map(liq, vd))
    cab = {r[0]: [f(z) for z in r[2:]] + [r[1]] for r in q(f"SELECT IDMOV, CODTMV, VALORBRUTO, VALORDESC, VALORDESCITENS, VALORDESP, VALORLIQUIDO, VALORFRETE FROM erp_tmov m WHERE {V} AND CODTMV IN ('2.2.04','2.3.01','2.3.05')")}
    soma = defaultdict(lambda: [0, 0, 0])
    for x in itens:
        s = soma[x["IDMOV"]]; s[0] += f(x["QTD"]) * f(x["PU"]); s[1] += f(x["DESC"]); s[2] += f(x["TOT"])
    ven = [(k, v) for k, v in cab.items() if v[6] == "2.2.04"]
    print("notas de venda sem item:", faixa(sum(k not in soma for k, _ in ven), len(ven)))
    for n, g in (("bruto da nota = qtd x preço", lambda v, s: abs(v[0] - s[0]) < .06), ("bruto da nota = total dos itens", lambda v, s: abs(v[0] - s[2]) < .06), ("desconto dos itens = soma dos itens", lambda v, s: abs(v[2] - s[1]) < .06),
                 ("total dos itens = qtd x preço - desconto", lambda v, s: abs(s[2] - s[0] + s[1]) < .06), ("tem desconto na nota", lambda v, s: v[1] > 0), ("tem desconto no item", lambda v, s: s[1] > 0), ("tem despesa", lambda v, s: v[3] > 0), ("tem frete", lambda v, s: v[5] > 0)):
        print(n + ":", faixa(sum(bool(g(v, soma[k])) for k, v in ven), len(ven)))
    print("itens: produto achado", faixa(sum(x["PRD"] is not None for x in vd), len(vd)), "| fator de unidade diferente de 1", faixa(sum(f(x["FCU"]) not in (0, 1) or f(x["FCU2"]) not in (0, 1) for x in vd), len(vd)), "| sem estoque", faixa(sum((x["NAOEST"] or "") in ("S", "1", "T") for x in vd), len(vd)),
          "| vendedor do item igual ao da nota", faixa(sum((x["VEN"] or "") == (x["MVEN"] or "") for x in vd), len(vd)), "| preço zero", faixa(sum(liq(x) <= 0 for x in vd), len(vd)))
    def mede(n, custo):  # custo unitário; parte do faturamento
        com = [x for x in vd if custo(x) > 0]
        ok = [x for x in com if custo(x) * f(x["QTD"]) < liq(x)]
        pl = [x for x in ok if custo(x) * f(x["QTD"]) >= .1 * liq(x)]
        print(f"CUSTO {n}: preenchido {faixa(sum(map(liq, com)), T)} do faturamento; menor que o preço {faixa(sum(map(liq, ok)), T)}; e pelo menos 10% do preço {faixa(sum(map(liq, pl)), T)}")
    for k in ("cmedio", "cunit", "ultcompra", "repA", "repB", "PEQ", "PBASE"):
        mede(k, lambda x, k=k: f(x[k]))
    mede("VALORFINANCEIRO/qtd", lambda x: f(x["VFIN"]) / f(x["QTD"]) if f(x["QTD"]) else 0)
    mede("VALORFINANCEIRO", lambda x: f(x["VFIN"]))
    mede("VALORUNITARIO", lambda x: f(x["VUNIT"]))
    com = [x for x in vd if f(x["VFIN"]) and f(x["cmedio"]) and f(x["QTD"])]
    print("VFIN: igual ao total do item", faixa(sum(abs(f(x["VFIN"]) - liq(x)) < .06 or abs(f(x["VFIN"]) - f(x["TOT"])) < .06 for x in com), len(com)), "| perto (10%) do custo médio atual x qtd", faixa(sum(abs(f(x["VFIN"]) / (f(x["cmedio"]) * f(x["QTD"])) - 1) < .1 for x in com), len(com)))
    com = [x for x in vd if f(x["cmedio"]) and f(x["cunit"])]
    print("custo médio e unitário até 10% um do outro:", faixa(sum(abs(f(x["cmedio"]) / f(x["cunit"]) - 1) < .1 for x in com), len(com)), "| margem gravada no item:", faixa(sum(f(x["MARG"]) != 0 for x in vd), len(vd)))
    com = [x for x in vd if x["dmed"]]
    print("custo médio mudou depois da venda:", faixa(sum(x["dmed"] > x["DIA"] for x in com), len(com)), "| unitário:", faixa(sum(x["dunit"] > x["DIA"] for x in vd if x["dunit"]), len([1 for x in vd if x["dunit"]])))
    print("devoluções: com item de origem", faixa(sum(bool(x["ORIG"]) for x in dv), len(dv)), "| com custo médio", faixa(sum(f(x["cmedio"]) > 0 for x in dv), len(dv)), "| VFIN", faixa(sum(f(x["VFIN"]) > 0 for x in dv), len(dv)), "| origem na venda", faixa(sum(1 for x in dv if x["ORIG"] and q("SELECT CODTMV FROM erp_tmov WHERE CODEMPRESA=1 AND IDMOV=%s", [x["ORIG"]])), len(dv)))
    con.close()


if __name__ == "__main__":
    try:
        main()
    except Falha as e:
        sys.exit(f"Falhou: {e}")
    except Exception as e:  # sem detalhes: o log pode ser público
        codigo = e.args[0] if isinstance(e, pymysql.MySQLError) and e.args else ""
        sys.exit(f"Falhou: {type(e).__name__} {codigo}")
