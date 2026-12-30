import * as C from './config.js';
import * as R from './regras.js';
import * as T from './telas.js';
import { desenhar } from './graficos.js';

const raiz = document.getElementById('raiz'), {h} = T, $ = s => raiz.querySelector(s);
const ABAS = {mes: 'Visão mês', semana: 'Visão semana', ano: 'Visão anual', dia: 'Visão diária', metas: 'Metas', folgas: 'Feriados e férias', comissao: 'Comissionamento'};
const POR_ANO = ['metas', 'folgas']; // abas de cadastro sem mês
const SO_EDITA = [...POR_ANO, 'comissao']; // abas de cadastro: vão até o fim do ano que vem, e o login de consulta não vê
const SQL_TABELAS = 'https://github.com/calibergestao11-png/painel-alpha-odonto/blob/main/supabase/criar_tabelas.sql';
const cuiaba = (d, o) => d.toLocaleString('sv-SE', {timeZone: 'America/Cuiaba', ...o});
const hojeAgora = () => cuiaba(new Date()).slice(0, 10);
class Aviso extends Error {}

let sb, base = null, cache = new Map(), pedido = 0, recado = '';

// ---------------------------------------------------------------- dados
/** Lê a tabela inteira, em partes (o Supabase devolve no máximo 1.000 linhas por vez). */
async function ler(tabela, ordem, filtro = q => q) {
  const r = [];
  for (;;) {
    let q = filtro(sb.from('painel_' + tabela).select('*'));
    for (const c of ordem) q = q.order(c);
    const {data, error} = await q.range(r.length, r.length + 999);
    if (error) throw error;
    r.push(...data);
    if (data.length < 1000) return r;
  }
}
async function carregarBase() {
  const [vendedores, carga, metas, folgas, edita] = await Promise.all([ler('vendedores', ['cod']), ler('carga', ['unica']), ler('metas', ['mes', 'ven']), lerFolgas(), podeEditar()]);
  if (!carga.length) {
    const {data} = await sb.auth.getUser();
    throw new Aviso(`O login funcionou, mas não há dados para mostrar. Ou ${data.user?.email ?? 'este usuário'} ainda não foi liberado (liberar_acesso.sql), ou a primeira atualização ainda não rodou no GitHub.`);
  }
  const b = {nomes: new Map(vendedores.map(x => [x.cod, titulo(x.nome)])), carga: carga[0], metas: {}, folgas, edita};
  for (const m of metas) (b.metas[m.mes] ??= {})[m.ven] = +m.valor;
  return b;
}
/** Login completo ou só de consulta? Aqui só decide o que aparece: quem impede a gravação é o banco. */
async function podeEditar() {
  const {data, error} = await sb.rpc('painel_edita');
  if (error?.code === 'PGRST202') return true; // banco ainda sem essa função: só existem logins completos
  if (error) throw error;
  return data === true;
}
const semTabela = e => e?.code === 'PGRST205' || e?.code === '42P01';
/** Feriados e férias cadastrados. Sem as tabelas, o painel segue só com os feriados fixos. */
async function lerFolgas() {
  try {
    const [feriados, ferias] = await Promise.all([ler('feriados', ['dia']), ler('ferias', ['de', 'ven'])]);
    return {feriados, ferias};
  } catch (e) { if (semTabela(e)) return {falta: true, feriados: [], ferias: []}; throw e; }
}
const extras = () => ({...C.SEM_EXPEDIENTE, ...Object.fromEntries(base.folgas.feriados.map(f => [f.dia, f.fecha ? f.nome : null]))});
const titulo = s => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, c) => a + c.toUpperCase());
function doAno(ano) {
  if (!cache.has(ano)) {
    const p = Promise.all([
      ler('vendas', ['dia', 'ven'], q => q.gte('dia', `${ano}-01-01`).lte('dia', `${ano}-12-31`)),
      ler('orcamentos', ['mes', 'ven'], q => q.gte('mes', `${ano}-01`).lte('mes', `${ano}-12-31`)),
      ler('abertos', ['id'], q => q.gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`))]);
    p.catch(() => cache.delete(ano));
    cache.set(ano, p);
  }
  return cache.get(ano);
}

// ---------------------------------------------------------------- estado, no endereço (#aba/ano/mês/período)
function estado() {
  const [a, y, m, p] = location.hash.slice(1).split('/'), hoje = hojeAgora(), aba = Object.hasOwn(ABAS, a) && (base.edita || !SO_EDITA.includes(a)) ? a : 'mes';
  const adiante = SO_EDITA.includes(aba), ultimo = +hoje.slice(0, 4) + (adiante ? 1 : 0), ano = Math.min(ultimo, Math.max(2000, +y || +hoje.slice(0, 4)));
  let mes = `${ano}-${String(Math.min(12, Math.max(1, +m || +hoje.slice(5, 7)))).padStart(2, '0')}`;
  if (!adiante && (+y > ultimo || mes > hoje.slice(0, 7))) mes = hoje.slice(0, 7);
  const periodo = R.lerPeriodo(mes, p);
  return {aba, ano, mes, mesN: +mes.slice(5), hoje, periodo, p: periodo ? p : ''};
}
const endereco = (aba, ano, mes, p) => `#${aba}/${ano}/${mes}${p ? '/' + p : ''}`;
const COM_PERIODO = ['mes', 'dia']; // abas em que dá para escolher as datas dentro do mês

// ---------------------------------------------------------------- telas
const nome = c => base.nomes.get(c) || (c === '' ? 'Sem vendedor' : `Vendedor ${c}`);
const separado = c => R.mesmoNome(nome(c), C.VENDEDOR_SEPARADO);
const totais = v => { const s = C.VENDEDOR_SEPARADO;
  return s ? [[`Total com ${s}`, [...v.values()]], [`Total sem ${s}`, [...v].filter(([c]) => !separado(c)).map(x => x[1])]] : [['Total', [...v.values()]]]; };
const ordenar = l => new Map(l.sort((a, b) => b[1].ordem - a[1].ordem));

/** Primeiro os vendedores com venda nos últimos 12 meses ou com meta no ano. */
async function vendedoresDoAno(ano, hoje) {
  const y = +hoje.slice(0, 4), desde = R.somaDias(hoje, -365), vendas = [...(await doAno(y - 1))[0], ...(await doAno(y))[0]];
  const ativos = new Set(vendas.filter(x => x.dia >= desde && x.qtd > 0 && x.ven !== '').map(x => x.ven));
  for (const m in base.metas) if (m.startsWith(ano + '-')) Object.keys(base.metas[m]).forEach(c => ativos.add(c));
  const lista = [...new Set([...ativos, ...base.nomes.keys()])].map(c => [c, nome(c)]).sort((a, b) => ativos.has(b[0]) - ativos.has(a[0]) || a[1].localeCompare(b[1], 'pt-BR'));
  return {ativos, lista};
}
/** Os automáticos do ano (nacionais e config.js) e os cadastrados, em ordem de data. */
function feriadosDoAno(ano) {
  const fixos = R.feriados(ano, C.SEM_EXPEDIENTE), l = [];
  for (const f of base.folgas.feriados) { const data = f.dia.length === 5 ? `${ano}-${f.dia}` : f.dia;
    if (f.fecha && data.startsWith(ano + '-') && !fixos[data]) l.push({data, nome: f.nome, fecha: true, chave: f.dia, municipal: f.municipal}); }
  const valem = R.feriados(ano, extras());
  for (const data in fixos) l.push({data, nome: fixos[data], fecha: data in valem});
  return l.sort((a, b) => a.data.localeCompare(b.data));
}
const feriasDoAno = ano => base.folgas.ferias.filter(f => f.de <= `${ano}-12-31` && f.ate >= `${ano}-01-01`)
  .map(f => ({...f, nome: nome(f.ven), uteis: R.diasUteis(f.de, f.ate, extras())}));

const mesAnterior = mes => R.somaDias(mes + '-01', -1).slice(0, 7);
/** Comissão do mês já apurada. Só o login completo consegue ler. */
async function comissoes({ano, mes, mesN, hoje}) {
  let metas = [], linhas = [], regras = [], falta = false; const doMes = q => q.eq('mes', mes);
  try { [metas, linhas, regras] = await Promise.all([ler('comissao_metas', ['nome']), ler('comissoes', ['ven', 'meta'], doMes), ler('comissao_regras', ['mes', 'ven'], q => q.lte('mes', mes))]); }
  catch (e) { if (!semTabela(e)) throw e; falta = true; }
  // Corrige aqui e grava na próxima vez que ele salvar.
  const corrigidas = metas.filter(R.eraPendentes); for (const m of corrigidas) m.origem = 'pendentes';
  // Clientes novos: nulo enquanto a tabela não existe ou nunca foi carregada.
  const novos = await ler('novos', ['mes', 'ven'], q => q.gte('mes', `${ano - 1}-01`)).catch(e => { if (!semTabela(e)) throw e; return []; });
  const clientes = new Map(novos.filter(r => r.mes === mes).map(r => [r.ven, r]));
  // Lucratividade: nulo enquanto a tabela não existe.
  const lucro = await ler('lucro', ['ven'], doMes).catch(e => { if (!semTabela(e)) throw e; return null; });
  const [vendas, orcs] = await doAno(ano), x = new Map(), de = c => { if (!x.has(c)) x.set(c, R.vazio()); return x.get(c); };
  for (const r of vendas) if (r.dia.startsWith(mes)) { const y = de(r.ven); y.valor += +r.valor; y.qtd += r.qtd; y.dias[r.dia] = {valor: +r.valor}; }
  for (const o of orcs) if (o.mes.startsWith(mes)) de(o.ven).pend += o.pendentes;
  const cal = R.calendario(mes, hoje, extras()), porId = new Map(metas.map(m => [m.id, m])), regra = new Map(regras.map(r => [r.ven, r])), /* fica a mais recente até este mês */ metaMes = base.metas[mes] ?? {}, n = q => q === null ? null : +q;
  const comVenda = [...x].filter(([c, y]) => y.qtd > 0 && c !== '').map(([c]) => c), ant = mesAnterior(mes), v = new Map(), atual = hoje.slice(0, 7), doAnoTodo = await vendedoresDoAno(ano, hoje);
  // Mês em andamento ou que ainda vai começar: entra também quem tem meta nele; sem metas, quem tinha no mês anterior.
  const equipe = mes < atual ? comVenda : [...new Set([...comVenda, ...Object.keys(base.metas[mes] ?? base.metas[ant] ?? {})])];
  if (!equipe.length && mes >= atual) equipe.push(...doAnoTodo.ativos);
  const quem = [...new Set([...equipe, ...linhas.map(l => l.ven)])].sort((a, b) => nome(a).localeCompare(nome(b), 'pt-BR'));
  for (const c of quem) { const y = R.indicadores(de(c), cal), r = regra.get(c);
    y.semanasDoMes = cal.semanas.length;
    if (novos.length) { const k = clientes.get(c); y.cadastros = k?.cadastrados ?? 0; y.novos = k?.compraram ?? 0; }
    y.margem = R.margem((lucro ?? []).filter(l => l.ven === c));
    y.semanas = R.semanasBatidas({meta: metaMes[c], dias: y.dias, cal: R.comFerias(cal, base.folgas.ferias.filter(f => f.ven === c), hoje)}, cal.semanas);
    const itens = linhas.filter(l => l.ven === c).map(l => ({...R.apurar({...l, alvo: n(l.alvo), peso: +l.peso, resultado: n(l.resultado)}, porId.get(l.meta).origem, mes > atual ? {...y, pend: null} : y, metaMes[c], R.menosMelhor(porId.get(l.meta))), fixado: n(l.alvo)}));
    v.set(c, {itens, ...R.comissaoDe(y.valor, metaMes[c], {basica: +(r?.basica ?? 0), limite: +(r?.limite ?? 1), concorre: r?.concorre ?? true}, itens)}); }
  return {ano, mes, mesN, falta, sql: SQL_TABELAS, parcial: mes === atual, futuro: mes > atual, corrigidas, semanas: cal.semanas, comEscolha: linhas.some(l => 'semanas' in l), desatualizado: metas.some(m => !('menor' in m)), faltaSql: !falta && (!lucro || metas.some(m => !('menor' in m))), semCusto: R.foraDaMargem(lucro ?? []), sqlNovo: SQL_TABELAS.replace('criar_tabelas', 'comissao_atualizacao'), metas, semVendedor: clientes.get('')?.cadastrados ?? 0, equipe, metaMes, nome, totais, v,
    anterior: `${T.MESES[+ant.slice(5) - 1].toLowerCase()} de ${ant.slice(0, 4)}`, ...doAnoTodo};
}

async function montar(e, avisos) {
  const {aba, ano, mes, hoje} = e;
  if (aba === 'metas') return T.telaMetas({ano, metas: base.metas, ...await vendedoresDoAno(ano, hoje)});
  if (aba === 'folgas') return T.telaFolgas({ano, falta: base.folgas.falta, sql: SQL_TABELAS, feriados: feriadosDoAno(ano), ferias: feriasDoAno(ano), ...await vendedoresDoAno(ano, hoje)});
  if (aba === 'comissao') { const d = await comissoes(e); return {...T.telaComissao(d), dados: d}; }
  const [vendas, orcs, todosAbertos] = await doAno(ano);
  if (base.edita && C.VENDEDOR_SEPARADO && ![...base.nomes.keys()].some(separado)) avisos.push(`Nenhum vendedor do cadastro começa com “${C.VENDEDOR_SEPARADO}”, então os totais com e sem ficam iguais. Corrija VENDEDOR_SEPARADO em config.js.`);
  const v = new Map(), pegar = (c, novo) => { if (!v.has(c)) v.set(c, novo()); return v.get(c); };
  if (aba === 'ano') {
    const doze = () => Array(12).fill(0), somarNo = (x, r) => { const i = +r.dia.slice(5, 7) - 1; x.valor[i] += +r.valor; x.qtd[i] += r.qtd; };
    for (const r of vendas) { const x = pegar(r.ven, () => ({valor: doze(), qtd: doze(), meta: doze(), deveria: doze(), ordem: 0})); somarNo(x, r); x.ordem += +r.valor; }
    // Ano anterior: inteiro, e cortado no mesmo dia até onde vão os dados deste ano (a carga traz as vendas até a véspera).
    const antes = new Map(), cortado = new Map(), cargaDe = base.carga.origem_em?.slice(0, 10) ?? hoje;
    const corte = vendas.reduce((m, r) => r.dia > m && r.dia <= hoje ? r.dia : m, R.somaDias(cargaDe < hoje ? cargaDe : hoje, -1));
    if (ano > base.carga.primeiro_ano) for (const r of (await doAno(ano - 1))[0]) for (const [mapa, vale] of [[antes, true], [cortado, `${ano}${r.dia.slice(4)}` <= corte]]) {
      if (!mapa.has(r.ven)) mapa.set(r.ven, {valor: doze(), qtd: doze()});
      if (vale) somarNo(mapa.get(r.ven), r); }
    for (const [c, x] of antes) if (!R.soma(x.qtd)) { antes.delete(c); cortado.delete(c); }
    // Metas de quem vendeu em cada mês, como na Visão mês. No mês em andamento, o esperado vai até ontem.
    for (let i = 0; i < 12; i++) { const m = `${ano}-${String(i + 1).padStart(2, '0')}`, metas = base.metas[m];
      if (!metas || m > hoje.slice(0, 7)) continue;
      const cal = R.calendario(m, hoje, extras());
      for (const c in metas) { const x = v.get(c); if (!x?.qtd[i]) continue;
        x.meta[i] = metas[c];
        x.deveria[i] = R.indicadores({...R.vazio(), meta: metas[c]}, R.comFerias(cal, base.folgas.ferias.filter(f => f.ven === c), hoje)).deveria ?? metas[c]; } }
    const l = [...v].filter(([, x]) => R.soma(x.qtd) > 0);
    return l.length ? T.telaAno({v: ordenar(l), edita: base.edita, ano, hoje, corte, nome, totais, antes: totais(antes), cortado: totais(cortado)}) : null;
  }
  const periodo = COM_PERIODO.includes(aba) ? e.periodo : null, calMes = R.calendario(mes, hoje, extras());
  const cal = periodo ? R.calendario(mes, hoje, extras(), periodo) : calMes, linha = c => pegar(c, R.vazio);
  for (const r of vendas) if (r.dia in cal.dias) { const x = linha(r.ven), valor = +r.valor;
    x.dias[r.dia] = {valor, qtd: r.qtd}; x.valor += valor; x.qtd += r.qtd; if (r.dia < hoje) x.ateOntem += valor; }
  const metas = base.metas[mes];
  if (metas) for (const c in metas) linha(c).meta = metas[c];
  else avisos.push(`Não há metas cadastradas para ${T.MESES[e.mesN - 1]} de ${ano}.${base.edita ? ' Digite-as na aba Metas.' : ''}`);
  for (const o of orcs) if (periodo ? o.mes in cal.dias : o.mes.startsWith(mes)) { const x = linha(o.ven);
    x.emit += o.emitidos; x.pend += o.pendentes; x.pendValor += +o.valor_pendente; }
  const abertos = todosAbertos.filter(a => a.data in cal.dias).sort((a, b) => b.valor - a.valor);
  for (const [c, x] of v) { const suas = base.folgas.ferias.filter(f => f.ven === c); x.cal = R.comFerias(cal, suas, hoje);
    // Num período, a meta é a parte do mês que cabe aos dias úteis dele.
    if (periodo && x.meta) x.meta = x.meta * x.cal.uteis / (R.comFerias(calMes, suas, hoje).uteis || 1) || null; }
  const ferias = base.folgas.ferias.filter(f => f.de <= cal.fim && f.ate >= cal.inicio);
  const l = [...v].filter(([, x]) => x.qtd > 0), fora = [...v].filter(([, x]) => !x.qtd && (x.meta || x.pend || x.valor));
  l.forEach(([, x]) => { x.ordem = x.valor; });
  if (!l.length) return null;
  return {mes: T.telaMes, semana: T.telaSemana, dia: T.telaDia}[aba]({v: ordenar(l), fora, ferias, abertos, cal, uteisMes: periodo ? calMes.uteis : null, mes, hoje, nome, totais});
}

async function mostrar() {
  const n = ++pedido, avisos = [];
  $('main')?.classList.add('carregando');
  try {
    base ??= await carregarBase();
    if (n !== pedido) return;
    const e = estado(), {aba, ano, mes, mesN, hoje, p} = e;
    const tela = await montar(e, avisos);
    if (n !== pedido) return; // outra aba foi aberta enquanto esta carregava
    if (Date.now() - Date.parse(base.carga.gravada_em) > 36 * 36e5) avisos.unshift('Os dados estão há mais de um dia sem atualizar.' + (base.edita ? ' No GitHub, abra Actions > Atualizar painel e veja o último resultado.' : ''));
    const anos = []; for (let a = +hoje.slice(0, 4) + (SO_EDITA.includes(aba) ? 1 : 0); a >= Math.min(base.carga.primeiro_ano, ano); a--) anos.push(a);
    const semMes = aba === 'ano' || POR_ANO.includes(aba), em = base.carga.origem_em, datas = COM_PERIODO.includes(aba);
    const dias = datas ? Object.keys(R.calendario(mes, hoje, {}).dias) : [], op = sel => dias.map(d => `<option value="${d.slice(8)}"${d === sel ? ' selected' : ''}>${T.diaSemana(d)}</option>`).join('');
    raiz.innerHTML = `<header><img src="logo.png" alt="Alpha Odonto"><div><h1>Controladoria Comercial</h1><p>${semMes ? ano : `${T.MESES[mesN - 1]} de ${ano}${datas && p ? `, de ${T.dm(e.periodo.de)} a ${T.dm(e.periodo.ate)}` : ''}`} · dados do ERP de ${em ? `${T.dm(em)}/${em.slice(0, 4)} ${em.slice(11, 16)}` : 'data desconhecida'}</p></div>
<form class="filtro"><label>Ano<select id="ano">${anos.map(a => `<option${a === ano ? ' selected' : ''}>${a}</option>`).join('')}</select></label>
${semMes ? '' : `<label>Mês<select id="mes">${T.MESES.map((m, i) => `<option value="${i + 1}"${i + 1 === mesN ? ' selected' : ''}>${m}</option>`).join('')}</select></label>`}
${datas ? `<label>De<select id="de">${op(e.periodo?.de ?? dias[0])}</select></label><label>Até<select id="ate">${op(e.periodo?.ate ?? dias.at(-1))}</select></label>${p ? '<button id="inteiro" type="button">Mês inteiro</button>' : ''}` : ''}</form>
<button id="tema" type="button"></button><button id="sair" type="button">Sair</button><figure><img src="caliber.png" alt="Cáliber"><figcaption>Desenvolvido por Cáliber</figcaption></figure></header>
<nav aria-label="Visões">${Object.entries(ABAS).filter(([k]) => base.edita || !SO_EDITA.includes(k)).map(([k, t]) => `<a href="${endereco(k, ano, mesN, p)}"${k === aba ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
<main>${avisos.map(a => `<p class="alerta"><b>Atenção:</b> ${h(a)}</p>`).join('')}${tela ? tela.html : '<section class="card"><h2>Nenhuma venda no período</h2><p>Escolha outro mês ou ano.</p></section>'}</main>`;
    ligar(e);
    if (aba === 'comissao') ligarComissao(tela.dados);
    if (recado && $('#aviso')) avisar(recado, true);
    recado = '';
    desenhar(tela?.graf ?? {});
  } catch (erro) {
    if (n === pedido) falhar(erro);
  }
}

const avisar = (t, ok) => { const p = $('#aviso'); p.hidden = false; p.className = ok ? 'ok' : 'alerta'; p.textContent = t; p.scrollIntoView({block: 'nearest'}); };

function ligar({aba, ano, mesN}) {
  const tema = $('#tema'), doc = document.documentElement, rot = () => { tema.textContent = doc.dataset.theme === 'dark' ? 'Modo claro' : 'Modo escuro'; };
  rot();
  tema.onclick = () => { doc.dataset.theme = doc.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.tema = doc.dataset.theme; } catch {} rot(); };
  $('#sair').onclick = () => sb.auth.signOut({scope: 'local'});
  const ir = () => { location.hash = endereco(aba, $('#ano').value, $('#mes')?.value ?? mesN); };
  $('#ano').onchange = ir; if ($('#mes')) $('#mes').onchange = ir;
  // Trocar o mês volta ao mês inteiro. Se uma data passar da outra, a outra acompanha.
  const de = $('#de'), ate = $('#ate'), datas = () => { location.hash = endereco(aba, ano, mesN, `${de.value}-${ate.value}`); };
  if (de) { de.onchange = () => { if (ate.value < de.value) ate.value = de.value; datas(); };
    ate.onchange = () => { if (ate.value < de.value) de.value = ate.value; datas(); }; }
  if ($('#inteiro')) $('#inteiro').onclick = ir;
  $('.filtro').onsubmit = ev => ev.preventDefault();
  if (aba === 'folgas') ligarFolgas(ano);
  if (aba !== 'metas') return;
  const f = $('#metas'), aviso = avisar;
  if ($('#todos')) $('#todos').onclick = ev => { raiz.querySelectorAll('.inativo').forEach(l => { l.hidden = false; }); ev.target.remove(); };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const metas = []; let ruins = 0;
    for (const c of f.querySelectorAll('input')) { const valor = R.valorDigitado(c.value); c.toggleAttribute('aria-invalid', Number.isNaN(valor));
      if (Number.isNaN(valor)) ruins++; else if (valor) metas.push({mes: `${ano}-${c.dataset.mes.padStart(2, '0')}`, ven: c.dataset.ven, valor}); }
    if (ruins) { aviso('Nada foi salvo: corrija os valores destacados. Use só números, como 166000 ou 166.000,00.'); return; }
    const b = f.querySelector('button.forte'); b.disabled = true;
    const {error} = await sb.rpc('painel_salvar_metas', {ano, metas});
    b.disabled = false;
    if (error) { aviso('Não foi possível salvar as metas. Confira a internet e tente de novo; o que você digitou continua na tela.'); return; }
    for (const m in base.metas) if (m.startsWith(ano + '-')) delete base.metas[m];
    for (const m of metas) (base.metas[m.mes] ??= {})[m.ven] = m.valor;
    aviso(`Metas de ${ano} salvas.`, true);
  };
}

/** Grava na hora, lê de novo e redesenha a aba. */
async function gravar(alvo, acao, ok, {reler, erros = {}} = {}) {
  alvo.disabled = true;
  const {error} = await acao;
  if (error) { alvo.disabled = false; if (alvo.type === 'checkbox') alvo.checked = !alvo.checked;
    avisar(erros[error.code] ?? (error.code === '23505' ? 'Isso já está cadastrado.' : error.code === 'CASAS' ? 'O banco arredondou os percentuais para duas casas. Rode no Supabase o SQL das três casas e salve de novo.' : error.code === 'PGRST204' || error.code === '23514' ? 'Falta atualizar o banco do painel: rode o SQL mais recente do comissionamento no Supabase.' : 'Não foi possível salvar. Confira a internet e tente de novo.')); return; }
  try { await reler?.(); } catch (e) { falhar(e); return; }
  recado = ok; mostrar();
}

function ligarComissao({mes, semanas, comEscolha, desatualizado, corrigidas, metas, v, equipe, anterior}) {
  const tab = t => sb.from('painel_' + t), ERRO = 'Nada foi salvo: corrija os valores destacados. Use só números, como 0,125 ou 166.000,00. Percentuais vão até três casas. O alvo só pode ser zero nas metas em que menos é melhor, e a meta semanal precisa de ao menos uma semana marcada.';
  const semanal = id => metas.find(m => m.id === id).origem === 'semanas';
  let zero = ''; // meta em que o alvo zero foi recusado
  const erro = () => !zero ? ERRO : desatualizado ? 'Nada foi salvo: para aceitar alvo 0, o banco do painel precisa da última atualização. Rode no Supabase o SQL indicado no aviso acima e recarregue esta página.'
    : `Nada foi salvo: “${zero}” está cadastrada como quanto mais, melhor, e por isso não aceita alvo 0. Em Cadastro de metas, no fim da página, troque o resultado dela para “Do sistema: orçamentos pendentes” ou “Digitado por mim (menos é melhor)”.`;
  // Lê os campos de uma linha. Devolve nulo e destaca o que estiver errado.
  const campos = q => { const r = {}; let ruim = false; const caixas = [...q.querySelectorAll('[data-semana]')], marcadas = caixas.filter(c => c.checked && !c.closest('[hidden]'));
    if (caixas.length && !caixas[0].closest('[hidden]')) { r.semanas = marcadas.length === caixas.length ? null : marcadas.map(c => +c.dataset.semana);
      ruim = !marcadas.length; caixas.forEach(c => c.toggleAttribute('aria-invalid', ruim)); }
    for (const c of q.querySelectorAll('input:not([data-semana])')) { if (c.type === 'checkbox') { r[c.name] = c.checked; continue; } const pct = c.name !== 'alvo' && c.name !== 'resultado', n = (pct ? R.percentualDigitado : R.numeroDigitado)(c.value);
      const mau = Number.isNaN(n) || (pct && (n === null || n > 100)) || (c.name === 'alvo' && n === 0 && !R.menosMelhor(metas.find(m => m.id === +(q.dataset.meta ?? q.elements.meta.value))));
      if (c.name === 'alvo' && n === 0 && mau) zero = metas.find(m => m.id === +(q.dataset.meta ?? q.elements.meta.value))?.nome ?? '';
      c.toggleAttribute('aria-invalid', mau); ruim ||= mau; r[c.name] = n; }
    return ruim ? null : r; };
  /** Tudo o que está na tela vai junto em qualquer gravação, para não perder o que foi digitado. novos: linhas a incluir; menos: linha que sai. */
  const daTela = (novos = [], menos) => { zero = '';
    const lidas = (s, f) => [...raiz.querySelectorAll(s)].filter(q => q !== menos).map(q => { const r = campos(q); return r && {mes, ...f(q), ...r}; });
    const regras = lidas('[data-regra]', q => ({ven: q.dataset.regra})), itens = lidas('#comissoes [data-meta]', q => ({ven: q.dataset.ven, meta: +q.dataset.meta, alvo: null, resultado: null, semanas: null}));
    if ([...regras, ...itens].includes(null)) { avisar(erro()); return null; }
    const fora = novos.length === 1 && regras.find(r => r.ven === novos[0].ven && !r.concorre);
    if (fora) { avisar(`${nome(fora.ven)} não concorre ao adicional. Marque “Concorre ao adicional” antes de escolher metas.`); return null; }
    itens.push(...novos.filter(i => !regras.some(r => r.ven === i.ven && !r.concorre)));
    return {regras, itens}; };
  /** Grava e confere o que ficou: um banco sem a última atualização arredonda os percentuais para duas casas. */
  const guardar = async (t, l, pcts) => { if (!l.length) return {error: null};
    const r = await tab(t).upsert(l).select(['mes', 'ven', ...(t === 'comissoes' ? ['meta'] : []), ...pcts].join());
    return !r.error && r.data.some(g => { const e = l.find(x => x.ven === g.ven && x.meta === g.meta); return e && pcts.some(k => +g[k] !== +e[k]); }) ? {error: {code: 'CASAS'}} : r; };
  // Sem a coluna das semanas no banco, o resto continua salvando; só a escolha de semanas depende dela.
  const subir = async ({regras, itens}) => { if (!comEscolha && itens.every(i => !i.semanas)) itens = itens.map(({semanas, ...i}) => i);
    for (const m of corrigidas) await tab('comissao_metas').update({origem: 'pendentes'}).eq('id', m.id); // sem a atualização, o banco recusa, e o resto continua salvando
    const r = await guardar('comissao_regras', regras, ['basica', 'limite']);
    return r.error || !itens.length ? r : guardar('comissoes', itens, ['peso']); };
  const depois = async (primeiro, d) => { const r = await primeiro; return r.error ? r : subir(d); };
  $('#comissoes').onsubmit = ev => { ev.preventDefault(); const d = daTela(); if (d) gravar(ev.submitter, subir(d), 'Alterações salvas.'); };
  $('#lancar').onsubmit = ev => { ev.preventDefault();
    zero = ''; const c = ev.target.elements, r = campos(ev.target); if (!r) return avisar(erro());
    const meta = +c.meta.value, vens = (c.ven.value === '*' ? equipe : [c.ven.value]).filter(q => !v.get(q)?.itens.some(i => i.meta === meta));
    if (!vens.length) return avisar(c.ven.value === '*' ? 'Todos já têm essa meta neste mês. Altere na tabela.' : `${nome(c.ven.value)} já tem essa meta neste mês. Altere na tabela.`);
    const d = daTela(vens.map(ven => ({mes, ven, meta, resultado: null, semanas: null, ...r, ...(semanal(meta) && {alvo: null})})));
    if (d) gravar(ev.submitter, subir(d), `Meta ${metas.find(m => m.id === meta).nome} adicionada para ${d.itens.filter(i => i.meta === meta && vens.includes(i.ven)).map(i => nome(i.ven)).join(', ')}.`); };
  // Quem passa a concorrer e ainda não tem metas no mês recebe as dos outros que concorrem. Devolve falso se nada foi gravado.
  const lancarDosOutros = async (q, ven) => { const d = daTela(); if (!d) return false;
    const novas = R.metasDosOutros(d.itens.filter(i => d.regras.find(r => r.ven === i.ven)?.concorre), ven); if (!novas.length) return null;
    const faltam = novas.filter(i => i.alvo === null && !['semanas', 'faturamento'].includes(metas.find(m => m.id === i.meta).origem)).map(i => metas.find(m => m.id === i.meta).nome);
    d.itens.push(...novas);
    await gravar(q, subir(d), `Metas dos outros vendedores lançadas para ${nome(ven)}, com os mesmos pesos.${faltam.length ? ` Falta digitar o alvo de: ${faltam.join(', ')}.` : ''}`);
    return q.disabled; }; // continua desativado quando gravou
  raiz.querySelectorAll('[data-lancar]').forEach(b => { b.onclick = () => lancarDosOutros(b, b.dataset.lancar); });
  raiz.querySelectorAll('[data-regra] [name=concorre]').forEach(q => { const ven = q.closest('tr').dataset.regra;
    q.onchange = async () => { if (q.checked && !v.get(ven).itens.length && await lancarDosOutros(q, ven) === false) q.checked = false; }; });
  raiz.querySelectorAll('[data-tirar]').forEach(b => { const q = b.closest('tr');
    b.onclick = () => { const d = daTela([], q); if (d) gravar(b, depois(tab('comissoes').delete().eq('mes', mes).eq('ven', q.dataset.ven).eq('meta', q.dataset.meta), d), 'Meta removida do vendedor neste mês.'); }; });
  if ($('#copiar')) $('#copiar').onclick = async ev => { const b = ev.target, ant = t => tab(t).select('*').eq('mes', mesAnterior(mes)); b.disabled = true;
    const [i, r] = await Promise.all([ant('comissoes'), ant('comissao_regras')]), novas = l => l.map(x => ({...x, mes}));
    if (i.error || r.error || !i.data.length) { b.disabled = false; return avisar(i.error || r.error ? 'Não foi possível copiar. Confira a internet e tente de novo.' : `Não há metas de comissão em ${anterior}.`); }
    gravar(b, subir({regras: novas(r.data), itens: novas(i.data).map(x => ({...x, resultado: null, semanas: x.semanas?.filter(k => k <= semanas.length) ?? null})).map(x => x.semanas?.length === 0 ? {...x, semanas: null} : x)}), `Metas, pesos e percentuais de ${anterior} copiados. Os resultados digitados não vêm junto.${i.data.some(x => x.semanas) ? ' Confira as semanas marcadas.' : ''}`); };
  const escolha = $('#lancar').elements.meta, trocar = () => { const s = !!escolha.value && semanal(+escolha.value); $('#semanas').hidden = !s; $('#alvo').hidden = s; };
  escolha.onchange = trocar; trocar();
  // Na lista de resultados, 'menor' é o digitado em que menos é melhor. A coluna só vai junto quando faz diferença ou já existe.
  const doTipo = t => ({origem: t === 'menor' ? 'manual' : t, ...((t === 'menor' || (metas.length && !desatualizado)) && {menor: t === 'menor'})});
  const SEM_TIPO = {23514: 'O banco ainda não aceita esse tipo de meta. Rode o SQL mais recente do comissionamento no Supabase.'};
  raiz.querySelectorAll('[data-origem]').forEach(q => { const m = metas.find(x => x.id === +q.dataset.origem);
    const era = q.value; q.onchange = async () => { const d = daTela(); if (d) await gravar(q, depois(tab('comissao_metas').update(doTipo(q.value)).eq('id', m.id), d), `Resultado da meta ${m.nome} alterado para “${q.selectedOptions[0].textContent}”. Vale para todos os meses.`, {erros: SEM_TIPO});
      if (!q.disabled) q.value = era; }; }); // não gravou: volta ao que era
  $('#cadastro').onsubmit = ev => { ev.preventDefault();
    const c = ev.target.elements, n = c.nome.value.trim(); if (!n) return avisar('Digite o nome da meta.');
    const d = daTela(); if (d) gravar(ev.submitter, depois(tab('comissao_metas').insert({nome: n, ...doTipo(c.origem.value)}), d), `Meta ${n} cadastrada.`, {erros: {23505: `Já existe uma meta chamada ${n}.`, ...SEM_TIPO}}); };
  raiz.querySelectorAll('[data-apagar]').forEach(b => { const m = metas.find(x => x.id === +b.dataset.apagar);
    b.onclick = () => { const d = daTela(); if (d) gravar(b, depois(tab('comissao_metas').delete().eq('id', m.id), d), `Meta ${m.nome} removida.`, {erros: {23503: `${m.nome} está em uso em algum mês. Remova-a dos vendedores antes.`}}); }; });
}

function ligarFolgas(ano) {
  const feriados = feriadosDoAno(ano), ferias = feriasDoAno(ano), dia = d => `${T.dm(d)}/${d.slice(0, 4)}`, tab = t => sb.from('painel_' + t);
  const salvar = (alvo, acao, ok) => gravar(alvo, acao, ok, {reler: async () => { base.folgas = await lerFolgas(); }});
  $('#ferias').onsubmit = ev => { ev.preventDefault();
    const c = ev.target.elements, x = {ven: c.ven.value, de: c.de.value, ate: c.ate.value};
    if (x.ate < x.de) return avisar('A data final das férias é anterior à inicial.');
    if ((Date.parse(x.ate) - Date.parse(x.de)) / 864e5 > 366) return avisar('O período passa de um ano. Confira as datas.');
    const j = base.folgas.ferias.find(f => f.ven === x.ven && f.de <= x.ate && f.ate >= x.de);
    if (j) return avisar(`${nome(x.ven)} já tem férias de ${dia(j.de)} a ${dia(j.ate)}. Remova esse período antes de cadastrar outro que coincida.`);
    salvar(ev.submitter, tab('ferias').insert(x), `Férias de ${nome(x.ven)} salvas: ${dia(x.de)} a ${dia(x.ate)}.`); };
  raiz.querySelectorAll('.feriado').forEach(q => { q.onsubmit = ev => { ev.preventDefault();
    const c = ev.target.elements, d = c.data.value, n = c.nome.value.trim(), chave = c.repete.value ? d.slice(5) : d;
    if (!n) return avisar('Digite o nome do feriado.');
    const j = feriadosDoAno(+d.slice(0, 4)).find(f => f.data === d);
    if (j) return avisar(`${dia(d)} já está na lista: ${j.nome}.`);
    salvar(ev.submitter, tab('feriados').insert({dia: chave, nome: n, fecha: true, municipal: !!q.dataset.municipal}), `${n} salvo em ${c.repete.value ? T.dm(d) + ', todo ano' : dia(d)}.`); }; });
  raiz.querySelectorAll('[data-ferias]').forEach(b => { const f = ferias[b.dataset.ferias];
    b.onclick = () => salvar(b, tab('ferias').delete().eq('ven', f.ven).eq('de', f.de), `Férias de ${f.nome} removidas.`); });
  raiz.querySelectorAll('[data-feriado]').forEach(b => { const f = feriados[b.dataset.feriado];
    b.onclick = () => salvar(b, tab('feriados').delete().eq('dia', f.chave), `${f.nome} removido.`); });
  raiz.querySelectorAll('[data-dia]').forEach(b => { const f = feriados[b.dataset.dia];
    b.onchange = () => salvar(b, b.checked ? tab('feriados').delete().eq('dia', f.data) : tab('feriados').upsert({dia: f.data, nome: f.nome, fecha: false}),
      `${dia(f.data)}, ${f.nome}: ${b.checked ? 'fechado' : 'dia de trabalho'}.`); });
}

function falhar(erro) {
  console.error(erro?.code ?? erro?.name ?? 'erro');
  const t = erro instanceof Aviso ? erro.message : semTabela(erro) ? 'As tabelas do painel não existem no Supabase. Rode criar_tabelas.sql.' : 'Não foi possível carregar os dados. Confira a internet e tente de novo.';
  raiz.innerHTML = `<main class="caixa"><img src="logo.png" alt="Alpha Odonto"><h1>Controladoria Comercial</h1><p role="alert">${h(t)}</p><div class="acoes"><button class="forte" id="denovo">Tentar de novo</button><button id="sair">Sair</button></div></main>`;
  $('#denovo').onclick = () => { base = null; mostrar(); };
  $('#sair').onclick = () => sb.auth.signOut({scope: 'local'});
}

function login() {
  pedido++; base = null; cache = new Map();
  raiz.innerHTML = `<main class="caixa"><img src="logo.png" alt="Alpha Odonto"><h1>Controladoria Comercial</h1><form><label for="email">E-mail</label><input id="email" type="email" autocomplete="username" required autofocus>
<label for="senha">Senha</label><input id="senha" type="password" autocomplete="current-password" required><p role="alert" hidden></p><button class="forte">Entrar</button></form></main>`;
  $('form').onsubmit = async ev => {
    ev.preventDefault();
    const b = $('button'), p = $('p'); b.disabled = true; p.hidden = true;
    const {error} = await sb.auth.signInWithPassword({email: $('#email').value.trim(), password: $('#senha').value});
    if (error) { b.disabled = false; p.hidden = false; p.textContent = error.code === 'invalid_credentials' ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar agora. Tente de novo em instantes.'; }
  };
}

if (!C.SUPABASE_URL || !C.SUPABASE_CHAVE) {
  raiz.innerHTML = '<main class="caixa"><h1>Controladoria Comercial</h1><p>Falta preencher SUPABASE_URL e SUPABASE_CHAVE em docs/config.js.</p></main>';
} else {
  sb = supabase.createClient(C.SUPABASE_URL, C.SUPABASE_CHAVE);
  let dentro = null;
  sb.auth.onAuthStateChange((_, sessao) => { // também dispara ao renovar o login: só redesenha se mudou o usuário
    const quem = sessao?.user.id ?? '';
    if (quem === dentro) return;
    dentro = quem;
    setTimeout(quem ? mostrar : login); // fora do retorno do Supabase, que trava novas chamadas
  });
  addEventListener('hashchange', () => { if (dentro) mostrar(); });
}
