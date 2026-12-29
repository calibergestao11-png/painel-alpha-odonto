import * as C from './config.js';
import * as R from './regras.js';
import * as T from './telas.js';
import { desenhar } from './graficos.js';

const raiz = document.getElementById('raiz'), {h} = T, $ = s => raiz.querySelector(s);
const ABAS = {mes: 'Visão mês', semana: 'Visão semana', ano: 'Visão anual', dia: 'Visão diária', metas: 'Metas'};
const cuiaba = (d, o) => d.toLocaleString('sv-SE', {timeZone: 'America/Cuiaba', ...o});
const hojeAgora = () => cuiaba(new Date()).slice(0, 10);
class Aviso extends Error {}

let sb, base = null, cache = new Map(), pedido = 0;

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
  const [vendedores, carga, metas] = await Promise.all([ler('vendedores', ['cod']), ler('carga', ['unica']), ler('metas', ['mes', 'ven'])]);
  if (!carga.length) {
    const {data} = await sb.auth.getUser();
    throw new Aviso(`O login funcionou, mas não há dados para mostrar. Ou ${data.user?.email ?? 'este usuário'} ainda não foi liberado (liberar_acesso.sql), ou a primeira atualização ainda não rodou no GitHub.`);
  }
  const b = {nomes: new Map(vendedores.map(x => [x.cod, titulo(x.nome)])), carga: carga[0], metas: {}};
  for (const m of metas) (b.metas[m.mes] ??= {})[m.ven] = +m.valor;
  return b;
}
const titulo = s => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, c) => a + c.toUpperCase());
function doAno(ano) {
  if (!cache.has(ano)) {
    const p = Promise.all([
      ler('vendas', ['dia', 'ven'], q => q.gte('dia', `${ano}-01-01`).lte('dia', `${ano}-12-31`)),
      ler('orcamentos', ['mes', 'ven'], q => q.gte('mes', `${ano}-01`).lte('mes', `${ano}-12`)),
      ler('abertos', ['id'], q => q.gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`))]);
    p.catch(() => cache.delete(ano));
    cache.set(ano, p);
  }
  return cache.get(ano);
}

// ---------------------------------------------------------------- estado, no endereço (#aba/ano/mês)
function estado() {
  const [a, y, m] = location.hash.slice(1).split('/'), hoje = hojeAgora(), aba = Object.hasOwn(ABAS, a) ? a : 'mes';
  const ano = Math.min(+hoje.slice(0, 4) + (aba === 'metas' ? 1 : 0), Math.max(2000, +y || +hoje.slice(0, 4)));
  let mes = `${ano}-${String(Math.min(12, Math.max(1, +m || +hoje.slice(5, 7)))).padStart(2, '0')}`;
  if (mes > hoje.slice(0, 7)) mes = hoje.slice(0, 7);
  return {aba, ano, mes, mesN: +mes.slice(5), hoje};
}
const endereco = (aba, ano, mes) => `#${aba}/${ano}/${mes}`;

// ---------------------------------------------------------------- telas
const nome = c => base.nomes.get(c) || (c === '' ? 'Sem vendedor' : `Vendedor ${c}`);
const separado = c => R.mesmoNome(nome(c), C.VENDEDOR_SEPARADO);
const totais = v => { const s = C.VENDEDOR_SEPARADO;
  return s ? [[`Total com ${s}`, [...v.values()]], [`Total sem ${s}`, [...v].filter(([c]) => !separado(c)).map(x => x[1])]] : [['Total', [...v.values()]]]; };
const ordenar = l => new Map(l.sort((a, b) => b[1].ordem - a[1].ordem));

async function montar(e, avisos) {
  const {aba, ano, mes, hoje} = e;
  if (aba === 'metas') {
    // Aparecem primeiro os vendedores com venda nos últimos 12 meses ou com meta no ano.
    const y = +hoje.slice(0, 4), desde = R.somaDias(hoje, -365), vendas = [...(await doAno(y - 1))[0], ...(await doAno(y))[0]];
    const ativos = new Set(vendas.filter(x => x.dia >= desde && x.qtd > 0 && x.ven !== '').map(x => x.ven));
    for (const m in base.metas) if (m.startsWith(ano + '-')) Object.keys(base.metas[m]).forEach(c => ativos.add(c));
    const lista = [...new Set([...ativos, ...base.nomes.keys()])].map(c => [c, nome(c)]).sort((a, b) => ativos.has(b[0]) - ativos.has(a[0]) || a[1].localeCompare(b[1], 'pt-BR'));
    return T.telaMetas({ano, metas: base.metas, ativos, lista});
  }
  const [vendas, orcs, todosAbertos] = await doAno(ano);
  if (C.VENDEDOR_SEPARADO && ![...base.nomes.keys()].some(separado)) avisos.push(`Nenhum vendedor do cadastro começa com “${C.VENDEDOR_SEPARADO}”, então os totais com e sem ficam iguais. Corrija VENDEDOR_SEPARADO em config.js.`);
  const v = new Map(), pegar = (c, novo) => { if (!v.has(c)) v.set(c, novo()); return v.get(c); };
  if (aba === 'ano') {
    for (const r of vendas) { const x = pegar(r.ven, () => ({valor: Array(12).fill(0), qtd: Array(12).fill(0), ordem: 0})), i = +r.dia.slice(5, 7) - 1;
      x.valor[i] += +r.valor; x.qtd[i] += r.qtd; x.ordem += +r.valor; }
    const l = [...v].filter(([, x]) => R.soma(x.qtd) > 0);
    return l.length ? T.telaAno({v: ordenar(l), ano, hoje, nome, totais}) : null;
  }
  const cal = R.calendario(mes, hoje, C.SEM_EXPEDIENTE), linha = c => pegar(c, R.vazio);
  for (const r of vendas) if (r.dia.startsWith(mes)) { const x = linha(r.ven), valor = +r.valor;
    x.dias[r.dia] = {valor, qtd: r.qtd}; x.valor += valor; x.qtd += r.qtd; if (r.dia < hoje) x.ateOntem += valor; }
  const metas = base.metas[mes];
  if (metas) for (const c in metas) linha(c).meta = metas[c];
  else avisos.push(`Não há metas cadastradas para ${T.MESES[e.mesN - 1]} de ${ano}. Digite-as na aba Metas.`);
  for (const o of orcs) if (o.mes === mes) Object.assign(linha(o.ven), {emit: o.emitidos, pend: o.pendentes, pendValor: +o.valor_pendente});
  const abertos = todosAbertos.filter(a => a.data.startsWith(mes)).sort((a, b) => b.valor - a.valor);
  const l = [...v].filter(([, x]) => x.qtd > 0), fora = [...v].filter(([, x]) => !x.qtd && (x.meta || x.pend || x.valor));
  l.forEach(([, x]) => { x.ordem = x.valor; });
  if (!l.length) return null;
  return {mes: T.telaMes, semana: T.telaSemana, dia: T.telaDia}[aba]({v: ordenar(l), fora, abertos, cal, mes, hoje, nome, totais});
}

async function mostrar() {
  const n = ++pedido, e = estado(), {aba, ano, mesN, hoje} = e, avisos = [];
  $('main')?.classList.add('carregando');
  try {
    base ??= await carregarBase();
    const tela = await montar(e, avisos);
    if (n !== pedido) return; // outra aba foi aberta enquanto esta carregava
    if (Date.now() - Date.parse(base.carga.gravada_em) > 36 * 36e5) avisos.unshift('Os dados estão há mais de um dia sem atualizar. No GitHub, abra Actions > Atualizar painel e veja o último resultado.');
    const anos = []; for (let a = +hoje.slice(0, 4) + (aba === 'metas' ? 1 : 0); a >= Math.min(base.carga.primeiro_ano, ano); a--) anos.push(a);
    const semMes = aba === 'ano' || aba === 'metas', em = base.carga.origem_em;
    raiz.innerHTML = `<header><img src="logo.png" alt="Alpha Odonto"><div><h1>Painel de resultados</h1><p>${semMes ? ano : `${T.MESES[mesN - 1]} de ${ano}`} · dados do ERP de ${em ? `${T.dm(em)}/${em.slice(0, 4)} ${em.slice(11, 16)}` : 'data desconhecida'}</p></div>
<form class="filtro"><label>Ano<select id="ano">${anos.map(a => `<option${a === ano ? ' selected' : ''}>${a}</option>`).join('')}</select></label>
${semMes ? '' : `<label>Mês<select id="mes">${T.MESES.map((m, i) => `<option value="${i + 1}"${i + 1 === mesN ? ' selected' : ''}>${m}</option>`).join('')}</select></label>`}</form>
<button id="tema" type="button"></button><button id="sair" type="button">Sair</button></header>
<nav aria-label="Visões">${Object.entries(ABAS).map(([k, t]) => `<a href="${endereco(k, ano, mesN)}"${k === aba ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
<main>${avisos.map(a => `<p class="alerta"><b>Atenção:</b> ${h(a)}</p>`).join('')}${tela ? tela.html : '<section class="card"><h2>Nenhuma venda no período</h2><p>Escolha outro mês ou ano.</p></section>'}</main>`;
    ligar(e);
    desenhar(tela?.graf ?? {});
  } catch (erro) {
    if (n === pedido) falhar(erro);
  }
}

function ligar({aba, ano, mesN}) {
  const tema = $('#tema'), doc = document.documentElement, rot = () => { tema.textContent = doc.dataset.theme === 'dark' ? 'Modo claro' : 'Modo escuro'; };
  rot();
  tema.onclick = () => { doc.dataset.theme = doc.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.tema = doc.dataset.theme; } catch {} rot(); };
  $('#sair').onclick = () => sb.auth.signOut({scope: 'local'});
  const ir = () => { location.hash = endereco(aba, $('#ano').value, $('#mes')?.value ?? mesN); };
  $('#ano').onchange = ir; if ($('#mes')) $('#mes').onchange = ir;
  $('.filtro').onsubmit = ev => ev.preventDefault();
  if (aba !== 'metas') return;
  const f = $('#metas'), aviso = (t, ok) => { const p = $('#aviso'); p.hidden = false; p.className = ok ? 'ok' : 'alerta'; p.textContent = t; p.scrollIntoView({block: 'nearest'}); };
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

function falhar(erro) {
  console.error(erro?.code ?? erro?.name ?? 'erro');
  const t = erro instanceof Aviso ? erro.message : erro?.code === 'PGRST205' || erro?.code === '42P01' ? 'As tabelas do painel não existem no Supabase. Rode criar_tabelas.sql.' : 'Não foi possível carregar os dados. Confira a internet e tente de novo.';
  raiz.innerHTML = `<main class="caixa"><img src="logo.png" alt="Alpha Odonto"><h1>Painel de resultados</h1><p role="alert">${h(t)}</p><div class="acoes"><button class="forte" id="denovo">Tentar de novo</button><button id="sair">Sair</button></div></main>`;
  $('#denovo').onclick = () => { base = null; mostrar(); };
  $('#sair').onclick = () => sb.auth.signOut({scope: 'local'});
}

function login() {
  pedido++; base = null; cache = new Map();
  raiz.innerHTML = `<main class="caixa"><img src="logo.png" alt="Alpha Odonto"><h1>Painel de resultados</h1><form><label for="email">E-mail</label><input id="email" type="email" autocomplete="username" required autofocus>
<label for="senha">Senha</label><input id="senha" type="password" autocomplete="current-password" required><p role="alert" hidden></p><button class="forte">Entrar</button></form></main>`;
  $('form').onsubmit = async ev => {
    ev.preventDefault();
    const b = $('button'), p = $('p'); b.disabled = true; p.hidden = true;
    const {error} = await sb.auth.signInWithPassword({email: $('#email').value.trim(), password: $('#senha').value});
    if (error) { b.disabled = false; p.hidden = false; p.textContent = error.code === 'invalid_credentials' ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar agora. Tente de novo em instantes.'; }
  };
}

if (!C.SUPABASE_URL || !C.SUPABASE_CHAVE) {
  raiz.innerHTML = '<main class="caixa"><h1>Painel de resultados</h1><p>Falta preencher SUPABASE_URL e SUPABASE_CHAVE em docs/config.js.</p></main>';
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
