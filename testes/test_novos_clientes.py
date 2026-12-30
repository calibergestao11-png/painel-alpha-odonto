"""python -m unittest discover testes"""
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "sincronizar"))
from sincronizar import novos_clientes


class NovosClientes(unittest.TestCase):
    def test_conta_por_mes_e_vendedor(self):
        linhas = [
            ("semnada", "2026-11", None, None, None),
            ("a", "2026-11", "2.1.03", "1", "2026-11"),   # orçamento da 1, venda da 2, e outra compra
            ("a", "2026-11", "2.2.04", "2", "2026-11"),
            ("a", "2026-11", "2.2.04", "1", "2026-11"),
            ("b", "2026-11", "2.1.03", None, "2026-11"),  # sem vendedor no primeiro movimento
            ("b", "2026-11", "2.1.01", "1", "2026-11"),
            ("c", "2026-11", "2.2.04", "1", "2026-10"),   # comprou antes do mês do cadastro
            ("d", "2026-12", "2.2.04", "1", "2026-12"),
        ]
        r = {(x["mes"], x["ven"]): (x["cadastrados"], x["compraram"]) for x in novos_clientes(linhas)}
        self.assertEqual(r, {("2026-11", ""): (1, 0), ("2026-11", "1"): (3, 0), ("2026-11", "2"): (0, 1), ("2026-12", "1"): (1, 1)})


if __name__ == "__main__":
    unittest.main()
