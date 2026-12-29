// node --test testes/*.mjs   (confere as contas com números fictícios)
import test from 'node:test';
import assert from 'node:assert/strict';
import { calendario, feriados, indicadores, mesmoNome, semanasAcumuladas, vazio, valorDigitado } from '../docs/regras.js';
const extras = {'12-24': 'Véspera de Natal', '12-31': 'Véspera de Ano-Novo'}, cal = calendario('2026-12', '2026-12-29', extras);
const perto = (a, b) => assert.ok(Math.abs(a - b) < .06, `${a} ≠ ${b}`);

test('calendário de dezembro de 2026', () => {
  assert.deepEqual([cal.uteis, cal.passados, cal.feriados.length], [20, 18, 3]);
  assert.deepEqual(cal.semanas.map(s => [s.de, s.ate, s.uteis, s.acum]), [['2026-12-01', '2026-12-06', 4, 4], ['2026-12-07', '2026-12-13', 5, 9],
    ['2026-12-14', '2026-12-20', 5, 14], ['2026-12-21', '2026-12-27', 3, 17], ['2026-12-28', '2026-12-31', 3, 19]]);
});
test('semana sem dia útil junta com a seguinte', () => {
  assert.deepEqual(calendario('2026-08', '2026-12-29', {}).semanas.map(s => s.de), ['2026-08-01', '2026-08-10', '2026-08-17', '2026-08-24', '2026-08-31']);
  assert.equal(calendario('2026-05', '2026-12-29', {}).semanas[0].ate, '2026-05-10');
});
test('Sexta-feira Santa', () => { for (const d of ['2025-04-18', '2026-04-03', '2027-03-26']) assert.equal(feriados(+d.slice(0, 4), {})[d], 'Sexta-feira Santa'); });
test('indicadores', () => {
  // Meta 200.000; vendeu 90.000 até ontem e 1.500 hoje; 18 de 20 dias úteis passados.
  const x = indicadores({...vazio(), meta: 200000, valor: 91500, ateOntem: 90000, qtd: 90, pend: 10}, cal);
  perto(x.pct, 45.75); perto(x.deveria, 180000); perto(x.gap, -88500); perto(x.media, 5000); perto(x.projecao, 100000);
  perto(x.necessaria, 54250); perto(x.ticket, 1016.67); perto(x.conv, 90);
  assert.equal(indicadores({...vazio(), meta: 100, valor: 120}, cal).necessaria, 0);
  assert.equal(indicadores(vazio(), cal).pct, null);
});
test('semanas acumuladas', () => {
  const l = {...vazio(), meta: 200000, dias: {'2026-12-01': {valor: 30000}, '2026-12-08': {valor: 15000}}}, r = semanasAcumuladas([l], cal.semanas, cal);
  perto(r[1].acum, 45000); perto(r[1].meta, 90000); perto(r[1].pct, 50); perto(r[4].meta, 190000);
});
test('valores digitados e nomes', () => {
  assert.deepEqual(['166.000,50', 'R$ 90.000', '140000', '', '0', 'abc', '1.5'].map(valorDigitado), [166000.5, 90000, 140000, null, null, NaN, NaN]);
  assert.ok(mesmoNome('MARIA  SILVA', 'Maria')); assert.ok(!mesmoNome('MARIANA', 'Maria'));
});
