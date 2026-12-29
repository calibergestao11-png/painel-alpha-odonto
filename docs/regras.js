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
  for (const [d, nome] of Object.entries(extras)) {
    if (d.length === 5) f[`${ano}-${d}`] = nome; else if (d.startsWith(ano + '-')) f[d] = nome;
  }
  return f;
}

/** Calendário do mês (AAAA-MM). Hoje conta como dia restante. */
export function calendario(mes, hoje, extras) {
  const fer = feriados(+mes.slice(0, 4), extras);
  const c = {dias: {}, uteis: 0, passados: 0, feriados: [], semanas: [], fim: ''};
  let sem = null;
  for (let d = mes + '-01'; d.startsWith(mes); d = somaDias(d, 1)) {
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
  // Dias úteis acumulados até o fim de cada semana, ou até hoje na semana em andamento.
  for (const s of c.semanas) {
    s.futura = s.de > hoje; s.atual = s.de <= hoje && hoje < s.ate;
    s.acum = uteisAte(c, s.atual ? hoje : s.ate);
  }
  return c;
}
export const uteisAte = (cal, dia) => Object.entries(cal.dias).filter(([d, u]) => u && d <= dia).length;

export const vazio = () => ({meta: null, valor: 0, ateOntem: 0, qtd: 0, emit: 0, pend: 0, pendValor: 0, dias: {}});

/** Soma várias linhas. Meta fica nula se ninguém tem meta. */
export function somar(linhas) {
  const t = vazio(); delete t.dias;
  for (const l of linhas) for (const k in t) if (l[k] !== null) t[k] = (t[k] ?? 0) + l[k];
  return t;
}

/** Indicadores de um vendedor ou de um total. */
export function indicadores(x, cal) {
  const u = cal.uteis, p = cal.passados, m = x.meta, base = x.qtd + x.pend, r = {...x};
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

/** Realizado por semana e acumulado, com a meta acumulada pelos dias úteis. */
export function semanasAcumuladas(linhas, sem, cal) {
  const meta = somar(linhas).meta;
  let acum = 0;
  return sem.map(s => {
    let na = 0;
    for (const l of linhas) for (const d in l.dias) if (d >= s.de && d <= s.ate) na += l.dias[d].valor;
    acum += na;
    const m = meta && cal.uteis ? meta * s.acum / cal.uteis : null;
    return {na, acum, meta: m, pct: m ? 100 * acum / m : null, gap: m === null ? null : acum - m};
  });
}

/** "166.000,50", "166.000" ou "166000" em número; '' em null; inválido em NaN. */
export function valorDigitado(s) {
  s = s.replace(/[\sR$]/g, '');
  if (!s) return null;
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(s)) return NaN;
  return +s.replaceAll('.', '').replace(',', '.') || null;
}
