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
const varia = v => v == null ? '–' : `<span class="${arred(v, 1) > 0 ? 'pos' : arred(v, 1) < 0 ? 'neg' : ''}">${arred(v, 1) > 0 ? '+' : ''}${pc(v)}</span>`;
const selo = v => v == null ? '–' : `<span class="selo ${v >= 100 ? 'bom' : v >= 80 ? 'medio' : 'ruim'}">${pc(v)}</span>`;
const gap = v => v == null ? '–' : `<span class="${v >= 0 ? 'pos' : 'neg'}">${reais(v, true)}</span>`;
export const dm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
export const diaSemana = d => `${dm(d)} ${DS[R.semana(d)]}`;
const th = l => l.map(x => `<th>${x}`).join('');
const tr = (cel, classe = '') => `<tr class="${classe}">${cel.map(c => `<td>${c}`).join('')}</tr>`;
const tabela = (cab, corpo, classe = '') => `<div class="rola"><table class="${classe}"><thead><tr>${th(cab)}</tr></thead><tbody>${corpo.join('')}</tbody></table></div>`;
const cartoes = l => `<section class="kpis">${l.map(([k, x, s]) => `<div class="card"><h2>${k}</h2><b>${x}</b><small>${s}</small></div>`).join('')}</section>`;

const periodo = f => `${dm(f.de)} a ${dm(f.ate)}`;
/** v: Map de código -> linha, já em ordem. totais(v): [[nome, linhas]]. */
export function telaMes({v, fora, ferias, abertos, cal, uteisMes, mes, hoje, nome, totais}) {
  const onde = uteisMes === null ? 'no mês' : 'no período', deles = uteisMes === null ? 'do mês' : 'do período';
  const linhas = [...v].map(([c, x]) => [nome(c), R.indicadores(x)]);
  const tot = totais(v).map(([n, l]) => [n, R.indicadoresTotal(l, cal)]);
  const t = tot[0][1], ritmo = cal.uteis ? 100 * cal.passados / cal.uteis : 0;
  const porMeta = linhas.filter(([, x]) => x.pct !== null).map(([n, x]) => ({nome: n, pct: x.pct, ritmo: x.ritmo, meta: x.meta, valor: x.valor})).sort((a, b) => b.pct - a.pct);
  const linha = ([n, x], classe) => tr([h(n), reais(x.meta), reais(x.valor), selo(x.pct), reais(x.deveria), gap(x.gap), reais(x.media), reais(x.necessaria),
    reais(x.projecao), reais(x.ticket), num(x.qtd), num(x.emit), num(x.pend), reais(x.pendValor), pc(x.conv)], classe);
  const html = `<section class="card"><div class="cal"><div><b>${uteisMes === null ? 'Calendário do mês' : 'Período escolhido'}</b><span>${dm(cal.inicio)} a ${dm(cal.fim)}/${mes.slice(0, 4)}</span></div>
${[['Dias úteis', cal.uteis], ['Dias passados', cal.passados], ['Dias restantes', cal.uteis - cal.passados], ['Feriados', cal.feriados.length], ['Semanas', cal.semanas.length], ['% dos dias', pc(ritmo)]]
    .map(([k, x]) => `<div><span>${k}</span><strong>${x}</strong></div>`).join('')}</div>
<p>Segunda a sexta, sem os feriados${cal.feriados.length ? ` (${h(cal.feriados.map(([d, n]) => `${dm(d)} ${n}`).join(', '))})` : ''}. Hoje conta como dia restante.</p>${ferias.length ? `
<p><b>Férias ${onde}:</b> ${h(ferias.map(f => `${nome(f.ven)} (${periodo(f)})`).join(', '))}. Esses dias não contam como úteis para o vendedor.</p>` : ''}</section>
${cartoes([['Meta', reais(t.meta), uteisMes !== null && t.meta ? `parte do mês: ${cal.uteis} de ${uteisMes} dias úteis` : ''], ['Realizado', reais(t.valor), t.pct === null ? '' : pc(t.pct) + ' da meta'], ['Ticket médio', reais(t.ticket), 'média por pedido'],
    ['Conversão', pc(t.conv), `${num(t.qtd)} pedidos ÷ (${num(t.qtd)} + ${num(t.pend)} orç. pendentes)`], ['Pedidos', num(t.qtd), 'notas de venda ' + onde],
    ['Orç. em aberto', reais(t.pendValor), `${num(t.pend)} de ${num(t.emit)} orçamentos ${deles}`], ['Média diária', reais(t.media), t.necessaria === null ? '' : 'necessária: ' + reais(t.necessaria)],
    ['Projeção', reais(t.projecao), t.meta && t.projecao !== null ? pc(100 * t.projecao / t.meta) + ' da meta' : '']])}
${porMeta.length ? `<section class="grade meta"><div class="card"><h2>Meta atingida</h2><div class="graf" data-g="medidor"></div><p>A marca mostra onde a meta deveria estar pelos dias úteis decorridos.</p></div>
<div class="card"><h2>% da meta atingida por vendedor</h2><p>Quem não alcança a linha vertical está abaixo do ritmo.${ferias.length ? ' Quem teve férias tem a própria marca.' : ''}</p><div class="graf" data-g="porMeta"></div></div></section>` : ''}
<section class="card"><h2>Acompanhamento por vendedor</h2>${tabela(['Vendedor', 'Meta', 'Realizado', '% atingido', 'Deveria estar', 'Gap no ritmo', 'Média diária', 'Meta diária', 'Projeção', 'Ticket médio', 'Pedidos',
    'Orç. emitidos', 'Orç. pendentes', 'R$ orç. pendentes', '% conversão'], [...linhas.map(l => linha(l)), ...tot.map(l => linha(l, 'total'))], 'denso')}
${fora.length ? `<p>Fora da tabela e dos totais, por não terem venda ${onde}: ${h(fora.map(([c, x]) => `${nome(c)} (${[x.meta && 'meta ' + reais(x.meta), x.pend && `${num(x.pend)} orç. em aberto, ${reais(x.pendValor)}`, x.valor && 'devoluções ' + reais(x.valor)].filter(Boolean).join(', ')})`).join('; '))}.</p>` : ''}</section>
<section class="card"><h2>Orçamentos em aberto</h2><p>Feitos ${onde} e ainda pendentes. ${abertos.length > 200 ? `Os 200 maiores de ${num(abertos.length)}` : 'Do maior para o menor valor'}.</p>
<div class="rola alta"><table><thead><tr><th>Cliente<th class="tx">Vendedor<th>Data<th>Dias em aberto<th>Movimento<th>Valor</tr></thead><tbody>
${abertos.slice(0, 200).map(x => `<tr><td>${h(x.cliente)}<td class="tx">${h(nome(x.ven))}<td>${dm(x.data)}/${x.data.slice(0, 4)}<td>${num(Math.max(0, (Date.parse(hoje) - Date.parse(x.data)) / 864e5))}<td>${h(x.id)}<td>${reais(x.valor)}</tr>`).join('') || '<tr><td colspan="6">Nenhum orçamento em aberto ${onde}.</tr>'}</tbody></table></div></section>`;
  return {html, graf: {meta: {pct: t.pct, ritmo: t.ritmo, periodo: ritmo}, porMeta}};
}

