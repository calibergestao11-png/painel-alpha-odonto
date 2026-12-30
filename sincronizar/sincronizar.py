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
    from collections import Counter
    import bisect
    h = q("SELECT CODPRD, COALESCE(CUSTO,''), DATE(DATAALTERACAO), VALORANTERIOR, NOVOVALOR, IDMOV FROM erp_tprodcustohist WHERE CODEMPRESA=1 AND _removido_em IS NULL AND DATAALTERACAO IS NOT NULL ORDER BY DATAALTERACAO, IDCUSTOHIST")
    ct = Counter(x[1] for x in h)
    print("histórico: tipos", {t[:20]: faixa(c, len(h)) for t, c in ct.items()}, "| começa em", min(x[2] for x in h).year, "| meses de 2026 com mudança", len({x[2].month for x in h if x[2].year == 2026}), "| ligado a movimento", faixa(sum(bool(x[5]) for x in h), len(h)))
    hist = defaultdict(list)
    for p, t, d, a, n, _ in h:
        hist[p, t].append((d, f(a), f(n)))
    def nadata(x, t, atual):  # valor vigente no dia da venda
        l = hist.get((x["PROD"], t))
        if not l: return atual
        k = bisect.bisect_right([z[0] for z in l], x["DIA"])
        return l[k - 1][2] if k else l[0][1]
    def mede(n, custo, base=None):
        base = base or vd; t = sum(map(liq, base))
        com = [x for x in base if custo(x) > 0]; ok = [x for x in com if custo(x) * f(x["QTD"]) < liq(x)]
        return faixa(sum(map(liq, com)), t), faixa(sum(map(liq, ok)), t)
    vf = lambda x: f(x["VFIN"]) / f(x["QTD"]) if f(x["QTD"]) else 0
    fontes = {"VFIN": vf, "unit atual": lambda x: f(x["cunit"])}
    for t in ct:
        fontes["hist " + t[:20] + " (base unit)"] = lambda x, t=t: nadata(x, t, f(x["cunit"]))
        fontes["hist " + t[:20] + " (base médio)"] = lambda x, t=t: nadata(x, t, f(x["cmedio"]))
    perto = lambda a, b, l, tol=.05: faixa(sum(abs(a(x) / b(x) - 1) < tol for x in l if a(x) > 0 and b(x) > 0), sum(1 for x in l if a(x) > 0 and b(x) > 0))
    for n, g in fontes.items():
        print("FONTE", n, "preenchido, menor que o preço:", mede(n, g), "| até 5% do VFIN:", perto(g, vf, vd), "| até 5% do unitário atual:", perto(g, fontes["unit atual"], vd))
    for n in ("VFIN", "unit atual"):
        g = fontes[n]
        print("por mês", n, [mede(n, g, [x for x in vd if x["DIA"].month == m])[1] for m in range(1, 13)])
        cv = Counter()
        for x in vd: cv[x["MVEN"]] += liq(x)
        print("por vendedor (5 maiores)", n, [mede(n, g, [x for x in vd if x["MVEN"] == v])[1] for v, _ in cv.most_common(5)])
        r = [x for x in vd if g(x) > 0 and liq(x) > 0]
        z = [g(x) * f(x["QTD"]) / liq(x) for x in r]
        print("custo sobre preço", n, "| acima de 1x:", faixa(sum(a >= 1 for a in z), len(z)), "| acima de 1,5x:", faixa(sum(a >= 1.5 for a in z), len(z)), "| acima de 3x (unidade errada?):", faixa(sum(a >= 3 for a in z), len(z)))
    # Última compra antes da venda, pelas notas de entrada
    cp = defaultdict(list)
    for p, d, a, u, t in q("SELECT i.CODPRD, m.DATAEMISSAO, i.QUANTIDADE, i.VALORTOTALITEM, m.CODTMV FROM erp_tmov m JOIN erp_tmovitens i ON i.IDMOV=m.IDMOV AND i.CODEMPRESA=m.CODEMPRESA AND i._removido_em IS NULL WHERE m.CODEMPRESA=1 AND m._removido_em IS NULL AND COALESCE(m.STATUS,'')<>'C' AND m.CODTMV LIKE '1.2.%' AND m.DATAEMISSAO IS NOT NULL ORDER BY m.DATAEMISSAO"):
        if f(a) > 0 and f(u) > 0: cp[p].append((d, f(u) / f(a)))
    def compra(x):
        l = cp.get(x["PROD"], []); k = bisect.bisect_right([z[0] for z in l], x["DIA"])
        return l[k - 1][1] if k else 0
    print("FONTE última compra antes da venda:", mede("", compra), "| até 5% do VFIN:", perto(compra, vf, vd), "| até 10% do unitário:", perto(compra, fontes["unit atual"], vd, .1))
    ruins = [x for x in vd if not 0 < vf(x) * f(x["QTD"]) < liq(x)]
    print("itens sem VFIN bom: resolvidos pela última compra", faixa(sum(0 < compra(x) * f(x["QTD"]) < liq(x) for x in ruins), len(ruins)), "| pelo unitário atual", faixa(sum(0 < f(x["cunit"]) * f(x["QTD"]) < liq(x) for x in ruins), len(ruins)), "| produtos envolvidos sobre todos os vendidos", faixa(len({x["PROD"] for x in ruins}), len({x["PROD"] for x in vd})))
    print("devoluções: com vendedor", faixa(sum(bool(x["MVEN"]) for x in dv), len(dv)), "| peso no faturamento", faixa(sum(map(liq, dv)), T))
    con.close()


if __name__ == "__main__":
    try:
        main()
    except Falha as e:
        sys.exit(f"Falhou: {e}")
    except Exception as e:  # sem detalhes: o log pode ser público
        codigo = e.args[0] if isinstance(e, pymysql.MySQLError) and e.args else ""
        sys.exit(f"Falhou: {type(e).__name__} {codigo}")
