// Monta o HTML de cada aba. Todo texto vindo do banco passa por h().
import * as R from './regras.js';

export const M = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DS = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
export const h = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = (v, c) => Math.abs(v).toLocaleString('pt-BR', {minimumFractionDigits: c, maximumFractionDigits: c});
const arred = (v, c) => Math.round(v * 10 ** c) / 10 ** c;
export const num = (v, c = 0) => v == null ? '–' : (arred(v, c) < 0 ? '−' : '') + fmt(v, c);
export const reais = (v, sinal) => v == null ? '–' : (arred(v, 2) < 0 ? '−' : sinal && arred(v, 2) > 0 ? '+' : '') + 'R$ ' + fmt(v, 2);
const pc = v => v == null ? '–' : num(v, 1) + '%';
const selo = v => v == null ? '–' : `<span class="selo ${v >= 100 ? 'bom' : v >= 80 ? 'medio' : 'ruim'}">${pc(v)}</span>`;
const gap = v => v == null ? '–' : `<span class="${v >= 0 ? 'pos' : 'neg'}">${reais(v, true)}</span>`;
export const dm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const th = l => l.map(x => `<th>${x}`).join('');
const tr = (cel, classe = '') => `<tr class="${classe}">${cel.map(c => `<td>${c}`).join('')}</tr>`;
const tabela = (cab, corpo, classe = '') => `<div class="rola"><table class="${classe}"><thead><tr>${th(cab)}</tr></thead><tbody>${corpo.join('')}</tbody></table></div>`;
const cartoes = l => `<section class="kpis">${l.map(([k, x, s]) => `<div class="card"><h2>${k}</h2><b>${x}</b><small>${s}</small></div>`).join('')}</section>`;

/** v: Map de código -> linha, já em ordem. totais(v): [[nome, linhas]]. */
export function telaMes({v, fora, abertos, cal, mes, hoje, nome, totais}) {
  const linhas = [...v].map(([c, x]) => [nome(c), R.indicadores(x, cal)]);
  const tot = totais(v).map(([n, l]) => [n, R.indicadores(R.somar(l), cal)]);
  const t = tot[0][1], ritmo = cal.uteis ? 100 * cal.passados / cal.uteis : 0;
  const porMeta = linhas.filter(([, x]) => x.pct !== null).map(([n, x]) => ({nome: n, pct: x.pct, meta: x.meta, valor: x.valor})).sort((a, b) => b.pct - a.pct);
  const linha = ([n, x], classe) => tr([h(n), reais(x.meta), reais(x.valor), selo(x.pct), reais(x.deveria), gap(x.gap), reais(x.media), reais(x.necessaria),
    reais(x.projecao), reais(x.ticket), num(x.qtd), num(x.emit), num(x.pend), reais(x.pendValor), pc(x.conv)], classe);
  const html = `<section class="card"><div class="cal"><div><b>Calendário do mês</b><span>${dm(mes + '-01')} a ${dm(cal.fim)}/${mes.slice(0, 4)}</span></div>
${[['Dias úteis', cal.uteis], ['Dias passados', cal.passados], ['Dias restantes', cal.uteis - cal.passados], ['Feriados', cal.feriados.length], ['Semanas', cal.semanas.length], ['% dos dias', pc(ritmo)]]
    .map(([k, x]) => `<div><span>${k}</span><strong>${x}</strong></div>`).join('')}</div>
<p>Segunda a sexta, sem os feriados${cal.feriados.length ? ` (${h(cal.feriados.map(([d, n]) => `${dm(d)} ${n}`).join(', '))})` : ''}. Hoje conta como dia restante.</p></section>
${cartoes([['Meta', reais(t.meta), ''], ['Realizado', reais(t.valor), t.pct === null ? '' : pc(t.pct) + ' da meta'], ['Ticket médio', reais(t.ticket), 'média por pedido'],
    ['Conversão', pc(t.conv), `${num(t.qtd)} pedidos ÷ (${num(t.qtd)} + ${num(t.pend)} orç. pendentes)`], ['Pedidos', num(t.qtd), 'notas de venda no mês'],
    ['Orç. em aberto', reais(t.pendValor), `${num(t.pend)} de ${num(t.emit)} orçamentos do mês`], ['Média diária', reais(t.media), t.necessaria === null ? '' : 'necessária: ' + reais(t.necessaria)],
    ['Projeção', reais(t.projecao), t.meta && t.projecao !== null ? pc(100 * t.projecao / t.meta) + ' da meta' : '']])}
${porMeta.length ? `<section class="grade meta"><div class="card"><h2>Meta atingida</h2><div class="graf" data-g="medidor"></div><p>A marca mostra os dias úteis decorridos.</p></div>
<div class="card"><h2>% da meta atingida por vendedor</h2><p>Quem não alcança a linha vertical está abaixo do ritmo.</p><div class="graf" data-g="porMeta"></div></div></section>` : ''}
<section class="card"><h2>Acompanhamento por vendedor</h2>${tabela(['Vendedor', 'Meta', 'Realizado', '% atingido', 'Deveria estar', 'Gap no ritmo', 'Média diária', 'Meta diária', 'Projeção', 'Ticket médio', 'Pedidos',
    'Orç. emitidos', 'Orç. pendentes', 'R$ orç. pendentes', '% conversão'], [...linhas.map(l => linha(l)), ...tot.map(l => linha(l, 'total'))], 'denso')}
${fora.length ? `<p>Fora da tabela e dos totais, por não terem venda no mês: ${h(fora.map(([c, x]) => `${nome(c)} (${[x.meta && 'meta ' + reais(x.meta), x.pend && `${num(x.pend)} orç. em aberto, ${reais(x.pendValor)}`, x.valor && 'devoluções ' + reais(x.valor)].filter(Boolean).join(', ')})`).join('; '))}.</p>` : ''}</section>
<section class="card"><h2>Orçamentos em aberto</h2><p>Feitos no mês e ainda pendentes. ${abertos.length > 200 ? `Os 200 maiores de ${num(abertos.length)}` : 'Do maior para o menor valor'}.</p>
<div class="rola alta"><table><thead><tr><th>Cliente<th class="tx">Vendedor<th>Data<th>Dias em aberto<th>Movimento<th>Valor</tr></thead><tbody>
${abertos.slice(0, 200).map(x => `<tr><td>${h(x.cliente)}<td class="tx">${h(nome(x.ven))}<td>${dm(x.data)}/${x.data.slice(0, 4)}<td>${num(Math.max(0, (Date.parse(hoje) - Date.parse(x.data)) / 864e5))}<td>${h(x.id)}<td>${reais(x.valor)}</tr>`).join('') || '<tr><td colspan="6">Nenhum orçamento em aberto no mês.</tr>'}</tbody></table></div></section>`;
  return {html, graf: {meta: {pct: t.pct, ritmo}, porMeta}};
}

