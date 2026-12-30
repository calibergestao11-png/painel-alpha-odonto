// node --test testes/*.mjs   (confere as contas com números fictícios)
import test from 'node:test';
import assert from 'node:assert/strict';
import { apurar, calendario, comFerias, comissaoDe, contraAnoAnterior, diasUteis, feriados, indicadores, indicadoresTotal, lerPeriodo, mesmoNome, metaPorMes, percentualDigitado, eraPendentes, foraDaMargem, margem, metasDosOutros, semanasAcumuladas, semanasBatidas, uteisAte, variacoes, vazio, valorDigitado } from '../docs/regras.js';
const extras = {'12-24': 'Véspera de Natal', '12-31': 'Véspera de Ano-Novo'}, cal = calendario('2026-12', '2026-12-29', extras);
const perto = (a, b) => assert.ok(Math.abs(a - b) < .06, `${a} ≠ ${b}`);

test('calendário de dezembro de 2026', () => {
  assert.deepEqual([cal.uteis, cal.passados, cal.feriados.length], [20, 18, 3]);
  assert.deepEqual(cal.semanas.map(s => [s.de, s.ate, s.uteis, uteisAte(cal, s.ate)]), [['2026-12-01', '2026-12-06', 4, 4], ['2026-12-07', '2026-12-13', 5, 9],
    ['2026-12-14', '2026-12-20', 5, 14], ['2026-12-21', '2026-12-27', 3, 17], ['2026-12-28', '2026-12-31', 3, 20]]);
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
  const l = {...vazio(), cal, meta: 200000, dias: {'2026-12-01': {valor: 30000}, '2026-12-08': {valor: 15000}}}, r = semanasAcumuladas([l], cal.semanas);
  perto(r[1].acum, 45000); perto(r[1].meta, 90000); perto(r[1].pct, 50); perto(r[4].meta, 200000);
});
test('valores digitados e nomes', () => {
  assert.deepEqual(['166.000,50', 'R$ 90.000', '140000', '', '0', 'abc', '1.5'].map(valorDigitado), [166000.5, 90000, 140000, null, null, NaN, NaN]);
  assert.ok(mesmoNome('MARIA  SILVA', 'Maria')); assert.ok(!mesmoNome('MARIANA', 'Maria'));
});
test('feriados cadastrados', () => {
  const f = feriados(2026, {...extras, '04-08': 'Aniversário', '2026-02-17': 'Carnaval', '2027-02-09': 'Carnaval', '2026-12-24': null, '2026-11-20': null});
  assert.deepEqual([f['2026-04-08'], f['2026-02-17'], '2027-02-09' in f, '2026-12-24' in f, '2026-11-20' in f, f['2026-12-31']], ['Aniversário', 'Carnaval', false, false, false, 'Véspera de Ano-Novo']);
  assert.equal(diasUteis('2026-12-21', '2027-01-04', extras), 7);
});
test('férias', () => {
  // 1 a 11/12 de férias: 9 dias úteis a menos. Sobram 11 no mês, 9 já passados.
  const c = comFerias(cal, [{de: '2026-11-20', ate: '2026-12-11'}], '2026-12-29'); assert.deepEqual([c.uteis, c.passados], [11, 9]);
  const a = {...vazio(), cal: c, meta: 110000, valor: 45000, ateOntem: 45000, qtd: 9}, b = {...vazio(), cal, meta: 200000, valor: 90000, ateOntem: 90000, qtd: 9};
  const x = indicadores(a); perto(x.deveria, 90000); perto(x.media, 5000); perto(x.projecao, 55000); perto(x.necessaria, 32500);
  const t = indicadoresTotal([a, b], cal); perto(t.deveria, 270000); perto(t.projecao, 155000); perto(t.gap, -135000); perto(t.pct, 100 * 135 / 310);
  const s = semanasAcumuladas([a], cal.semanas); assert.deepEqual([s[0].meta, s[1].meta, s[2].meta, s[4].meta].map(Math.round), [0, 0, 50000, 110000]);
  // Sem férias, o total é igual ao calculado de uma vez.
  const u = indicadoresTotal([b, b], cal); perto(u.deveria, 360000); perto(u.projecao, 200000); perto(u.ritmo, 90);
});
test('período dentro do mês', () => {
  assert.deepEqual(lerPeriodo('2026-12', '05-15'), {de: '2026-12-05', ate: '2026-12-15'});
  for (const x of ['01-31', '15-05', '00-10', '10-32', 'abc', '', undefined]) assert.equal(lerPeriodo('2026-12', x), null);
  assert.equal(lerPeriodo('2026-02', '01-28'), null); assert.equal(lerPeriodo('2026-02', '10-29'), null);
  const c = calendario('2026-12', '2026-12-29', extras, {de: '2026-12-21', ate: '2026-12-31'});
  assert.deepEqual([c.inicio, c.fim, c.uteis, c.passados, c.feriados.length], ['2026-12-21', '2026-12-31', 6, 4, 3]);
});
test('meta por mês', () => {
  const l = (valor, meta, deveria) => ({valor: [...valor, ...Array(9).fill(0)], meta: [...meta, ...Array(9).fill(0)], deveria: [...deveria, ...Array(9).fill(0)]});
  const q = metaPorMes([l([100, 80, 30], [0, 100, 100], [0, 100, 50]), l([50, 60, 40], [0, 40, 0], [0, 40, 0])]);
  assert.deepEqual(q.meses.slice(0, 3), [{meta: null, valor: 150, deveria: null, pct: null, gap: null}, {meta: 140, valor: 140, deveria: 140, pct: 100, gap: 0}, {meta: 100, valor: 70, deveria: 50, pct: 70, gap: 20}]);
  assert.deepEqual([q.com, q.total.meta, q.total.valor, q.total.gap], [2, 240, 210, 20]); assert.equal(metaPorMes([l([1, 1, 1], [0, 0, 0], [0, 0, 0])]).total, null);
});
test('comissão', () => {
  const x = {valor: 200000, qtd: 50, ticket: 4000, conv: 90}, a = (m, o, meta) => R(apurar({alvo: null, resultado: null, ...m}, o, x, meta)), R = r => [r.alvo, r.batida];
  assert.deepEqual(a({}, 'faturamento', 200000), [200000, true]); assert.deepEqual(a({}, 'faturamento'), [null, null]); assert.deepEqual(a({alvo: 210000}, 'faturamento', 1), [210000, false]);
  assert.deepEqual(a({alvo: 100, resultado: 0}, 'manual'), [100, false]); assert.deepEqual(a({alvo: 100}, 'manual'), [100, null]); assert.deepEqual(a({alvo: 85}, 'conversao'), [85, true]);
  // Pesos 0,10 + 0,20 batidos e 0,70 não batido, sobre 200.000: 600 de adicional, só se bateu a meta de faturamento.
  const itens = [{ganho: .1, maximo: .1}, {ganho: .2, maximo: .2}, {ganho: 0, maximo: .7}], c = (meta, b = 0) => comissaoDe(200000, meta, {basica: b, limite: 1}, itens);
  assert.deepEqual([c(150000).liberou, c(150000).batido, c(150000).pesos, c(150000).total], [true, .3, 1, 600]);
  assert.deepEqual([c(250000, 2).liberou, c(250000, 2).total], [false, 4000]); assert.deepEqual([c(undefined).liberou, c(undefined).total], [null, 0]);
  assert.equal(comissaoDe(200000, 150000, {basica: 2, limite: 1, concorre: false}, itens).total, 4000);
  assert.equal(c(200000, 2).total, 4600); assert.equal(comissaoDe(-50, 10, {basica: 2, limite: 1}, []).total, 0);
});
test('variação mês a mês', () => assert.deepEqual(variacoes([100, 150, 75, 0, 50]), [null, 50, -50, -100, null]));
test('semanas batidas', () => {
  // Meta 200.000 em 20 dias úteis: 10.000 por dia. Semanas de dezembro: 4, 5, 5, 3 e 3 dias úteis.
  const dias = {'2026-12-01': {valor: 40000}, '2026-12-08': {valor: 60000}, '2026-12-15': {valor: 49000}, '2026-12-22': {valor: 30000}};
  assert.deepEqual(semanasBatidas({meta: 200000, cal, dias}, cal.semanas), {batidas: [1, 2, 4], ferias: []});
  // De férias na primeira semana, ela não conta e as outras pesam mais (12.500 por dia).
  assert.deepEqual(semanasBatidas({meta: 200000, cal: comFerias(cal, [{de: '2026-12-01', ate: '2026-12-04'}], '2026-12-29'), dias}, cal.semanas), {batidas: [], ferias: [1]});
  assert.equal(semanasBatidas({meta: undefined, cal, dias}, cal.semanas), null);
const x = {semanas: {batidas: [1, 2, 4], ferias: []}, semanasDoMes: 5}, i = apurar({alvo: null, peso: .1}, 'semanas', x), f = {basica: 0, limite: 1};
  assert.deepEqual([i.resultado, i.pct, comissaoDe(200000, 150000, f, [i]).pesos, comissaoDe(200000, 150000, f, [i]).total], [3, 60, .5, 600]);
  assert.equal(comissaoDe(200000, 250000, f, [i]).total, 0); assert.equal(apurar({alvo: null, peso: .1}, 'semanas', {semanas: null, semanasDoMes: 5}).maximo, .5);
});
test('ano contra ano', () => {
  const r = contraAnoAnterior([110, 90, 50], [100, 100, 0, 70]);
  assert.deepEqual(r.meses.map(x => [x.antes, x.dif]), [[100, 10], [100, -10], [null, null]]); perto(r.meses[0].pct, 10);
  assert.deepEqual([r.com, r.total.antes, r.total.atual, r.total.pct], [[0, 1], 200, 200, 0]); assert.equal(contraAnoAnterior([5], [0]).total, null);
  assert.equal(variacoes([50, 100], 200)[0], -75);
});