export function telaSemana({v, cal, hoje, nome, totais}) {
  const sem = cal.semanas.filter(s => !s.futura), tot = totais(v), calc = l => R.semanasAcumuladas(l, sem);
  const rot = (s, i) => `S${i + 1} · ${dm(s.de)} a ${s.atual ? dm(hoje) + ' (até hoje)' : dm(s.ate)}`;
  const html = `<section class="card"><h2>Realizado por semana</h2><div class="graf" data-g="colunas"></div></section>
${tot.map(([n, l]) => `<section class="card"><h2>Semanas acumuladas: ${h(n[0].toLowerCase() + n.slice(1))}</h2>${tabela(['Semana', 'Dias úteis', 'Realizado na semana', 'Meta acumulada', 'Realizado acumulado', '% meta', 'Gap'],
    calc(l).map((x, i) => tr([rot(sem[i], i), sem[i].uteis, reais(x.na), reais(x.meta), reais(x.acum), selo(x.pct), gap(x.gap)])))}</section>`).join('')}
<section class="card"><h2>Semanas acumuladas por vendedor</h2><p>Semanas de segunda a domingo. A meta acumulada é a meta do mês dividida pelos dias úteis, somada até o fim de cada semana, inclusive a que está em andamento. Na última semana, ela fecha na meta total do mês. Dias de férias não contam para o vendedor.</p>
<div class="rola"><table class="grupos denso"><thead><tr><th rowspan="2">Vendedor${sem.map((s, i) => `<th colspan="3">${rot(s, i)} (${s.uteis} d.u.)`).join('')}</tr><tr>${sem.map(() => '<th class="ini">Meta acum.<th>Real. acum.<th>%').join('')}</tr></thead><tbody>
${[...[...v].map(([c, x]) => [nome(c), [x], '']), ...tot.map(([n, l]) => [n, l, 'total'])].map(([n, l, k]) => `<tr class="${k}"><td>${h(n)}${calc(l).map(y => `<td class="ini">${reais(y.meta)}<td>${reais(y.acum)}<td>${selo(y.pct)}`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
  return {html, graf: {colunas: {rotulos: sem.map((_, i) => 'S' + (i + 1)), nomes: sem.map(rot), valores: calc([...v.values()]).map(x => x.na), parcial: sem.at(-1).atual ? sem.length - 1 : -1}}};
}

/** Aqui cada linha de v é {valor, qtd, meta, deveria}, listas de 12. */
export function telaAno({v, edita, ano, hoje, corte, nome, totais, antes, cortado}) {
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
  const quadros = totais(v).map(([n, l]) => [n, R.metaPorMes(l)]), geral = quadros[0][1];
  const lm = (n, x, k) => tr([n, reais(x.meta), reais(x.valor), selo(x.pct), reais(x.deveria), gap(x.gap)], k);
  // Resumo no topo: só os meses com meta, para não comparar a meta de alguns com o resultado do ano inteiro.
  const comMeta = MESES.filter((_, i) => geral.meses[i].meta).map(m => m.toLowerCase()), n = comMeta.length, faltam = ultimo + 1 - n;
  const quais = n === 1 ? comMeta[0] : n > 1 ? comMeta.slice(0, -1).join(', ') + ' e ' + comMeta.at(-1) : '';
  const resumo = `<section class="card"><h2>Meta total x resultado total em ${ano}</h2>${n ? `<p>${faltam ? `<b>Considera só ${quais}</b>, ${n === 1 ? 'o mês' : 'os meses'} com meta digitada. ${faltam === 1 ? 'Falta a meta de 1 mês' : `Faltam as metas de ${faltam} meses`}${edita ? '; digite na aba Metas' : ''}.` : `Soma ${corrente >= 0 ? `de janeiro a ${MESES[ultimo].toLowerCase()}` : 'dos 12 meses'}.`}${corrente >= 0 && geral.meses[corrente].meta ? ` ${MESES[corrente]} está em andamento.` : ''}</p>
${tabela(['', 'Meta total', 'Resultado total', '% atingido', 'Deveria estar', 'Gap no ritmo'], quadros.map(([nm, q]) => lm(h(nm), q.total ?? {}, 'total')), 'resumo')}` : `<p>Ainda não há metas de ${ano}.${edita ? ' Digite-as na aba Metas para comparar.' : ''}</p>`}</section>`;
  const metas = n ? `<section class="card"><h2>Meta total x realizado por mês em ${ano}</h2><p>A meta soma os vendedores com venda no mês. “Deveria estar” é a meta pelos dias úteis já passados: com 50% dos dias, 50% da meta. Em mês fechado, é a meta inteira.${faltam ? ' Mês sem meta digitada aparece sem comparação e fica fora do total.' : ''}</p>
<div class="graf" data-g="metaMes"></div></section>
<section class="grade">${quadros.map(([n, q]) => `<div class="card"><h2>${h(n)}</h2>${tabela(['Mês', 'Meta', 'Realizado', '% atingido', 'Deveria estar', 'Gap no ritmo'],
    [...q.meses.slice(0, ultimo + 1).map((x, i) => lm(MESES[i] + (i === corrente ? '*' : ''), x)), ...(q.total ? [lm(q.com > 1 ? `Total (${q.com} meses com meta)` : 'Total (1 mês com meta)', q.total, 'total')] : [])], 'denso')}</div>`).join('')}</section>` : '';
  const dez = antes.map(([, l]) => porMes(l, 'valor')[11]);
  const evolucao = totais(v).map(([n, l], k) => { const a = porMes(l, 'valor').slice(0, ultimo + 1); return {nome: n, v: a, varia: R.variacoes(a, dez[k])}; });
  // Ano contra ano: o mês em andamento e o acumulado comparam até o mesmo dia.
  const contra = totais(v).map(([n, l], k) => [n, R.contraAnoAnterior(porMes(l, 'valor').slice(0, ultimo + 1), porMes(cortado[k][1], 'valor'))]), ac = contra[0][1];
  const parcialYoy = corrente >= 0 && corte.startsWith(`${ano}-${String(corrente + 1).padStart(2, '0')}`), ly = (nm, x, k) => tr([nm, reais(x.antes), reais(x.atual), `<span class="${x.dif > 0 ? 'pos' : x.dif < 0 ? 'neg' : ''}">${reais(x.dif, true)}</span>`, varia(x.pct)], k);
  const semAntes = ac.com.length && ac.com.length < ultimo + 1 - (corrente >= 0 && !parcialYoy);
  const yoy = `<section class="card"><h2>${ano} x ${ano - 1}: ano contra ano (YoY)</h2>${ac.total ? `<p>Cada mês contra o mesmo mês de ${ano - 1}.${parcialYoy ? ` ${MESES[corrente]} e o acumulado comparam os dois anos só até ${dm(corte)}.` : ''}${semAntes ? ` O acumulado soma só os meses com venda em ${ano - 1}.` : ''}</p>
<div class="graf" data-g="yoy"></div></section>
<section class="grade">${contra.map(([nm, q]) => `<div class="card"><h2>${ano} x ${ano - 1}: ${h(nm[0].toLowerCase() + nm.slice(1))}</h2>${tabela(['Mês', ano - 1, ano, 'Diferença', 'Variação'],
    [...(q.total ? [ly('Acumulado', q.total, 'total')] : []), ...q.meses.map((x, i) => ly(MESES[i] + (i === corrente ? '*' : ''), x))], 'denso')}</div>`).join('')}</section>` : `<p>Ainda não há vendas de ${ano - 1} no mesmo período para comparar.</p></section>`}`;
  const html = `${cartoes(cards)}
${resumo}
${yoy}
<section class="card"><h2>Faturamento mensal por vendedor em ${ano}</h2>${corrente >= 0 ? `<p>* Mês em andamento, até ${dm(hoje)}. A variação dele compara o mês parcial com o anterior inteiro.</p>` : ''}
${tabela(['Vendedor', ...M.map((n, i) => n + (i === corrente ? '*' : '')), 'Total ' + ano], [...[...v].map(([c, x]) => linha(nome(c), x.valor, rs, R.soma(x.valor))), ...totais(v).flatMap(([n, l], k) => {
    const a = porMes(l, 'valor'), q = porMes(l, 'qtd');
    return [linha(n, a, rs, R.soma(a), 'total'), tr(['Variação sobre o mês anterior', ...R.variacoes(a, dez[k]).map((x, i) => i > ultimo ? '–' : varia(x)), '–'], 'sub'), linha('Pedidos', q, nm, R.soma(q), 'sub'), linha('Ticket médio', a.map((x, i) => div(x, q[i])), rs, div(R.soma(a), R.soma(q)), 'sub')];
  })], 'denso')}</section>
<section class="card"><h2>Evolução do faturamento mês a mês em ${ano}</h2><p>O percentual é a variação sobre o mês anterior, no ${h(evolucao[0].nome[0].toLowerCase() + evolucao[0].nome.slice(1))}.${corrente >= 0 ? ' Trecho tracejado: mês em andamento.' : ''}</p><div class="graf" data-g="evolucao"></div></section>
${metas}
<section class="grade"><div class="card larga"><h2>Composição do faturamento por mês</h2><p>Em R$ mil no topo das barras${corrente >= 0 ? '. * mês em andamento' : ''}</p><div class="graf" data-g="pilha"></div></div>
<div class="card"><h2>Ticket médio por mês</h2><div class="graf" data-g="ticket"></div></div>
<div class="card"><h2>Participação no ano</h2>${tabela(['Vendedor', 'Faturamento', 'Participação', 'Pedidos', 'Ticket'], [...[...v].map(([c, x]) => [nome(c), [x], '']), ...totais(v).map(([n, l]) => [n, l, 'total'])].map(([n, l, k]) => {
    const a = R.soma(porMes(l, 'valor')), q = R.soma(porMes(l, 'qtd')); return tr([h(n), reais(a), pc(total ? 100 * a / total : null), num(q), reais(div(a, q))], k); }))}</div></section>`;
  return {html, graf: {yoy: {meses: ac.meses, ano, parcial: corrente}, evolucao: {series: evolucao, parcial: corrente}, metaMes: {meses: geral.meses, n: ultimo + 1, parcial: corrente}, pilha: {series, parcial: corrente, n: ultimo + 1}, ticket: {v: val.map((x, i) => i <= ultimo ? div(x, qtd[i]) : null), parcial: corrente}}};
}

export function telaDia({v, cal, uteisMes, hoje, nome, totais}) {
  const todas = [...v.values()], tot = totais(v), no = (l, d, k) => R.soma(l.map(x => x.dias[d]?.[k] ?? 0));
  // Dias até hoje: todos os úteis e os demais que tiveram movimento.
  const dias = Object.keys(cal.dias).filter(d => d <= hoje && (cal.dias[d] || todas.some(x => x.dias[d])));
  const t = R.somar(todas), meta = t.meta; let ac = 0;
  const corpo = dias.map(d => { const x = no(todas, d, 'valor'), q = no(todas, d, 'qtd'), m = R.metaAte(todas, d); ac += x;
    return tr([`${dm(d)} <small>${DS[R.semana(d)]}</small>`, ...todas.map(y => y.dias[d] ? reais(y.dias[d].valor) : '–'), ...tot.map(([, l]) => `<b>${reais(no(l, d, 'valor'))}</b>`),
      num(q), reais(q ? x / q : null), reais(ac), reais(m), selo(m ? 100 * ac / m : null)]); });
  corpo.push(tr(['Total', ...todas.map(y => reais(y.valor)), ...tot.map(([, l]) => reais(R.somar(l).valor)), num(t.qtd), reais(t.qtd ? t.valor / t.qtd : null), reais(t.valor), reais(meta), selo(meta ? 100 * t.valor / meta : null)], 'total'));
  const html = `<section class="card"><h2>Faturamento por dia</h2><div class="graf" data-g="colunas"></div></section>
<section class="card"><h2>Dia a dia por vendedor</h2><p>Aparecem os dias úteis e os outros dias com venda. O acumulado e a meta consideram todos os vendedores da tabela${uteisMes === null ? '' : ' e começam no primeiro dia do período, com a meta proporcional aos dias úteis'}.</p>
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

/** feriados: [{data, nome, fecha, chave, municipal}] do ano, com chave só nos cadastrados; ferias: [{ven, de, ate, uteis}]. */
export function telaFolgas({ano, falta, feriados, ferias, ativos, lista, sql}) {
  const data = d => `${dm(d)}/${d.slice(0, 4)}`, trava = falta ? ' disabled' : '';
  const op = l => l.map(([c, n]) => `<option value="${h(c)}">${h(n)}</option>`).join('');
  const outros = lista.filter(([c]) => !ativos.has(c));
  const novo = mun => `<form class="novo feriado" data-municipal="${mun ? 1 : ''}"><label>Data<input type="date" name="data" min="2000-01-01" max="2099-12-31" required${trava}></label><label class="cresce">Nome<input name="nome" maxlength="60" placeholder="Ex.: ${mun ? 'Aniversário da cidade' : 'Carnaval'}" required${trava}></label>
<label>Repete<select name="repete"${trava}><option value="">Só nesse ano</option><option value="1"${mun ? ' selected' : ''}>Todo ano</option></select></label><button class="forte"${trava}>Adicionar</button></form>`;
  const linha = (f, i) => `<tr><td>${dm(f.data)} <small>${DS[R.semana(f.data)]}</small><td class="tx">${h(f.nome)}${f.chave?.length === 5 ? ' <small>todo ano</small>' : ''}
<td>${f.chave ? 'Sim' : `<input type="checkbox" data-dia="${i}" aria-label="Fechado em ${dm(f.data)}, ${h(f.nome)}"${f.fecha ? ' checked' : ''}${trava}>`}<td>${f.chave ? `<button type="button" data-feriado="${i}" aria-label="Remover ${h(f.nome)}, ${dm(f.data)}">Remover</button>` : ''}</tr>`;
  const quadro = mun => { const l = feriados.map((f, i) => !!f.municipal === mun ? linha(f, i) : '').join('');
    return l && `<div class="rola"><table><thead><tr><th>Dia<th class="tx">Nome<th>Fechado<th></tr></thead><tbody>${l}</tbody></table></div>`; };
  return {graf: {}, html: `${falta ? `<p class="alerta"><b>Falta um passo:</b> para cadastrar, rode uma vez o arquivo <a href="${h(sql)}" target="_blank" rel="noopener">criar_tabelas.sql</a> no SQL Editor do Supabase e recarregue esta página.</p>` : ''}
<p id="aviso" role="status" hidden></p><div class="grade folgas"><section class="card"><h2>Férias por vendedor em ${ano}</h2><p>Os dias de férias não contam como dias úteis do vendedor no ritmo, na meta diária e na projeção. A meta do mês não muda.</p>
<form id="ferias" class="novo"><label class="cresce">Vendedor<select name="ven" required${trava}><option value="">Escolha</option>${op(lista.filter(([c]) => ativos.has(c)))}${outros.length ? `<optgroup label="Outros do cadastro">${op(outros)}</optgroup>` : ''}</select></label>
<label>Início<input type="date" name="de" min="2000-01-01" max="2099-12-31" required${trava}></label><label>Fim<input type="date" name="ate" min="2000-01-01" max="2099-12-31" required${trava}></label><button class="forte"${trava}>Adicionar</button></form>
${ferias.length ? `<div class="rola"><table><thead><tr><th>Vendedor<th>Início<th>Fim<th>Dias úteis<th></tr></thead><tbody>${ferias.map((f, i) => `<tr><td>${h(f.nome)}<td>${data(f.de)}<td>${data(f.ate)}<td>${num(f.uteis)}<td><button type="button" data-ferias="${i}" aria-label="Remover férias de ${h(f.nome)}, ${periodo(f)}">Remover</button></tr>`).join('')}</tbody></table></div>` : '<p class="nada">Nenhum período de férias cadastrado neste ano.</p>'}</section>
<section class="card"><h2>Feriados municipais em ${ano}</h2><p>Digite aqui os feriados da cidade, como o aniversário do município e o padroeiro.</p>
${novo(true)}${quadro(true) || '<p>Nenhum feriado municipal cadastrado neste ano.</p>'}</section>
<section class="card larga"><h2>Feriados nacionais e outros dias sem expediente em ${ano}</h2><p>Os nacionais já vêm prontos. Desmarque <b>Fechado</b> se a empresa trabalhar no dia; vale só para ${ano}. Para Carnaval, Corpus Christi, feriado estadual ou recesso, adicione a data.</p>
${novo(false)}${quadro(false)}</section></div>`};
}

/** metas: [{id, nome, origem}]; v: Map de código -> {itens: [apurar()], ...comissaoDe()}. */
export function telaComissao({mesN, ano, falta, sql, parcial, futuro, faltaSql, semCusto, margens, sqlNovo, semVendedor, semanas, metas, v, equipe, metaMes, ativos, lista, nome, totais, anterior}) {
  const trava = falta ? ' disabled' : '', op = l => l.map(([k, t]) => `<option value="${h(k)}">${h(t)}</option>`).join('');
  const quando = `${MESES[mesN - 1].toLowerCase()} de ${ano}`, nomeMeta = new Map(metas.map(m => [m.id, m.nome])), ate = parcial ? ' até agora' : '';
  const un = (o, x) => x == null ? '–' : o === 'margem' ? num(x, 2) + '%' : R.ORIGENS[o][1] === 'R$' ? reais(x) : R.ORIGENS[o][1] === '%' ? pc(x) : num(x, x % 1 ? 2 : 0);
  const cx = x => x == null ? '' : num(x, x % 1 ? 2 : 0), pp = x => num(x, 3) + '%', temItens = [...v.values()].some(x => x.itens.length);
  const campo = (n, x, rot, extra = '') => `<input name="${n}" value="${x}" inputmode="decimal" autocomplete="off" aria-label="${h(rot)}"${extra}${trava}>`;
  const sit = b => b === null || futuro ? '–' : `<span class="selo ${b ? 'bom' : 'ruim'}">${b ? 'Bateu' : 'Não bateu'}</span>`;
  const sitDe = i => i.menor && i.batida && parcial ? '<span class="selo bom">No alvo até agora</span>' : sit(i.batida);
  const caixas = (sel, rot = '') => semanas.map((s, i) => `<label title="${dm(s.de)} a ${dm(s.ate)}"><input type="checkbox" data-semana="${i + 1}" aria-label="${h(`Semana ${i + 1}, de ${dm(s.de)} a ${dm(s.ate)}${rot}`)}"${!sel || sel.includes(i + 1) ? ' checked' : ''}${trava}>S${i + 1}</label>`).join('');
  const usa = o => [...v.values()].some(x => x.itens.some(i => i.origem === o));
  const resumo = [...v].map(([c, x]) => `<tr data-regra="${h(c)}"><td>${h(nome(c))}<td>${reais(x.fat)}<td>${reais(x.metaMes)}<td>${sit(x.liberou)}
<td>${campo('basica', num(x.basica, 3), `% da comissão básica, ${nome(c)}`)}<td>${campo('limite', num(x.limite, 3), `Limite do adicional em %, ${nome(c)}`)}
<td><input type="checkbox" name="concorre" aria-label="${h(nome(c))} concorre ao adicional"${x.concorre ? ' checked' : ''}${trava}><td>${x.concorre ? `${pp(x.batido)} de ${pp(x.limite)}` : '–'}<td>${reais(x.vBasica)}<td>${reais(x.vAdicional)}<td><b>${reais(x.total)}</b></tr>`).join('')
    + totais(v).map(([n, l]) => { const s = k => reais(R.soma(l.map(x => x[k]))); return tr([h(n), s('fat'), '', '', '', '', '', '', s('vBasica'), s('vAdicional'), s('total')], 'total'); }).join('');
  const vem = sel => [...Object.entries(R.ORIGENS).map(([k, [t]]) => [k, k === 'manual' ? t : `Do sistema: ${t.toLowerCase()}`]), ['menor', 'Digitado por mim (menos é melhor)']].map(([k, t]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${h(t)}</option>`).join('');
  const S = l => l.map(s => 'S' + s).join(', ');
  const notaSemanas = i => { const l = [i.batidas.length && S(i.batidas), i.ferias.length && `férias: ${S(i.ferias)}${i.pagas ? '' : ', se bater a meta do mês'}`].filter(Boolean); return l.length ? ` <small>(${l.join('; ')})</small>` : ''; };
  // Fim de cada vendedor: soma dos pesos, que deve fechar no limite, e o peso batido, que para nele. Peso batido só vira comissão com a meta de faturamento do mês.
  const dif = x => { const d = R.arred(x.pesos - x.limite); return x.concorre && d ? `<br><small class="neg">${d < 0 ? 'faltam' : 'passam'} ${pp(Math.abs(d))} ${d < 0 ? 'para' : 'de'} ${pp(x.limite)}</small>` : ''; };
  const fecho = (c, x) => { const paga = futuro ? '' : !x.concorre ? 'não concorre ao adicional' : x.liberou ? `adicional${ate}: ${reais(x.vAdicional)}`
      : x.liberou === null ? 'adicional não liberado: falta a meta de faturamento na aba Metas' : parcial ? 'adicional ainda não liberado: falta bater a meta de faturamento' : 'adicional não pago: não bateu a meta de faturamento';
    return `<tr class="total" data-fecho="${h(c)}"><td colspan="5">Total de ${h(nome(c))}${paga && ` <small>(${paga})</small>`}<td>${futuro ? '–' : `${pp(x.batido)} batido`}<td>${pp(x.pesos)}${dif(x)}<td></tr>`; };
  const linhas = [...v].map(([c, x]) => x.itens.map((i, k) => { const quem = `${nomeMeta.get(i.meta)}, ${nome(c)}`;
    return `<tr data-ven="${h(c)}" data-meta="${i.meta}"><td>${k ? '' : h(nome(c))}<td class="tx">${h(nomeMeta.get(i.meta))}
<td>${i.origem === 'semanas' ? `<span class="semanas">${caixas(i.semanas, `, ${quem}`)}</span>` : (i.menor ? '<small>até</small> ' : '') + campo('alvo', cx(i.fixado), `Alvo de ${quem}`, i.fixado === null && i.alvo ? ` placeholder="${cx(i.alvo)}"` : '')}
<td>${i.origem === 'manual' ? campo('resultado', cx(i.resultado), `Resultado de ${quem}`) : i.origem === 'semanas' && i.resultado !== null && !futuro ? `${i.resultado} de ${i.total}${notaSemanas(i)}` : futuro ? '–' : un(i.origem, i.resultado)}<td>${futuro ? '–' : pc(i.pct)}
<td>${futuro && (i.alvo !== null || (i.origem === 'semanas' && metaMes[c])) ? (i.origem === 'semanas' ? `até ${pp(i.maximo)}` : '–') : i.batida === null ? `<span class="neg">falta ${['faturamento', 'semanas'].includes(i.origem) && !metaMes[c] ? 'a meta na aba Metas' : i.alvo || (i.menor && i.alvo === 0) ? 'o resultado' : 'o alvo'}</span>` : i.origem === 'semanas' ? `<span class="selo ${i.batida ? 'bom' : 'ruim'}">${pp(i.ganho)} de ${pp(i.maximo)}</span>` : sitDe(i)}<td>${i.origem === 'semanas' ? '<small>por semana</small> ' : ''}${campo('peso', num(i.peso, 3), `Peso em % de ${quem}`)}
<td><button type="button" data-tirar aria-label="Remover ${h(quem)}">Remover</button></tr>`; }).join('') + (x.itens.length ? fecho(c, x) : '')).join('');
  const mm = m => `${M[+m.slice(5) - 1]}/${m.slice(2, 4)}`, pm = x => x == null ? '–' : num(x, 2) + '%';
  const linhaMargem = (n, l, classe) => { const x = R.margens(l, margens.meses); return tr([h(n), ...x.meses.map(pm), `<b>${pm(x.periodo)}</b>`], classe); };
  const quadroMargem = margens.v.size ? `<section class="card" id="margens"><h2>Margem de lucro por vendedor, ${mm(margens.meses[0])} a ${mm(margens.meses[5])}</h2><p>Faturamento menos o custo dos produtos no dia da venda, dividido pelo faturamento. Não desconta impostos, taxas nem comissão. A coluna Período é o lucro dos seis meses sobre o faturamento dos seis meses, não a média das margens.${margens.meses[5] === margens.atual ? ` ${mm(margens.atual)} ainda está em andamento.` : ''}${margens.semCusto ? ` Itens sem custo ficam fora: ${margens.semCusto < .1 ? 'menos de 0,1%' : pc(margens.semCusto)} do faturamento do período.` : ''}</p>
${tabela(['Vendedor', ...margens.meses.map(mm), 'Período'], [...[...margens.v].map(([c, y]) => linhaMargem(nome(c), y.l, '')), ...totais(margens.v).map(([n, l]) => linhaMargem(n, l.flatMap(y => y.l), 'total'))])}</section>` : '';
  return {graf: {}, html: `${falta ? `<p class="alerta"><b>Falta um passo:</b> para usar esta aba, rode uma vez o arquivo <a href="${h(sql)}" target="_blank" rel="noopener">criar_tabelas.sql</a> no SQL Editor do Supabase e recarregue esta página.</p>` : ''}${faltaSql ? `<p class="alerta"><b>Falta um passo:</b> o banco do painel não recebeu a última atualização. Sem ela, a meta de margem de lucro não funciona; o resto continua valendo. Rode uma vez o arquivo <a href="${h(sqlNovo)}" target="_blank" rel="noopener">comissao_atualizacao.sql</a> no SQL Editor do Supabase e recarregue esta página.</p>` : ''}
<p id="aviso" role="status" hidden></p><form id="comissoes"><section class="card"><h2>Comissão de ${quando}</h2><p>A básica é paga sempre. O adicional só é liberado para quem bate a meta de faturamento da aba Metas, e soma os pesos das metas batidas. Os percentuais são sobre o faturamento do vendedor e ficam guardados por mês; o mês seguinte começa com os do anterior.${parcial ? ' Mês em andamento: os valores mudam até o fechamento.' : futuro ? ' Este mês ainda não começou: deixe as metas e os pesos prontos, e os resultados aparecem com as vendas.' : ''}</p>
${v.size ? `<div class="rola"><table class="metas curta denso"><thead><tr>${th(['Vendedor', 'Faturamento' + ate, 'Meta', 'Meta de faturamento', '% básica', 'Limite adicional %', 'Concorre ao adicional', 'Pesos batidos', 'Básica', 'Adicional', 'Comissão'])}</tr></thead><tbody>${resumo}</tbody></table></div>
<div class="acoes"><button class="forte"${trava}>Salvar alterações</button></div>` : '<p>Nenhum vendedor com venda no mês.</p>'}</section>
<section class="card"><h2>Metas do adicional por vendedor</h2><p>Com o alvo em branco, o faturamento usa a meta da aba Metas. Em semanas batidas, marque as semanas que valem; cada uma que for batida paga o peso, e a meta dela é a do mês proporcional aos dias úteis da semana. Semana inteira de férias é paga se o vendedor bater a meta de faturamento do mês; para não pagar, desmarque-a. Os pesos de cada vendedor devem somar o limite, e o adicional para nele.${usa('margem') ? ` Margem de lucro é o faturamento menos o custo dos produtos no dia da venda, dividido pelo faturamento; o alvo é em %. Não desconta impostos, taxas nem comissão.${semCusto ? ` Itens sem custo ficam fora: ${semCusto < .1 ? 'menos de 0,1%' : pc(semCusto)} do faturamento do mês.` : ''}` : ''}${usa('pendentes') ? ' Orçamentos pendentes são os feitos no mês e ainda em aberto; bate quem fica no alvo ou abaixo.' : ''}${usa('cadastros') || usa('novos') ? ' Cliente novo é o cadastrado no mês, e conta uma vez. O cadastro vai para o vendedor da primeira venda, pedido ou orçamento do cliente até o fim do mês; a venda, para quem fez a primeira venda no mês.' : ''}${usa('cadastros') && semVendedor ? ` ${semVendedor === 1 ? '1 cliente cadastrado no mês não tem' : `${semVendedor} clientes cadastrados no mês não têm`} vendedor identificado e não ${semVendedor === 1 ? 'conta' : 'contam'} para ninguém.` : ''}</p>
${temItens ? `<div class="rola"><table class="metas curta denso"><thead><tr><th>Vendedor<th class="tx">Meta<th>Alvo<th>Resultado${ate}<th>% atingido<th>Situação<th>Peso %<th></tr></thead><tbody>${linhas}</tbody></table></div>
<div class="acoes"><button class="forte">Salvar alterações</button></div>` : `<p>Nenhuma meta escolhida neste mês.</p>${falta ? '' : `<div class="acoes"><button type="button" id="copiar">Copiar de ${anterior}</button></div>`}`}</section></form>
${quadroMargem}
<section class="grade folgas"><div class="card"><h2>Escolher meta para o vendedor</h2><p>O peso é a parte do adicional que a meta paga, como 0,100 ou 0,125. Em semanas batidas, é o peso de cada semana.</p><p>Semanas deste mês: ${semanas.map((s, i) => `<b>S${i + 1}</b> ${dm(s.de)} a ${dm(s.ate)}`).join(', ')}.</p>
<form id="lancar" class="novo"><label class="cresce">Vendedor<select name="ven" required${trava}><option value="">Escolha</option>${equipe.length ? `<option value="*">Todos ${parcial || futuro ? 'do quadro acima' : 'com venda no mês'}</option>` : ''}${op(lista.filter(([c]) => ativos.has(c)))}</select></label>
<label class="cresce">Meta<select name="meta" required${trava}><option value="">${metas.length ? 'Escolha' : 'Cadastre uma meta antes'}</option>${op(metas.map(m => [m.id, m.nome]))}</select></label>
<fieldset id="semanas" class="semanas" hidden><legend>Semanas que valem</legend>${caixas()}</fieldset><label id="alvo">Alvo<input name="alvo" inputmode="decimal" autocomplete="off" size="10"${trava}></label><label>Peso %<input name="peso" inputmode="decimal" autocomplete="off" size="6" placeholder="0,125" required${trava}></label><button class="forte"${trava}>Adicionar</button></form></div>
<div class="card"><h2>Cadastro de metas</h2><p>Diga de onde vem o resultado: do sistema, ou digitado por você a cada mês, como em ligações. Para corrigir uma meta já cadastrada, troque o resultado dela na lista.</p>
<form id="cadastro" class="novo"><label class="cresce">Nome<input name="nome" maxlength="60" placeholder="Ex.: Ligações" required${trava}></label><label>Resultado<select name="origem"${trava}>${vem('faturamento')}</select></label><button class="forte"${trava}>Cadastrar</button></form>
${metas.length ? tabela(['Meta', 'Resultado', ''], metas.map(m => tr([h(m.nome), `<select data-origem="${m.id}" aria-label="Resultado da meta ${h(m.nome)}"${trava}>${vem(m.origem === 'manual' && m.menor ? 'menor' : m.origem)}</select>`, `<button type="button" data-apagar="${m.id}" aria-label="Remover a meta ${h(m.nome)}">Remover</button>`]))) : '<p>Nenhuma meta cadastrada.</p>'}</div></section>`};
}
