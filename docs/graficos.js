// Gráficos em SVG. Cada <div class="graf" data-g="nome"> recebe um desenho.
let D = {};
const NS = 'http://www.w3.org/2000/svg', dica = document.getElementById('dica');
const fmt = (v, c = 0) => v.toLocaleString('pt-BR', {minimumFractionDigits: c, maximumFractionDigits: c});
const reais = v => (v < 0 ? '−' : '') + 'R$ ' + fmt(Math.abs(v), 2), pc = v => fmt(v, 1) + '%';
const curto = v => Math.abs(v) >= 1e4 ? fmt(v / 1e3) + ' mil' : fmt(v);
const M = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const el = (p, t, a, txt) => { const e = document.createElementNS(NS, t);
  for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; p.append(e); return e; };
const svg = (g, W, H) => el(g, 'svg', {viewBox: `0 0 ${W} ${H}`, height: H});

function mostrar(alvo, texto) {
  const por = (x, y) => { dica.textContent = texto; dica.hidden = false;
    dica.style.left = Math.max(8, Math.min(x + 14, innerWidth - dica.offsetWidth - 8)) + 'px';
    dica.style.top = Math.max(8, y - dica.offsetHeight - 12) + 'px'; };
  alvo.setAttribute('tabindex', 0); alvo.setAttribute('role', 'img'); alvo.setAttribute('aria-label', texto.replace(/\n/g, ', '));
  alvo.addEventListener('pointermove', e => por(e.clientX, e.clientY));
  alvo.addEventListener('focus', () => { const r = alvo.getBoundingClientRect(); por(r.left + r.width / 2, r.top); });
  for (const ev of ['pointerleave', 'blur']) alvo.addEventListener(ev, () => { dica.hidden = true; });
}
function escala(min, max) {
  const bruto = (max - min || 1) / 4, p = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= bruto);
  const r = []; for (let v = Math.floor(min / passo) * passo; v < max + passo * .999; v += passo) r.push(v);
  return r;
}
// Coluna com a ponta arredondada e a base reta.
const coluna = (x, w, y0, y) => { const r = Math.min(4, w / 2, Math.abs(y - y0)), s = y < y0 ? 1 : -1;
  return `M${x},${y0}V${y + s * r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + s * r}V${y0}Z`; };

function eixo(g, n, min, max) {
  const W = g.clientWidth, H = 260, e = 60, b = 24, topo = 20, ticks = escala(Math.min(0, min), Math.max(1, max));
  const y = v => topo + (H - topo - b) * (1 - (v - ticks[0]) / (ticks.at(-1) - ticks[0])), s = svg(g, W, H);
  ticks.forEach(t => { el(s, 'line', {x1: e, x2: W, y1: y(t), y2: y(t), stroke: t ? 'var(--grade)' : 'var(--eixo)'});
    el(s, 'text', {x: e - 8, y: y(t) + 4, 'text-anchor': 'end'}, curto(t)); });
  const banda = (W - e) / n;
  return {s, y, banda, W, H, e, x: i => e + banda * (i + .5),
    rot: (i, t) => el(s, 'text', {x: e + banda * (i + .5), y: H - 6, 'text-anchor': 'middle'}, t),
    alvo: (i, t) => mostrar(el(s, 'rect', {x: e + banda * i, y: 0, width: banda, height: H - b, fill: 'transparent'}), t)};
}