test('metas de clientes novos vêm do sistema; sem carga, falta o resultado', () => {
  const a = x => apurar({alvo: 10, peso: .2, resultado: null}, 'novos', x);
  assert.equal(a({novos: 12}).batida, true); assert.equal(a({novos: 0}).batida, false); assert.equal(a({}).batida, null);
  assert.equal(apurar({alvo: 5, peso: .2, resultado: null}, 'cadastros', {cadastros: 5}).ganho, .2);
});

test('só as semanas escolhidas pagam; a de férias, se bateu a meta do mês', () => {
  const x = {valor: 100, semanas: {batidas: [1, 2], ferias: [4, 5]}, semanasDoMes: 5}, a = (semanas, meta, y = x) => { const r = apurar({alvo: null, peso: .1, semanas}, 'semanas', y, meta); return [r.resultado, r.total, r.batida, +r.ganho.toFixed(2), +r.maximo.toFixed(2)]; };
  assert.deepEqual(a(null, 100), [4, 5, true, .4, .5]); assert.deepEqual(a(null, 101), [2, 5, true, .2, .5]);
  assert.deepEqual(a([1, 2, 3], 100), [2, 3, true, .2, .3]); assert.deepEqual(a([4], 101), [0, 1, false, 0, .1]);
  assert.deepEqual(a([1, 2], undefined, {semanas: null, semanasDoMes: 5}), [null, 2, null, 0, .2]);
});

