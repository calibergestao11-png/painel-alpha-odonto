// Contas do painel, sem acesso a dados nem à página. Datas são textos AAAA-MM-DD.
const p2 = n => String(n).padStart(2, '0');
export const somaDias = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const semana = d => new Date(d + 'T00:00:00Z').getUTCDay() || 7; // 1 = segunda, 7 = domingo
export const soma = l => l.reduce((a, b) => a + b, 0);
const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
/** O nome do cadastro começa com o nome procurado (palavras inteiras)? */
export const mesmoNome = (cadastro, procurado) => !!procurado && (normal(cadastro) + ' ').startsWith(normal(procurado) + ' ');

export function feriados(ano, extras) {
  const f = {[`${ano}-01-01`]: 'Ano-Novo', [`${ano}-04-21`]: 'Tiradentes', [`${ano}-05-01`]: 'Dia do Trabalho',
    [`${ano}-09-07`]: 'Independência', [`${ano}-10-12`]: 'N. Sra. Aparecida', [`${ano}-11-02`]: 'Finados',
    [`${ano}-11-15`]: 'Proclamação da República', [`${ano}-11-20`]: 'Consciência Negra', [`${ano}-12-25`]: 'Natal'};
  // Páscoa (Meeus) para achar a Sexta-feira Santa.
  const i = Math.trunc, a = ano % 19, b = i(ano / 100), c = ano % 100;
  const h = (19 * a + b - i(b / 4) - i((b - i((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * i(c / 4) - h - c % 4) % 7;
  const n = h + l - 7 * i((a + 11 * h + 22 * l) / 451) + 114;
  f[somaDias(`${ano}-${p2(i(n / 31))}-${p2(n % 31 + 1)}`, -2)] = 'Sexta-feira Santa';
  // Os de um ano só ('ano-mês-dia') valem sobre os de todo ano. Nome nulo: a empresa trabalha nesse dia.
  for (const [d, nome] of Object.entries(extras).sort((x, y) => x[0].length - y[0].length)) {
    const dia = d.length === 5 ? `${ano}-${d}` : d;
    if (!dia.startsWith(ano + '-')) continue;
    if (nome === null) delete f[dia]; else f[dia] = nome;
  }
  return f;
}
/** Dias úteis entre duas datas, inclusive. */
export function diasUteis(de, ate, extras) {
  let n = 0, ano = 0, f;
  for (let d = de; d <= ate; d = somaDias(d, 1)) {
    if (+d.slice(0, 4) !== ano) f = feriados(ano = +d.slice(0, 4), extras);
    if (semana(d) < 6 && !f[d]) n++;
  }
  return n;
}

/** Calendário do mês (AAAA-MM), ou só de um período {de, ate} dentro dele. Hoje conta como dia restante. */
export function calendario(mes, hoje, extras, {de = mes + '-01', ate = mes + '-31'} = {}) {
  const fer = feriados(+mes.slice(0, 4), extras);
  const c = {dias: {}, uteis: 0, passados: 0, feriados: [], semanas: [], inicio: de, fim: ''};
  let sem = null;
  for (let d = de; d.startsWith(mes) && d <= ate; d = somaDias(d, 1)) {
    const s = semana(d), util = s < 6 && !fer[d];
    if (s < 6 && fer[d]) c.feriados.push([d, fer[d]]);
    c.dias[d] = util; c.fim = d;
    if (util) { c.uteis++; if (d < hoje) c.passados++; }
    // Semana de segunda a domingo; sem dia útil, junta com a seguinte.
    sem ??= {de: d, uteis: 0};
    sem.ate = d; sem.uteis += util ? 1 : 0;
    if (s === 7 && sem.uteis) { c.semanas.push(sem); sem = null; }
  }
  if (sem) { if (sem.uteis || !c.semanas.length) c.semanas.push(sem); else c.semanas.at(-1).ate = sem.ate; }
  for (const s of c.semanas) {
    s.futura = s.de > hoje; s.atual = s.de <= hoje && hoje < s.ate;
  }
  return c;
}
export const uteisAte = (cal, dia) => Object.entries(cal.dias).filter(([d, u]) => u && d <= dia).length;

/** Calendário de um vendedor: os dias de férias ([{de, ate}]) deixam de ser úteis para ele. */
export function comFerias(cal, ferias, hoje) {
  const dias = {...cal.dias};
  for (const d in dias) if (ferias.some(f => f.de <= d && d <= f.ate)) dias[d] = false;
  const uteis = Object.keys(dias).filter(d => dias[d]);
  return {dias, uteis: uteis.length, passados: uteis.filter(d => d < hoje).length};
}

/** Período escolhido, como "05-15", em {de, ate}. Nulo quando é o mês inteiro ou não faz sentido. */
export function lerPeriodo(mes, texto) {
  const [, a, b] = /^(\d\d)-(\d\d)$/.exec(texto ?? '') ?? [], fim = somaDias(somaDias(mes + '-28', 4).slice(0, 7) + '-01', -1);
  if (!a || a < '01' || a > b || b > fim.slice(8) || (a === '01' && b === fim.slice(8))) return null;
  return {de: `${mes}-${a}`, ate: `${mes}-${b}`};
}

/** Meta das linhas até o dia, cada vendedor pelos seus dias úteis. Quem não tem dia útil no mês entra com a meta inteira. Nula se ninguém tem meta. */
export function metaAte(linhas, dia) {
  const l = linhas.filter(x => x.meta);
  return l.length ? soma(l.map(x => x.meta * (x.cal.uteis ? uteisAte(x.cal, dia) / x.cal.uteis : 1))) : null;
}

export const vazio = () => ({meta: null, valor: 0, ateOntem: 0, qtd: 0, emit: 0, pend: 0, pendValor: 0, dias: {}});

/** Soma várias linhas. Meta fica nula se ninguém tem meta. */
export function somar(linhas) {
  const t = vazio(); delete t.dias;
  for (const l of linhas) for (const k in t) if (l[k] !== null) t[k] = (t[k] ?? 0) + l[k];
  return t;
}

/** Indicadores de um vendedor, pelo calendário dele. */
export function indicadores(x, cal = x.cal) {
  const u = cal.uteis, p = cal.passados, m = x.meta, base = x.qtd + x.pend, r = {...x};
  r.ritmo = u ? 100 * p / u : 0;
  r.pct = m ? 100 * x.valor / m : null;
  r.deveria = m && u ? m * p / u : null;
  r.gap = r.deveria === null ? null : x.valor - r.deveria;
  // Média e projeção usam só os dias já fechados (sem as vendas de hoje).
  r.media = p ? x.ateOntem / p : null;
  r.projecao = p ? r.media * u : null;
  r.necessaria = !m ? null : x.valor >= m ? 0 : u > p ? (m - x.valor) / (u - p) : null;
  r.ticket = x.qtd ? x.valor / x.qtd : null;
  r.conv = base ? 100 * x.qtd / base : null;
  return r;
}

/** Indicadores de um total: ritmo e projeção somam os de cada vendedor, para respeitar as férias. */
export function indicadoresTotal(linhas, cal) {
  const r = indicadores(somar(linhas), cal), cada = linhas.map(x => indicadores(x)), com = cada.filter(x => x.deveria !== null);
  if (com.length) { r.deveria = soma(com.map(x => x.deveria)); r.gap = r.valor - r.deveria; r.ritmo = 100 * r.deveria / r.meta; }
  if (cal.passados) r.projecao = soma(cada.map(x => x.projecao ?? x.valor));
  return r;
}

/** Meta x realizado em cada mês. Linhas da visão anual: {valor, qtd, meta, deveria}, listas de 12. Sem meta no mês, só o realizado. */
export function metaPorMes(linhas) {
  const s = (k, i) => soma(linhas.map(x => x[k][i])), quadro = (meta, valor, deveria) => ({meta, valor, deveria, pct: 100 * valor / meta, gap: valor - deveria});
  const meses = Array.from({length: 12}, (_, i) => s('meta', i) ? quadro(s('meta', i), s('valor', i), s('deveria', i)) : {meta: null, valor: s('valor', i), deveria: null, pct: null, gap: null});
  const com = meses.filter(x => x.meta), t = k => soma(com.map(x => x[k]));
  return {meses, com: com.length, total: com.length ? quadro(t('meta'), t('valor'), t('deveria')) : null};
}

const variou = (x, antes) => antes > 0 ? 100 * (x / antes - 1) : null;
/** Variação % de cada mês sobre o anterior; janeiro, sobre o dezembro informado. Nula quando o anterior não tem valor. */
export const variacoes = (l, dezembro = 0) => l.map((x, i) => variou(x, i ? l[i - 1] : dezembro));

/** Cada mês contra o mesmo mês do ano anterior. O acumulado soma só os meses que têm venda no ano anterior. */
export function contraAnoAnterior(atual, antes) {
  const quadro = (x, a) => ({antes: a > 0 ? a : null, atual: x, dif: a > 0 ? x - a : null, pct: variou(x, a)});
  const com = atual.map((_, i) => i).filter(i => antes[i] > 0), t = l => soma(com.map(i => l[i]));
  return {meses: atual.map((x, i) => quadro(x, antes[i])), com, total: com.length ? quadro(t(atual), t(antes)) : null};
}

/** Realizado por semana e acumulado. A meta vai até o fim de cada semana, mesmo na que está em andamento: a última fecha na meta do mês. */
export function semanasAcumuladas(linhas, sem) {
  let acum = 0;
  return sem.map(s => {
    let na = 0;
    for (const l of linhas) for (const d in l.dias) if (d >= s.de && d <= s.ate) na += l.dias[d].valor;
    acum += na;
    const m = metaAte(linhas, s.ate);
    return {na, acum, meta: m, pct: m ? 100 * acum / m : null, gap: m === null ? null : acum - m};
  });
}

/** Metas em que menos é melhor: bate quem fica no alvo ou abaixo, e o alvo pode ser zero. */
export const menosMelhor = m => m?.origem === 'pendentes' || !!m?.menor;
/** Meta de orçamentos pendentes cadastrada com outro resultado, em que mais é melhor: pelo nome, dá para saber que é engano. */
export const eraPendentes = m => !menosMelhor(m) && /or[cç]amento.*(pendente|abert)/i.test(m.nome.normalize('NFC'));
/** De onde vem o resultado de uma meta de comissão, e em que unidade. */
export const ORIGENS = {faturamento: ['Faturamento', 'R$'], semanas: ['Semanas batidas', ''], pedidos: ['Pedidos', ''], ticket: ['Ticket médio', 'R$'], conversao: ['Conversão', '%'], cadastros: ['Novos clientes cadastrados', ''], novos: ['Venda para novos clientes', ''], pendentes: ['Orçamentos pendentes', ''], margem: ['Margem de lucro', '%'], manual: ['Digitado por mim', '']};

/** Semanas em que o vendedor bateu a meta da própria semana (a do mês pelos dias úteis dele nela). Nulo sem meta no mês.
 *  linha: {meta, cal, dias}. Semana sem dia útil para ele vai em ferias. */
export function semanasBatidas({meta, cal, dias}, semanas) {
  if (!meta || !cal.uteis) return null;
  const nas = (s, d) => d >= s.de && d <= s.ate, r = {batidas: [], ferias: []};
  semanas.forEach((s, i) => { const uteis = Object.keys(cal.dias).filter(d => cal.dias[d] && nas(s, d)).length; if (!uteis) return void r.ferias.push(i + 1);
    if (soma(Object.keys(dias).filter(d => nas(s, d)).map(d => dias[d].valor)) >= meta * uteis / cal.uteis - .005) r.batidas.push(i + 1); });
  return r;
}

/** Uma meta de comissão com o resultado, o % atingido, se foi batida (nulo: falta o alvo ou o resultado), o peso ganho e o máximo.
 *  Em semanas batidas, o peso vale por semana, e não há alvo. c.semanas: as escolhidas, como [1, 3]; nulo, todas.
 *  x: indicadores do vendedor no mês; metaMes: a da aba Metas. */
export function apurar(c, origem, x, metaMes, menor = origem === 'pendentes') {
  const doSistema = {faturamento: x.valor, pedidos: x.qtd, ticket: x.ticket, conversao: x.conv, cadastros: x.cadastros ?? null, novos: x.novos ?? null, pendentes: x.pend ?? null, margem: x.margem ?? null};
  if (origem === 'semanas') { const vale = i => !c.semanas || c.semanas.includes(i), das = k => x.semanas?.[k].filter(vale) ?? [];
    // Semana inteira de férias não tem meta: é paga se o vendedor bateu a meta de faturamento do mês.
    const batidas = das('batidas'), ferias = das('ferias'), pagas = !!metaMes && x.valor >= metaMes, n = x.semanas ? batidas.length + (pagas ? ferias.length : 0) : null;
    const total = c.semanas?.length ?? x.semanasDoMes;
    return {...c, origem, alvo: null, batidas, ferias, pagas, total, resultado: n, pct: n === null ? null : 100 * n / total, batida: n === null ? null : n > 0, ganho: c.peso * (n ?? 0), maximo: c.peso * total}; }
  const resultado = origem === 'manual' ? c.resultado : doSistema[origem], alvo = c.alvo ?? (origem === 'faturamento' ? metaMes ?? null : null);
  const pronto = (menor ? alvo !== null : !!alvo) && resultado !== null, batida = pronto ? (menor ? resultado <= alvo : resultado >= alvo) : null;
  return {...c, origem, menor, alvo, resultado, pct: pronto && !menor ? 100 * resultado / alvo : null, batida, ganho: batida ? c.peso : 0, maximo: c.peso};
}
/** Margem bruta em %, das linhas {faturado, custo}. Nula sem faturamento com custo. */
export function margem(l) {
  const fat = soma(l.map(x => +x.faturado));
  return fat > 0 ? Math.round(1e4 * (fat - soma(l.map(x => +x.custo))) / fat) / 100 : null; // duas casas, como na tela
}
/** Parte do faturamento, em %, que ficou fora da margem por não ter custo. */
export function foraDaMargem(l) {
  const s = k => soma(l.map(x => +x[k])), tudo = s('faturado') + s('sem_custo');
  return tudo > 0 ? 100 * s('sem_custo') / tudo : 0;
}
/** Comissão do vendedor: básica sempre, mais os pesos das metas batidas se ele bateu a meta de faturamento da aba Metas. */
export function comissaoDe(fat, metaMes, {basica, limite, concorre = true}, itens) {
  const cent = v => Math.round(v * 100) / 100, base = Math.max(0, fat), pesos = k => arred(soma(itens.map(i => i[k])));
  const liberou = metaMes ? fat >= metaMes : null, batido = Math.min(limite, pesos('ganho'));
  const vBasica = cent(base * basica / 100), vAdicional = liberou && concorre ? cent(base * batido / 100) : 0;
  return {fat, metaMes: metaMes ?? null, basica, limite, concorre, liberou, pesos: pesos('maximo'), batido, vBasica, vAdicional, total: cent(vBasica + vAdicional)};
}

/** Metas do mês para um vendedor que ainda não tem nenhuma: todas as que os outros têm, com o peso deles. O que muda de
 *  um para outro não dá para adivinhar: o alvo vai em branco, e valem todas as semanas. O resultado digitado não vai junto. */
export function metasDosOutros(itens, ven) {
  const porMeta = new Map();
  for (const i of itens) if (i.ven !== ven) porMeta.set(i.meta, [...(porMeta.get(i.meta) ?? []), i]);
  const igual = (l, k) => l.every(i => String(i[k]) === String(l[0][k])) ? l[0][k] : null;
  return [...porMeta.values()].map(l => ({mes: l[0].mes, ven, meta: l[0].meta, alvo: igual(l, 'alvo'), peso: l[0].peso, resultado: null, semanas: igual(l, 'semanas')}));
}
/** Percentuais da comissão têm três casas, como 0,125. */
export const arred = p => Math.round(p * 1000) / 1000;
/** Percentual digitado; aceita vírgula ou ponto: "0,125", "0.125". '' em null; inválido em NaN. */
export function percentualDigitado(s) {
  s = s.replace(/[\s%]/g, '');
  return !s ? null : /^\d+([.,]\d{1,3})?$/.test(s) ? +s.replace(',', '.') : NaN;
}
/** "166.000,50", "166.000" ou "166000" em número; '' em null; inválido em NaN. */
export const valorDigitado = s => numeroDigitado(s) || (Number.isNaN(numeroDigitado(s)) ? NaN : null);
export function numeroDigitado(s) {
  s = s.replace(/[\sR$%]/g, '');
  if (!s) return null;
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(s)) return NaN;
  return +s.replaceAll('.', '').replace(',', '.');
}