export function telaSemana({v, cal, hoje, nome, totais}) {
  const sem = cal.semanas.filter(s => !s.futura), tot = totais(v), calc = l => R.semanasAcumuladas(l, sem, cal);
  const rot = (s, i) => `S${i + 1} · ${dm(s.de)} a ${s.atual ? dm(hoje) + ' (até hoje)' : dm(s.ate)}`;
  const html = `<section class="card"><h2>Realizado por semana</h2><div class="graf" data-g="colunas"></div></section>
${tot.map(([n, l]) => `<section class="card"><h2>Semanas acumuladas: ${h(n[0].toLowerCase() + n.slice(1))}</h2>${tabela(['Semana', 'Dias úteis', 'Realizado na semana', 'Meta acumulada', 'Realizado acumulado', '% meta', 'Gap'],
    calc(l).map((x, i) => tr([rot(sem[i], i), sem[i].uteis, reais(x.na), reais(x.meta), reais(x.acum), selo(x.pct), gap(x.gap)])))}</section>`).join('')}
<section class="card"><h2>Semanas acumuladas por vendedor</h2><p>Semanas de segunda a domingo. A meta acumulada é a meta do mês dividida pelos dias úteis, somada até o fim da semana (ou até hoje, na semana em andamento).</p>
<div class="rola"><table class="grupos denso"><thead><tr><th rowspan="2">Vendedor${sem.map((s, i) => `<th colspan="3">${rot(s, i)} (${s.uteis} d.u.)`).join('')}</tr><tr>${sem.map(() => '<th class="ini">Meta acum.<th>Real. acum.<th>%').join('')}</tr></thead><tbody>
${[...[...v].map(([c, x]) => [nome(c), [x], '']), ...tot.map(([n, l]) => [n, l, 'total'])].map(([n, l, k]) => `<tr class="${k}"><td>${h(n)}${calc(l).map(y => `<td class="ini">${reais(y.meta)}<td>${reais(y.acum)}<td>${selo(y.pct)}`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
  return {html, graf: {colunas: {rotulos: sem.map((_, i) => 'S' + (i + 1)), nomes: sem.map(rot), valores: calc([...v.values()]).map(x => x.na), parcial: sem.at(-1).atual ? sem.length - 1 : -1}}};
}

/** Aqui cada linha de v é {valor: [12], qtd: [12]}. */
export function telaAno({v, ano, hoje, nome, totais}) {
  const corrente = +hoje.slice(0, 4) === ano ? +hoje.slice(5, 7) - 1 : -1, ultimo = corrente >= 0 ? corrente : 11; // corrente: mês parcial
  const porMes = (l, k) => M.map((_, i) => R.soma(l.map(x => x[k][i]))), div = (a, b) => b ? a / b : null;
  const todas = [...v.values()], val = porMes(todas, 'valor'), qtd = porMes(todas, 'qtd'), total = R.soma(val);
  const fech = val.map((x, i) => [i, x]).filter(([i, x]) => i < (corrente >= 0 ? corrente : 12) && x), cards = [['Total ' + ano, reais(total), num(R.soma(qtd)) + ' pedidos']];
  if (fech.length) {
    const [mi, mv] = fech.reduce((a, b) => b[1] > a[1] ? b : a), [ui, uv] = fech.at(-1), ant = fech.at(-2);
    cards.push(['Melhor mês fechado', reais(mv), MESES[mi]]);
    if (ant?.[0] === ui - 1) cards.push([`${M[ui]} × ${M[ui - 1]}`, pc(100 * (uv / ant[1] - 1)), reais(uv - ant[1], true)]);
    cards.push(['Média por mês fechado', reais(R.soma(fech.map(x => x[1])) / fech.length), fech.length + (fech.length === 1 ? ' mês' : ' meses')]);
  }
  // Cor fixa por vendedor (ordem do código). Com mais de 6, os menores viram "Outros".
  const cods = [...v.keys()], graf = cods.slice(0, cods.length > 6 ? 5 : 6).sort(), resto = cods.filter(c => !graf.includes(c));
  const series = graf.map(c => ({nome: nome(c), v: v.get(c).valor}));
  if (resto.length) series.push({nome: 'Outros', v: porMes(resto.map(c => v.get(c)), 'valor')});
  const linha = (n, vals, f, t, k) => tr([h(n), ...vals.map((x, i) => i > ultimo ? '–' : f(x)), `<b>${f(t)}</b>`], k), rs = x => reais(x), nm = x => num(x);
  const html = `${cartoes(cards)}
<section class="card"><h2>Faturamento mensal por vendedor em ${ano}</h2>${corrente >= 0 ? `<p>* Mês em andamento, até ${dm(hoje)}.</p>` : ''}
${tabela(['Vendedor', ...M.map((n, i) => n + (i === corrente ? '*' : '')), 'Total ' + ano], [...[...v].map(([c, x]) => linha(nome(c), x.valor, rs, R.soma(x.valor))), ...totais(v).flatMap(([n, l]) => {
    const a = porMes(l, 'valor'), q = porMes(l, 'qtd');
    return [linha(n, a, rs, R.soma(a), 'total'), linha('Pedidos', q, nm, R.soma(q), 'sub'), linha('Ticket médio', a.map((x, i) => div(x, q[i])), rs, div(R.soma(a), R.soma(q)), 'sub')];
  })], 'denso')}</section>
<section class="grade"><div class="card larga"><h2>Composição do faturamento por mês</h2><p>Em R$ mil no topo das barras${corrente >= 0 ? '. * mês em andamento' : ''}</p><div class="graf" data-g="pilha"></div></div>
<div class="card"><h2>Ticket médio por mês</h2><div class="graf" data-g="ticket"></div></div>
<div class="card"><h2>Participação no ano</h2>${tabela(['Vendedor', 'Faturamento', 'Participação', 'Pedidos', 'Ticket'], [...[...v].map(([c, x]) => [nome(c), [x], '']), ...totais(v).map(([n, l]) => [n, l, 'total'])].map(([n, l, k]) => {
    const a = R.soma(porMes(l, 'valor')), q = R.soma(porMes(l, 'qtd')); return tr([h(n), reais(a), pc(total ? 100 * a / total : null), num(q), reais(div(a, q))], k); }))}</div></section>`;
  return {html, graf: {pilha: {series, parcial: corrente, n: ultimo + 1}, ticket: {v: val.map((x, i) => i <= ultimo ? div(x, qtd[i]) : null), parcial: corrente}}};
}

export function telaDia({v, cal, hoje, nome, totais}) {
  const todas = [...v.values()], tot = totais(v), no = (l, d, k) => R.soma(l.map(x => x.dias[d]?.[k] ?? 0));
  // Dias até hoje: todos os úteis e os demais que tiveram movimento.
  const dias = Object.keys(cal.dias).filter(d => d <= hoje && (cal.dias[d] || todas.some(x => x.dias[d])));
  const t = R.somar(todas), meta = t.meta; let ac = 0;
  const corpo = dias.map(d => { const x = no(todas, d, 'valor'), q = no(todas, d, 'qtd'), m = meta && cal.uteis ? meta * R.uteisAte(cal, d) / cal.uteis : null; ac += x;
    return tr([`${dm(d)} <small>${DS[R.semana(d)]}</small>`, ...todas.map(y => y.dias[d] ? reais(y.dias[d].valor) : '–'), ...tot.map(([, l]) => `<b>${reais(no(l, d, 'valor'))}</b>`),
      num(q), reais(q ? x / q : null), reais(ac), reais(m), selo(m ? 100 * ac / m : null)]); });
  corpo.push(tr(['Total', ...todas.map(y => reais(y.valor)), ...tot.map(([, l]) => reais(R.somar(l).valor)), num(t.qtd), reais(t.qtd ? t.valor / t.qtd : null), reais(t.valor), reais(meta), selo(meta ? 100 * t.valor / meta : null)], 'total'));
  const html = `<section class="card"><h2>Faturamento por dia</h2><div class="graf" data-g="colunas"></div></section>
<section class="card"><h2>Dia a dia por vendedor</h2><p>Aparecem os dias úteis e os outros dias com venda. O acumulado e a meta consideram todos os vendedores da tabela.</p>
${tabela(['Dia', ...[...v.keys()].map(c => h(nome(c))), ...tot.map(([n]) => h(n)), 'Pedidos', 'Ticket médio', 'Acumulado', 'Meta acumulada', '% meta'], corpo)}</section>`;
  return {html, graf: {colunas: {rotulos: dias.map(d => d.slice(8)), nomes: dias.map(d => `${dm(d)}, ${DS[R.semana(d)]}`), valores: dias.map(d => no(todas, d, 'valor')),
    parcial: dias.at(-1) === hoje ? dias.length - 1 : -1, ref: meta && cal.uteis ? {v: meta / cal.uteis, nome: 'Meta por dia útil'} : null}}};
}

/** metas: {"AAAA-MM": {cod: valor}}; ativos: Set de códigos; lista: [[cod, nome]]. */
export function telaMetas({ano, metas, ativos, lista}) {
  const campo = (c, n, i) => { const x = metas[`${ano}-${String(i + 1).padStart(2, '0')}`]?.[c];
    return `<input data-ven="${h(c)}" data-mes="${i + 1}" value="${x ? num(x, x % 1 ? 2 : 0) : ''}" inputmode="decimal" autocomplete="off" aria-label="${h(`${n}, ${MESES[i]}`)}">`; };
  return {graf: {}, html: `<p id="aviso" role="status" hidden></p><section class="card"><h2>Metas de ${ano} por vendedor</h2><p>Digite o valor de cada mês em reais, por exemplo 166000. Deixe em branco quando não houver meta.</p>
<form id="metas"><div class="rola"><table class="metas"><thead><tr>${th(['Vendedor', ...M])}</tr></thead><tbody>
${lista.map(([c, n]) => `<tr${ativos.has(c) ? '' : ' class="inativo" hidden'}><td>${h(n)}${M.map((_, i) => `<td>${campo(c, n, i)}`).join('')}</tr>`).join('')}</tbody></table></div>
<div class="acoes"><button class="forte">Salvar metas</button>${lista.some(([c]) => !ativos.has(c)) ? '<button type="button" id="todos">Mostrar os outros vendedores do cadastro</button>' : ''}</div></form></section>`};
}