const desenhos = {
  medidor(g) {
    const W = 260, s = el(g, 'svg', {viewBox: `0 0 ${W} 150`, style: 'max-width:280px;margin:auto'}), {pct, ritmo} = D.meta;
    const ponto = (p, r) => { const a = Math.PI * (1 - p); return [130 + r * Math.cos(a), 130 - r * Math.sin(a)].join(','); };
    const arco = (p, cor) => el(s, 'path', {d: `M${ponto(0, 100)}A100,100 0 0 1 ${ponto(p, 100)}`, fill: 'none', stroke: cor, 'stroke-width': 22});
    arco(1, 'var(--grade)');
    const p = Math.max(0, Math.min(1, pct / 100)); if (p) arco(p, pct >= ritmo ? 'var(--ok)' : 'var(--s4)');
    el(s, 'path', {d: `M${ponto(ritmo / 100, 84)}L${ponto(ritmo / 100, 116)}`, stroke: 'var(--tx)', 'stroke-width': 3});
    el(s, 'text', {x: 130, y: 118, 'text-anchor': 'middle', class: 'g'}, pc(pct));
    el(s, 'text', {x: 30, y: 147, 'text-anchor': 'middle'}, '0%'); el(s, 'text', {x: 230, y: 147, 'text-anchor': 'middle'}, '100%');
    mostrar(s, `${pc(pct)} da meta\nRitmo esperado: ${pc(ritmo)}`);
  },
  porMeta(g) {
    const L = D.porMeta, W = g.clientWidth, e = Math.min(150, W * .36), passo = 32, H = L.length * passo + 44, r = D.meta.periodo;
    const max = Math.max(100, ...L.map(l => l.pct)), x = v => e + Math.max(0, v) / max * (W - e - 64), s = svg(g, W, H), fim = H - 22;
    const t = max > 400 ? 100 : max > 200 ? 50 : 25;
    for (let v = 0; v <= max; v += t) { el(s, 'line', {x1: x(v), x2: x(v), y1: 20, y2: fim, stroke: 'var(--grade)'});
      if (W > 500 || v % 100 === 0) el(s, 'text', {x: x(v), y: H - 6, 'text-anchor': 'middle'}, v + '%'); }
    L.forEach((l, i) => { const y = 26 + i * passo, w = x(l.pct) - e;
      const n = el(s, 'text', {x: e - 10, y: y + 14, 'text-anchor': 'end', class: 'v'}, l.nome);
      for (let q = l.nome; n.getComputedTextLength() > e - 12 && q.length > 3;) { q = q.slice(0, -2); n.textContent = q.trimEnd() + '…'; }
      if (w > 0) { const k = Math.min(4, w); el(s, 'path', {d: `M${e},${y}H${e + w - k}q${k},0 ${k},${k}V${y + 20 - k}q0,${k} ${-k},${k}H${e}Z`, fill: l.pct >= l.ritmo ? 'var(--ok)' : 'var(--s4)'}); }
      if (Math.abs(l.ritmo - r) > .05) el(s, 'path', {d: `M${x(l.ritmo)},${y - 4}V${y + 24}`, stroke: 'var(--tx)', 'stroke-width': 3});
      el(s, 'text', {x: e + Math.max(0, w) + 8, y: y + 14, class: 'v'}, pc(l.pct));
      mostrar(el(s, 'rect', {x: 0, y: y - 6, width: W, height: passo, fill: 'transparent'}), `${l.nome}\n${pc(l.pct)} da meta\n${reais(l.valor)} de ${reais(l.meta)}\nRitmo esperado: ${pc(l.ritmo)}`); });
    el(s, 'line', {x1: x(r), x2: x(r), y1: 18, y2: fim, stroke: 'var(--tx)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4', 'pointer-events': 'none'});
    el(s, 'text', {x: x(r), y: 12, 'text-anchor': x(r) > W - 60 ? 'end' : 'middle'}, `${pc(r)} do período`);
  },
  colunas(g) {
    const {rotulos, nomes, valores, parcial, ref} = D.colunas, n = valores.length;
    const a = eixo(g, n, Math.min(...valores), Math.max(...valores, ref ? ref.v : 0)), w = Math.min(24, a.banda * .7), melhor = valores.indexOf(Math.max(...valores));
    valores.forEach((v, i) => { if (v) el(a.s, 'path', {d: coluna(a.x(i) - w / 2, w, a.y(0), a.y(v)), fill: 'var(--s1)', opacity: i === parcial ? .55 : 1});
      if (a.banda > 60 || i === melhor) el(a.s, 'text', {x: a.x(i), y: a.y(Math.max(0, v)) - 6, 'text-anchor': 'middle', class: 'v'}, curto(v));
      if (a.banda > 22 || i % 3 === 0) a.rot(i, rotulos[i]); });
    if (ref) { el(a.s, 'line', {x1: a.e, x2: a.W, y1: a.y(ref.v), y2: a.y(ref.v), stroke: 'var(--tx2)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4'});
      const l = document.createElement('p'); l.textContent = `Linha tracejada: ${ref.nome.toLowerCase()}, ${reais(ref.v)}.`; g.append(l); }
    valores.forEach((v, i) => a.alvo(i, nomes[i] + '\n' + reais(v) + (ref ? `\n${ref.nome}: ${reais(ref.v)}` : '')));
  },
  yoy(g) {
    const {meses, ano, parcial} = D.yoy, leg = document.createElement('div'); leg.className = 'leg';
    leg.innerHTML = `<span><i style="background:var(--eixo)"></i>${ano - 1}</span><span><i style="background:var(--s1)"></i>${ano}</span>`; g.append(leg);
    const todos = meses.flatMap(x => [x.antes ?? 0, x.atual]), a = eixo(g, 12, Math.min(...todos), Math.max(...todos)), w = Math.min(20, a.banda * .36), sinal = v => { const q = Math.round(v * 10) / 10 || 0; return (q > 0 ? '+' : q < 0 ? '−' : '') + pc(Math.abs(q)); };
    M.forEach((m, i) => { a.rot(i, a.banda > 34 ? m + (i === parcial ? '*' : '') : m[0]); const x = meses[i]; if (!x) return;
      if (x.antes) el(a.s, 'path', {d: coluna(a.x(i) - w - 1, w, a.y(0), a.y(x.antes)), fill: 'var(--eixo)'});
      if (x.atual) el(a.s, 'path', {d: coluna(a.x(i) + 1, w, a.y(0), a.y(x.atual)), fill: 'var(--s1)', opacity: i === parcial ? .55 : 1});
      if (x.pct !== null && a.banda > 50) el(a.s, 'text', {x: a.x(i), y: a.y(Math.max(x.antes, x.atual, 0)) - 8, 'text-anchor': 'middle', class: 'v'}, sinal(x.pct));
      a.alvo(i, `${m}${i === parcial ? ' (até o mesmo dia)' : ''}\n${ano}: ${reais(x.atual)}\n` + (x.antes ? `${ano - 1}: ${reais(x.antes)}\nVariação: ${sinal(x.pct)}` : `Sem vendas em ${ano - 1}`)); });
  },
  evolucao(g) {
    const {series, parcial} = D.evolucao, leg = document.createElement('div'), todos = series.flatMap(x => x.v), sinal = v => { const q = Math.round(v * 10) / 10 || 0; return (q > 0 ? '+' : q < 0 ? '−' : '') + pc(Math.abs(q)); }; leg.className = 'leg'; g.append(leg);
    const a = eixo(g, 12, Math.min(...todos), Math.max(...todos));
    series.forEach((x, k) => { const cor = `var(--s${k + 1})`, q = document.createElement('span'), m = document.createElement('i'); m.style.background = cor; q.append(m, x.nome); leg.append(q);
      x.v.forEach((v, i) => { if (i) el(a.s, 'path', {d: `M${a.x(i - 1)},${a.y(x.v[i - 1])}L${a.x(i)},${a.y(v)}`, stroke: cor, 'stroke-width': 2, 'stroke-linecap': 'round', ...(i === parcial && {'stroke-dasharray': '3 6'})}); });
      x.v.forEach((v, i) => { const vazado = i === parcial;
        el(a.s, 'circle', {cx: a.x(i), cy: a.y(v), r: vazado ? 4 : 5, fill: vazado ? 'var(--sup)' : cor, stroke: vazado ? cor : 'var(--sup)', 'stroke-width': 2});
        if (!k && x.varia[i] !== null && a.banda > 50) el(a.s, 'text', {x: a.x(i), y: a.y(v) - 12, 'text-anchor': 'middle', class: 'v'}, sinal(x.varia[i])); }); });
    M.forEach((m, i) => { a.rot(i, a.banda > 34 ? m + (i === parcial ? '*' : '') : m[0]); if (i >= series[0].v.length) return;
      a.alvo(i, m + (i === parcial ? ' (em andamento)' : '') + series.map(x => `\n${x.nome}: ${reais(x.v[i])}` + (x.varia[i] === null ? '' : ` (${sinal(x.varia[i])})`)).join('')); });
  },
  metaMes(g) {
    const {meses, n, parcial} = D.metaMes, leg = document.createElement('div'); leg.className = 'leg';
    leg.innerHTML = '<span><i style="background:var(--s1)"></i>Realizado</span><span><i class="traco"></i>Meta do mês</span>'; g.append(leg);
    const L = meses.slice(0, n), a = eixo(g, 12, Math.min(...L.map(x => x.valor)), Math.max(...L.map(x => Math.max(x.valor, x.meta ?? 0)))), w = Math.min(28, a.banda * .7);
    M.forEach((m, i) => { a.rot(i, a.banda > 34 ? m + (i === parcial ? '*' : '') : m[0]); if (i >= n) return; const x = L[i];
      if (x.valor) el(a.s, 'path', {d: coluna(a.x(i) - w / 2, w, a.y(0), a.y(x.valor)), fill: 'var(--s1)', opacity: i === parcial ? .55 : 1});
      if (x.meta) { const k = w / 2 + Math.min(8, a.banda * .12), d = `M${a.x(i) - k},${a.y(x.meta)}h${2 * k}`;
        el(a.s, 'path', {d, stroke: 'var(--sup)', 'stroke-width': 7}); el(a.s, 'path', {d, stroke: 'var(--tx)', 'stroke-width': 3});
        if (a.banda > 50) el(a.s, 'text', {x: a.x(i), y: a.y(Math.max(x.meta, x.valor)) - 8, 'text-anchor': 'middle', class: 'v'}, pc(x.pct)); }
      a.alvo(i, `${m}\nRealizado: ${reais(x.valor)}\n` + (x.meta ? `Meta: ${reais(x.meta)}\nAtingido: ${pc(x.pct)}` : 'Sem meta digitada')); });
  },
  pilha(g) {
    const {series, parcial, n} = D.pilha, leg = document.createElement('div'); leg.className = 'leg'; g.append(leg);
    const cor = i => series[i].nome === 'Outros' ? 'var(--eixo)' : `var(--s${i + 1})`;
    series.forEach((x, i) => { const q = document.createElement('span'), m = document.createElement('i'); m.style.background = cor(i); q.append(m, x.nome); leg.append(q); });
    const tot = M.map((_, i) => series.reduce((t, x) => t + Math.max(0, x.v[i]), 0)), a = eixo(g, 12, 0, Math.max(...tot)), w = Math.min(24, a.banda * .7);
    M.forEach((m, i) => { a.rot(i, a.banda > 34 ? m + (i === parcial ? '*' : '') : m[0]); if (i >= n) return; let base = 0;
      const vivos = series.map((x, k) => [x, k]).filter(([x]) => x.v[i] > 0);
      vivos.forEach(([x, k], j) => { const y0 = a.y(base) - (j ? 2 : 0), y1 = a.y(base += x.v[i]);
        if (y0 - y1 > .5) el(a.s, 'path', {d: j === vivos.length - 1 ? coluna(a.x(i) - w / 2, w, y0, y1) : `M${a.x(i) - w / 2},${y0}V${y1}h${w}V${y0}Z`, fill: cor(k), opacity: i === parcial ? .55 : 1}); });
      const real = series.reduce((t, x) => t + x.v[i], 0);
      if (real) el(a.s, 'text', {x: a.x(i), y: a.y(base) - 6, 'text-anchor': 'middle', class: 'v'}, fmt(real / 1e3));
      a.alvo(i, `${m}: ${reais(real)}\n` + series.map(x => `${x.nome}: ${reais(x.v[i])}`).join('\n')); });
  },
  ticket(g) {
    const {v, parcial} = D.ticket, a = eixo(g, 12, 0, Math.max(...v)); let d = '', novo = true;
    v.forEach((q, i) => { if (q == null) { novo = true; return; } d += (novo ? 'M' : 'L') + a.x(i) + ',' + a.y(q); novo = false; });
    el(a.s, 'path', {d, fill: 'none', stroke: 'var(--s1)', 'stroke-width': 2, 'stroke-linejoin': 'round'});
    const ult = v.findLastIndex(q => q != null);
    M.forEach((m, i) => { a.rot(i, a.banda > 34 ? m + (i === parcial ? '*' : '') : m[0]); if (v[i] == null) return;
      el(a.s, 'circle', {cx: a.x(i), cy: a.y(v[i]), r: 5, fill: 'var(--s1)', stroke: 'var(--sup)', 'stroke-width': 2});
      if (i === ult) el(a.s, 'text', {x: a.x(i), y: a.y(v[i]) - 10, 'text-anchor': 'middle', class: 'v'}, fmt(v[i]));
      a.alvo(i, `${m}\n${reais(v[i])}`); });
  },
};

let largura = 0;
export function desenhar(dados) {
  if (dados) D = dados;
  largura = innerWidth; dica.hidden = true;
  document.querySelectorAll('.graf').forEach(g => { g.replaceChildren(); desenhos[g.dataset.g](g); });
}
let espera;
addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => { if (innerWidth !== largura) desenhar(); }, 150); });