test('percentuais com três casas', () => {
  assert.deepEqual(['0,125', '0.125', '0.100', '1', '', '0,1255', 'x'].map(percentualDigitado), [.125, .125, .1, 1, null, NaN, NaN]);
  const i = apurar({alvo: 1, peso: .125, resultado: 1}, 'manual', {}), r = comissaoDe(200000, 100000, {basica: 1.125, limite: 1}, [i, i, i]);
  assert.deepEqual([r.pesos, r.batido, r.vBasica, r.vAdicional], [.375, .375, 2250, 750]);
});

test('orçamentos pendentes: menos é melhor, e o alvo pode ser zero', () => {
  const a = (alvo, pend) => { const r = apurar({alvo, peso: .1, resultado: null}, 'pendentes', {pend}); return [r.batida, r.ganho, r.pct]; };
  assert.deepEqual(a(0, 0), [true, .1, null]); assert.deepEqual(a(0, 1), [false, 0, null]); assert.deepEqual(a(3, 3), [true, .1, null]);
  assert.equal(a(null, 0)[0], null); assert.equal(a(0, null)[0], null);
  const m = resultado => apurar({alvo: 0, peso: .1, resultado}, 'manual', {}, undefined, true).batida;
  assert.deepEqual([m(null), m(0), m(2)], [null, true, false]);
});

test('os pesos podem passar do limite, e a comissão para nele', () => {
  const i = apurar({alvo: 1, peso: .7, resultado: 1}, 'manual', {}), r = comissaoDe(200000, 100000, {basica: 0, limite: 1}, [i, i]);
  assert.deepEqual([r.pesos, r.batido, r.vAdicional], [1.4, 1, 2000]);
});

test('reconhece a meta de orçamentos pendentes pelo nome', () => {
  const m = (nome, origem, menor) => eraPendentes({nome, origem, menor});
  assert.deepEqual([m('Orçamentos Pendentes', 'manual'), m('Orc\u0327amentos  pendentes', 'faturamento'), m('ORCAMENTO EM ABERTO', 'pedidos', false)], [true, true, true]);
  assert.deepEqual([m('Orçamentos Pendentes', 'pendentes'), m('Orçamentos Pendentes', 'manual', true), m('Orçamentos feitos', 'manual'), m('Ligações', 'manual')], [false, false, false, false]);
});

test('margem de lucro', () => {
  const l = [{faturado: '1000.00', custo: '600.00', sem_custo: '0'}, {faturado: '-100', custo: '-60', sem_custo: '100'}];
  assert.equal(margem(l), 40); assert.equal(margem([]), null); assert.equal(foraDaMargem(l), 10); assert.equal(foraDaMargem([]), 0);
  const a = (alvo, m) => apurar({alvo, peso: .1, resultado: null}, 'margem', {margem: m}).batida;
  assert.deepEqual([a(40, 40), a(40.5, 40), a(40, null), a(0, -5)], [true, false, null, null]);
});

test('metas de quem passa a concorrer', () => {
  const i = (ven, meta, alvo, semanas = null) => ({mes: '2026-12', ven, meta, alvo, peso: .1, resultado: 40, semanas}), novo = (meta, alvo, semanas = null) => ({...i('1', meta, alvo, semanas), resultado: null});
  assert.deepEqual(metasDosOutros([i('2', 1, 750), i('3', 1, 750), i('2', 2, 846), i('3', 2, 586), i('2', 3, 0), i('2', 4, null, [1, 3]), i('3', 4, null, [1, 3])], '1'),
    [novo(1, 750), novo(2, null), novo(3, 0), novo(4, null, [1, 3])]);
  assert.deepEqual(metasDosOutros([], '1'), []);
});
