{
// ===================== AirLife FY28 budget dashboard (v3) =====================
// One central table (rows) feeds every view. Approved, working, draft-baseline and scenario versions are
// derived from it; actuals are a separate series. Shared state (submissions, approvals, targets) lives in db.
const OLD = ['<b>Several definitions of one unit</b> (for example a load) across files, so volumes and prices are not comparable.', '<b>Totals that skip lines</b> in a spreadsheet go unnoticed until a review.', '<b>Fixed plug figures</b> with no volume, price or owner behind them.', '<b>One customer under several names</b>, so revenue is double counted or lost.'];
const MISS = { map: f => (D.missing || []).map(f) };
const PROC = ['<b>Working day 3:</b> Finance loads last month\'s invoices by customer and purchases by source. Inter-unit lines are excluded.', '<b>Working day 4:</b> each owner updates the latest estimate for the remaining months of <i>their</i> lines only, with a one-line reason for any change over ±10% or ₹25 L.', '<b>Working day 5:</b> Finance checks that totals reconcile, every line has an owner and unassigned amounts have a plan.', '<b>Working day 6:</b> review meeting starts at the company total and drills down only where the gap is over ±5%.', '<b>Same day:</b> one decision list goes to the CEO; approved targets change only with written approval.'];
const OLDHTML = '<div class="g2e"><div class="card"><h3>Why a driver-based budget</h3><p class="mut">A spreadsheet budget built from totals and plug figures cannot show who owns a number or why it moved. This dashboard keeps one central table of lines (customer × product × month = volume × price − cost), so every parent equals the sum of its children and every change has an owner and an approval.</p></div><div class="card"><h3>Common weaknesses it fixes</h3><ul>' + OLD.map(x => '<li>' + x + '</li>').join('') + '</ul></div></div>';
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MON = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'];
const Q = [[0,1,2],[3,4,5],[6,7,8],[9,10,11]];
const CONSOL = 'Consolidation (minority share of joint ventures)';
const UNAL = 'Unallocated — not assigned below this level';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const z12 = () => new Array(12).fill(0);
const sum = a => a.reduce((x, y) => x + y, 0);
function inr(v, d = 2) { if (v == null || !isFinite(v)) return '—'; const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e7) return s + '₹' + (a/1e7).toLocaleString('en-IN', {minimumFractionDigits: d, maximumFractionDigits: d}) + ' Cr';
  if (a >= 1e5) return s + '₹' + (a/1e5).toLocaleString('en-IN', {maximumFractionDigits: 1}) + ' L';
  return s + '₹' + Math.round(a).toLocaleString('en-IN'); }
const cr = v => (v/1e7).toLocaleString('en-IN', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const pct = (v, d = 1) => v == null || !isFinite(v) ? '—' : (v*100).toFixed(d) + '%';
const slug = s => String(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'x';
const nowISO = () => new Date().toISOString();
const when = iso => iso ? new Date(iso).toLocaleString('en-IN', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '—';

let D = null;
const S = {basis: 'cons', ot: {}, otq: '', depth: 1, od: null, exAll: false, entry: false, page: 'overview', fy: 'FY28', q: 'all', m: 'all', dept: 'all', ver: 'approved', per: 'm', per2: 'm', open: {}, sel: null, search: '', exView: 'tree', rev: 'subs', subFilter: 'all', subSel: null};
const LIVE = {approved: {}, targets: null, subs: {}, props: {}, scen: null, loaded: false};
const ENV = {db: null, user: null, uid: null, admin: false, write: null, dl: null, names: {}, status: 'connecting'};
let SCEN = null; // working scenario (unsaved)

// ---------------- central table ----------------
const R = a => ({d: a[0], p: a[1], r: a[2], o: a[3], c: a[4], m: a[5], v: a[6], a: a[7], k: a[8], u: a[9], lid: a[10] || null, src: a[11] || 'draft v2'});
const key = r => [r.d, r.p, r.r, r.o, r.c].join('|');
let BASE = [];
function overlay(rows, docs) { // replace rows of each (owner, dept) pair by the doc's rows
  let out = rows;
  for (const doc of docs) {
    const pairs = new Set(doc.rows.map(a => a[0] + '|' + a[3]));
    out = out.filter(r => !pairs.has(r.d + '|' + r.o)).concat(doc.rows.map(a => ({...R(a), src: doc.src})));
  }
  return out;
}
function adjust(rows, adj) { if (!adj) return rows; return rows.map(r => { const f = adj[key(r)]; return f && f !== 1 ? {...r, v: r.v * f} : r; }); }
function approvedRows() {
  const docs = Object.values(LIVE.approved).map(d => ({rows: d.rows, src: 'approved ' + when(d.at)}));
  return adjust(overlay(BASE, docs), LIVE.targets?.adj);
}
function workingRows() {
  const subs = Object.values(LIVE.subs).filter(s => s.status === 'Submitted').map(s => ({rows: s.rows, src: 'submitted ' + when(s.updatedAt)}));
  return overlay(approvedRows(), subs);
}
function scenarioRows() { return SCEN ? adjust(approvedRows(), SCEN.adj) : approvedRows(); }
function targets(ver) {
  const t = Object.assign({}, D.targets, ver === 'draft' ? {} : (LIVE.targets?.targets || {}));
  if (ver === 'scenario' && SCEN?.targets) Object.assign(t, SCEN.targets);
  return t;
}
const rowsFor = ver => ver === 'draft' ? BASE : ver === 'working' ? workingRows() : ver === 'scenario' ? scenarioRows() : approvedRows();

// ---------------- tree ----------------
function mkNode(name, path, lv) { return {name, path, lv, id: path.join('›') || 'root', kids: new Map(), T: z12(), A: z12(), F: z12(), cT: z12(), cF: z12(), own: {T: z12(), A: z12(), F: z12(), cT: z12(), cF: z12()}, lids: new Set(), src: new Set()}; }
function build() {
  const root = mkNode(D.org.name + (S.fy === 'FY28' ? ' — FY 2027-28' : ' — FY 2026-27'), [], 0);
  const add = (ser, dims, m, val, cost, extra) => {
    let n = root; n[ser][m] += val; if (cost != null) n['c' + ser][m] += cost;
    dims.forEach((d, i) => { const p = dims.slice(0, i + 1), k = p.join('›');
      if (!n.kids.has(k)) n.kids.set(k, mkNode(d, p, i + 1)); n = n.kids.get(k); n[ser][m] += val; if (cost != null) n['c' + ser][m] += cost;
      if (extra && i === dims.length - 1) { if (extra.lid) n.lids.add(extra.lid); if (extra.src) n.src.add(extra.src); } });
    if (dims.length < 5) { n.own[ser][m] += val; if (cost != null) n.own['c' + ser][m] += cost; }
  };
  const fd = S.dept;
  if (S.fy === 'FY28') {
    const ver = S.ver, T = rowsFor(ver), F = workingRows(), tg = targets(ver);
    const sumBy = {}, prof = {};
    for (const r of T) { if (fd !== 'all' && r.d !== fd) continue; add('T', [r.d, r.p, r.r, r.o || '(no owner)', r.c], r.m, r.v * r.a, r.v * r.k, {lid: r.lid, src: r.src});
      sumBy[r.d] = (sumBy[r.d] || 0) + r.v * r.a; (prof[r.d] = prof[r.d] || z12())[r.m] += r.v * r.a; }
    for (const a of D.act28 || []) {
      if (fd !== 'all' && a[0] !== fd) continue;
      add('A', [a[0], a[1], a[2], a[3] || '(no owner)', a[4]], a[5], a[7]);
      if (fd === 'all' && shareOf(a[0]) < 1) add('A', [CONSOL], a[5], -(1 - shareOf(a[0])) * a[7]);
    }
    for (const r of F) { if (fd !== 'all' && r.d !== fd) continue; add('F', [r.d, r.p, r.r, r.o || '(no owner)', r.c], r.m, r.v * r.a, r.v * r.k); }
    for (const [d, t] of Object.entries(tg)) { if (t == null || (fd !== 'all' && d !== fd)) continue; const gap = t - (sumBy[d] || 0); if (Math.abs(gap) < 1e4) continue;
      const p = prof[d] || z12().map(() => 1), s = sum(p) || 1; const dn = [...root.kids.values()].find(k => k.name === d);
      const cr_ = dn && sum(dn.T) ? sum(dn.cT) / sum(dn.T) : 0.79; p.forEach((x, m) => add('T', [d], m, gap * x / s, gap * x / s * cr_)); }
    if (fd === 'all') { // consolidation line — revenue counted once at the group's share
      for (const ser of ['T', 'F']) for (const r of (ser === 'T' ? T : F)) { const c = D.bumeta[r.d]?.consol ?? 1; if (c >= 1) continue;
        add(ser, [CONSOL], r.m, -(1 - LIVE_CONSOL()) * r.v * r.a, -(1 - LIVE_CONSOL()) * r.v * r.k); } }
  } else {
    const f = D.fy27;
    for (const [d, b] of Object.entries(f.budget)) { if (fd !== 'all' && d !== fd) continue; const p = d === D.depts[0] ? f.season : z12().map(() => 1), s = sum(p); p.forEach((x, m) => add('T', [d], m, b * x / s)); }
    const custA = {};
    for (const a of D.act27) { if (fd !== 'all' && a[0] !== fd) continue; add('A', [a[0], a[1], a[2], a[3] || '(no owner)', a[4]], a[5], a[7]); add('F', [a[0], a[1], a[2], a[3] || '(no owner)', a[4]], a[5], a[7]);
      custA[a[0] + a[5]] = (custA[a[0] + a[5]] || 0) + a[7]; }
    for (const [d, arr] of Object.entries(f.actual)) { if (fd !== 'all' && d !== fd) continue; arr.forEach((v, m) => { const res = v - (custA[d + m] || 0); add('A', [d], m, res); add('F', [d], m, res); }); }
    for (const [d, arr] of Object.entries(f.forecast)) { if (fd !== 'all' && d !== fd) continue; arr.forEach((v, i) => add('F', [d], 8 + i, v)); }
  }
  // synthesize unallocated children for own amounts on parents that have children
  const walk = n => { for (const k of n.kids.values()) walk(k);
    if (n.kids.size && ['T', 'A', 'F'].some(s => Math.abs(sum(n.own[s])) > 1e3)) {
      const u = mkNode(S.fy === 'FY28' ? UNAL : 'Not split by customer in source files', [...n.path, '∅'], n.lv + 1); u.ua = true;
      for (const s of ['T', 'A', 'F', 'cT', 'cF']) u[s] = n.own[s].slice(); n.kids.set(u.id, u); } };
  walk(root);
  return root;
}
const LIVE_CONSOL = () => LIVE.targets?.consol ?? D.consol;
let TREE = null, IDX = {};
function index(n, parent) { IDX[n.id] = n; n.parent = parent; for (const k of n.kids.values()) index(k, n); }
function rebuild() { TREE = build(); IDX = {}; index(TREE, null); }
const mask = () => S.m !== 'all' ? MON.map((_, i) => i === +S.m ? 1 : 0) : S.q !== 'all' ? MON.map((_, i) => Q[+S.q].includes(i) ? 1 : 0) : MON.map(() => 1);
const ms = arr => { const k = mask(); return arr.reduce((a, v, i) => a + v * k[i], 0); };
function ownerOf(n) { const L = ['company', 'dept', 'product', 'region', 'owner', 'customer'];
  if (n.lv === 0) return D.org.ceo; if (n.name === CONSOL) return D.org.finance;
  const d = n.path[0]; if (n.lv === 1 || n.lv === 2) return D.bumeta[d]?.owner || '';
  if (n.lv === 3) return ''; if (n.lv >= 4) return n.path[3] === '(no owner)' ? '' : n.path[3]; return ''; }
const levelName = n => n.ua ? 'unallocated' : ['company', 'division', 'product', 'region', 'owner', 'customer', 'month'][n.lv];

// ---------------- dropdown component (animated) ----------------
function dd(host, label, opts, get, set) {
  const w = document.createElement('div'); w.className = 'dd';
  const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false');
  const ul = document.createElement('ul'); ul.setAttribute('role', 'listbox'); ul.tabIndex = -1;
  w.append(b, ul); host.insertBefore(w, $('#filterNote'));
  let hi = 0;
  const draw = () => { const o = opts(); const v = get(); const cur = o.find(x => x[0] === v) || o[0];
    b.innerHTML = `<span>${esc(label)}</span><b>${esc(cur[1])}</b>`;
    ul.innerHTML = o.map(([val, t], i) => `<li role="option" data-v="${esc(val)}" aria-selected="${val === v}" class="${i === hi ? 'hi' : ''}">${esc(t)}</li>`).join(''); };
  const open = x => { w.classList.toggle('open', x); b.setAttribute('aria-expanded', x); if (x) { hi = Math.max(0, opts().findIndex(o => o[0] === get())); draw(); ul.focus(); } };
  b.onclick = () => open(!w.classList.contains('open'));
  ul.onclick = e => { const li = e.target.closest('li'); if (!li) return; set(li.dataset.v); open(false); b.focus(); };
  ul.onkeydown = e => { const o = opts(); if (e.key === 'ArrowDown') { hi = Math.min(o.length - 1, hi + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' || e.key === ' ') { set(o[hi][0]); open(false); b.focus(); e.preventDefault(); }
    else if (e.key === 'Escape') { open(false); b.focus(); } };
  document.addEventListener('click', e => { if (!e.composedPath().includes(w)) open(false); });
  return draw;
}
const FILTERS = [];
function setupFilters() {
  const h = $('#filters');
  FILTERS.push(dd(h, 'Financial year', () => [['FY28', 'FY 2027-28'], ['FY27', 'FY 2026-27']], () => S.fy, v => { S.fy = v; S.sel = null; refresh(); }));
  FILTERS.push(dd(h, 'Quarter', () => [['all', 'Full year'], ...Q.map((q, i) => [String(i), `Q${i + 1} · ${MON[q[0]]}–${MON[q[2]]}`])], () => S.q, v => { S.q = v; S.m = 'all'; refresh(); }));
  FILTERS.push(dd(h, 'Month', () => [['all', 'All months'], ...MON.map((m, i) => [String(i), m + '-' + (S.fy === 'FY28' ? (i < 9 ? '27' : '28') : (i < 9 ? '26' : '27'))])], () => S.m, v => { S.m = v; S.q = 'all'; refresh(); }));
  FILTERS.push(dd(h, 'Division', () => [['all', 'All divisions'], ...D.depts.map(d => [d, d])], () => S.dept, v => { S.dept = v; S.sel = null; refresh(); }));
  FILTERS.push(dd(h, 'Budget version', () => [['approved', 'Approved budget'], ['working', 'Working forecast'], ['draft', 'Draft v2 (source files)'], ['scenario', SCEN ? 'Scenario: ' + SCEN.name : 'Scenario (none open)']], () => S.ver, v => { S.ver = v; refresh(); }));
}
function filterNote() {
  const ap = Object.keys(LIVE.approved).length;
  $('#filterNote').textContent = S.fy === 'FY27' ? 'FY27: budget, actuals Apr–Nov and latest estimate Dec–Mar' :
    S.ver === 'approved' ? (ap ? `${ap} owner budget${ap > 1 ? 's' : ''} approved; other lines still at draft v2` : 'Nothing approved yet: showing draft v2 figures') :
    S.ver === 'working' ? 'Approved + submitted (pending) inputs' : S.ver === 'draft' ? 'Original figures from source files' : SCEN ? 'Unsaved scenario applied to approved' : 'No scenario open: showing approved';
}

// ---------------- charts ----------------
const CH = {};
const PAL = ['#12223d', '#0f766e', '#2f5fb3', '#7a8aa6', '#5fa8a0', '#a3b4cf', '#c8a24a', '#8b6bb1', '#3f8f5a', '#d07a5a'];
function chart(id) { const el = document.getElementById(id); if (!el || !window.echarts) return null; if (!CH[id]) { CH[id] = echarts.init(el, null, {renderer: 'svg'}); new ResizeObserver(() => CH[id].resize()).observe(el); } return CH[id]; }
const base = () => ({animation: !RM, animationDuration: 350, animationDurationUpdate: 300, textStyle: {fontFamily: "'Inter Variable', Inter, -apple-system, 'Segoe UI', system-ui, sans-serif", color: '#3d4b63'},
  grid: {left: 8, right: 16, top: 36, bottom: 8, containLabel: true}, tooltip: {trigger: 'axis', backgroundColor: '#fff', borderColor: '#e3e7ee', textStyle: {color: '#12223d', fontSize: 12}, valueFormatter: v => inr(v)}});
const axCr = {type: 'value', axisLabel: {formatter: v => '₹' + (v/1e7).toLocaleString('en-IN') + ' Cr', color: '#6b778c', fontSize: 11}, splitLine: {lineStyle: {color: '#eef1f5'}}};
function periodize(arr, per) {
  const loadedSum = values => values.some(v => v != null) ? sum(values) : null;
  if (per === 'q') return Q.map(q => loadedSum(q.map(i => arr[i])));
  if (per === 'y') return [loadedSum(arr)];
  return arr;
}
function actualMonths() {
  return new Set((D.act28 || []).filter(a => S.dept === 'all' || a[0] === S.dept).map(a => a[5]));
}
function perLabels(per) { const y = S.fy === 'FY28' ? ['27', '28'] : ['26', '27']; if (per === 'q') return ['Q1', 'Q2', 'Q3', 'Q4']; if (per === 'y') return [S.fy === 'FY28' ? 'FY 2027-28' : 'FY 2026-27']; return MON.map((m, i) => m + '-' + (i < 9 ? y[0] : y[1])); }

// ---------------- overview (v4): one reporting basis everywhere ----------------
const PREV = {};
function fmtv(v, f) { return f === 'pct' ? pct(v) : f === 'pct0' ? pct(v, 0) : f === 'int' ? Math.round(v).toLocaleString('en-IN') : inr(v); }
function countUp(el) { const to = +el.dataset.num, f = el.dataset.fmt, k = el.dataset.k; if (!isFinite(to)) return; const from = PREV[k]; PREV[k] = to;
  if (RM || from == null || from === to) { el.textContent = fmtv(to, f); return; } const t0 = performance.now(), dur = 450;
  const step = t => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmtv(from + (to - from) * e, f); if (p < 1 && el.isConnected) requestAnimationFrame(step); }; requestAnimationFrame(step); }
const cnum = (n, f, k) => n == null || !isFinite(n) ? '—' : `<span data-num="${n}" data-fmt="${f}" data-k="${esc(k)}">${fmtv(PREV[k] ?? n, f)}</span>`;
function fy27Totals() { const f = D.fy27; const A = z12(), F = z12(); for (const arr of Object.values(f.actual)) arr.forEach((v, i) => { A[i] += v; F[i] += v; });
  for (const arr of Object.values(f.forecast)) arr.forEach((v, i) => F[8 + i] += v); const G = z12(); f.gpActual.forEach((v, i) => G[i] = v); f.gpForecast.forEach((v, i) => G[8 + i] = v); return {A, F, G}; }
const aopMs = () => D.org?.milestones || [];
const DUEISO = new Proxy({}, {get: (o, k) => D.org?.due?.[k]});
const dueOf = d => DUEISO[d] || D.org.inputsDue;
const jvNames = () => D.depts.filter(d => (D.bumeta[d]?.consol ?? 1) < 1).join(' and ');
const dayDiff = iso => { const a = new Date(); a.setHours(0, 0, 0, 0); return Math.round((new Date(iso + 'T00:00:00') - a) / 864e5); };
const fmtD = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', {day: 'numeric', month: 'short'});
const shareOf = d => (D.bumeta[d]?.consol ?? 1) < 1 ? LIVE_CONSOL() : 1;
// allocated = a line with an accountable owner AND a real named customer; analyst splits don't count
const esc0 = x => String(x);
const isNamed = r => !!(r.o && r.c && !r.c.startsWith('(') && !/^Allocated by assumption/.test((r.lid && D.lines[r.lid]?.status) || ''));
let commercialStatuses = new Map();
function commercialStatus(r) { return commercialStatuses.get(key(r)) || ''; }
function confirmedTotal(basis) {
  const periods = mask();
  return sum(rowsFor(S.ver).filter(r => (S.dept === 'all' || S.dept === r.d)
    && periods[r.m] && isNamed(r) && commercialStatus(r) === 'Confirmed')
    .map(r => r.v * r.a * (basis === 'cons' ? shareOf(r.d) : 1)));
}

const GAPN = 'Target not yet assigned';
function deptStatus(d) { const sd = slug(d) + '__';
  if (Object.keys(LIVE.approved).some(k => k.startsWith(sd))) return ['Approved', 'ok'];
  const mine = st => Object.values(LIVE.subs).some(s => s.status === st && (s.rows || []).some(a => a[0] === d));
  if (mine('Submitted')) return ['Submitted', 'acc']; if (mine('Changes requested')) return ['Changes requested', 'warn']; return ['Awaiting input', '']; }
function onode(name, keys, lv) { return {name, keys, lv, id: 'o:' + keys.join('›'), kids: new Map(), T: z12(), A: z12(), F: z12(), C: z12(), L: z12()}; }
// Company → division → region → owner → customer, re-cut from the model tree (product level folded in), on one basis
function otree(basis) {
  const fy28 = S.fy === 'FY28', root = onode(D.org.name, [], 0), m = {[root.id]: root};
  const mult = d => fy28 && basis === 'cons' ? shareOf(d) : 1;
  const get = keys => { let n = root; keys.forEach((k, i) => { const p = keys.slice(0, i + 1), id = 'o:' + p.join('›'); if (!m[id]) { m[id] = onode(k, p, i + 1); n.kids.set(id, m[id]); } n = m[id]; }); return n; };
  const walk = n => { if (n.name === CONSOL) return; if (n.kids.size) { for (const k of n.kids.values()) walk(k); return; } const p = n.path; if (!p.length) return;
    let keys; if (n.ua) { const par = p.slice(0, -1); keys = par.length <= 2 ? [par[0], GAPN] : par.length === 3 ? [par[0], par[2], GAPN] : [par[0], par[2], par[3], GAPN]; }
    else if (p.length >= 5) keys = [p[0], p[2], p[3], p[4]]; else if (p.length === 1) keys = [p[0]]; else keys = [p[0], GAPN];
    const t = get(keys), f = mult(p[0]); if (keys.at(-1) === GAPN) t.gap = true;
    for (const s of ['T', 'A', 'F']) n[s].forEach((v, i) => t[s][i] += v * f); n.cT.forEach((v, i) => t.C[i] += v * f); };
  walk(TREE);
  if (fy28) for (const r of rowsFor(S.ver)) { if (S.dept !== 'all' && r.d !== S.dept) continue; if (!isNamed(r)) continue;
    const n = m['o:' + [r.d, r.r, r.o, r.c].join('›')]; if (n) n.L[r.m] += r.v * r.a * mult(r.d); }
  const roll = n => { if (!n.kids.size) return; for (const s of ['T', 'A', 'F', 'C', 'L']) n[s] = z12();
    for (const k of n.kids.values()) { roll(k); for (const s of ['T', 'A', 'F', 'C', 'L']) k[s].forEach((v, i) => n[s][i] += v); }
    n.kids = new Map([...n.kids.entries()].sort((a, b) => (a[1].gap - b[1].gap) || (sum(b[1].T) - sum(a[1].T)))); };
  roll(root);
  return {root, m};
}
let OT = null, OTG = null, OTC = null;
const basisLabel = () => S.fy !== 'FY28' ? 'MIS basis' : S.basis === 'cons' ? 'Consolidated · group share' : 'Gross operating · 100%';
const ownerO = n => { if (n.gap) return ''; if (n.lv === 0) return D.org.ceo; if (n.lv === 1 || n.lv === 2) return D.bumeta[n.keys[0]]?.owner || ''; const o = n.keys[2]; return o && o !== '(no owner)' ? o : ''; };
const lvlName = n => n.gap ? 'Unassigned target' : ['Company', 'Division', 'Region', 'Accountable owner', 'Customer'][n.lv];

function strip() {
  const el = $('#strip'), scope = S.dept === 'all' ? 'All divisions' : S.dept;
  if (S.fy === 'FY28') {
    const ds = D.depts.filter(d => S.dept === 'all' || d === S.dept), st = ds.map(deptStatus), sub = st.filter(x => x[0] === 'Submitted' || x[0] === 'Approved').length, ap = st.filter(x => x[0] === 'Approved').length;
    const now = new Date(); now.setHours(0, 0, 0, 0); const t = s => new Date(s + 'T00:00:00').getTime(); const a = t(aopMs()[0][0]), b = t(aopMs().at(-1)[0]);
    const nx = aopMs().find(x => t(x[0]) >= now.getTime()), dd_ = nx ? Math.round((t(nx[0]) - now) / 864e5) : null, prog = Math.max(0, Math.min(1, (now - a) / (b - a)));
    el.innerHTML = `<div><span class="k">AOP FY 2027-28</span><b>${esc(scope)}</b></div>
     <div><span class="k">Division inputs</span><b>${sub} of ${ds.length} submitted · ${ap} approved</b></div>
     <div class="grow"><span class="k">Next milestone</span><b>${nx ? `${esc(nx[1])} ${dd_ === 0 ? 'today' : `in ${dd_} day${dd_ === 1 ? '' : 's'}`} · ${fmtD(nx[0])}` : 'Timeline complete'}</b>
      <div class="tl" aria-hidden="true"><i style="--w:${prog}"></i>${aopMs().map(x => `<span class="${t(x[0]) < now ? 'd' : ''}${nx && x[0] === nx[0] ? ' c' : ''}" style="left:${((t(x[0]) - a) / (b - a) * 100).toFixed(1)}%" title="${esc(x[1])} · ${fmtD(x[0])}"></span>`).join('')}</div></div>`;
  } else {
    const months = TREE.A.filter(v => v).length;
    el.innerHTML = `<div><span class="k">FY 2026-27</span><b>${esc(scope)}</b></div><div><span class="k">Months closed</span><b>${months} of 12 (Apr–${MON[months - 1] || '—'})</b></div><div class="grow"><span class="k">Source</span><b>MIS actuals; Dec–Mar latest estimate</b></div>`;
  }
}
function kpis() {
  const r = OT.root, fy28 = S.fy === 'FY28', T = ms(r.T), F = ms(r.F), A = ms(r.A);
  let GP = null, GM = null; if (fy28) { GP = T - ms(r.C); GM = T ? GP / T : null; } else if (S.dept === 'all') { const f = fy27Totals(); GP = ms(f.G); GM = ms(f.F) ? GP / ms(f.F) : null; }
  const alt = fy28 ? (S.basis === 'cons' ? `Gross operating ${inr(ms(OTG.root.T))}` : `Consolidated ${inr(ms(OTC.root.T))}`) : 'Projections budget, MIS';
  const pill = (v, good) => `<span class="pill ${good ? 'ok' : 'bad'}">${good ? '▲' : '▼'} ${Math.abs(v * 100).toFixed(1)}%</span>`;
  const cards = fy28 ? [
    ['FY28 revenue target', cnum(T, 'inr', 'kT' + S.basis), `<span class="mut">${alt}</span>`, 'explorer'],
    ['Latest forecast', cnum(F, 'inr', 'kF' + S.basis), T ? `${pill(F / T - 1, F >= T)} <span class="mut">vs target · ${inr(F - T)}</span>` : '', 'forecasts'],
    ['Gross profit', cnum(GP, 'inr', 'kG' + S.basis), '<span class="mut">on target revenue, after sourcing cost</span>', 'review:scen'],
    ['Gross margin', cnum(GM, 'pct', 'kM' + S.basis), GM != null ? `<span class="mut">${GM >= D.org.gmGuide ? 'Above' : 'Below'} the ${pct(D.org.gmGuide, 0)} margin guide</span>` : '', 'review:var']] : [
    ['FY27 revenue budget', cnum(T, 'inr', 'kT27'), `<span class="mut">${alt}</span>`, 'explorer'],
    ['Latest estimate', cnum(F, 'inr', 'kF27'), T ? `${pill(F / T - 1, F >= T)} <span class="mut">vs budget · actual to date ${inr(A, 1)}</span>` : '', 'forecasts'],
    ['Gross profit', cnum(GP, 'inr', 'kG27'), GP == null ? '<span class="mut">group level only in the MIS</span>' : '<span class="mut">actual + estimate</span>', 'forecasts'],
    ['Gross margin', cnum(GM, 'pct', 'kM27'), GM != null ? `<span class="mut">PAT budget ₹${D.fy27.pat.budget} Cr · estimate ₹${D.fy27.pat.latest} Cr</span>` : '', 'forecasts']];
  $('#kpis').innerHTML = cards.map(([l, v, d, g]) => `<button class="kpi" data-go="${g}"><span class="l">${l}</span><span class="v">${v}</span><span class="d">${d}</span></button>`).join('');
}
function alloc() {
  const el = $('#allocCard');
  if (S.fy !== 'FY28') { const r = OT.root, T = ms(r.T), A = ms(r.A), F = ms(r.F), p = T ? A / T : 0;
    el.innerHTML = `<div class="hd"><h2>Achievement</h2><span class="mut sm">actual invoiced vs budget</span></div>
     <div class="abar" role="img" aria-label="${pct(p, 0)} of budget achieved"><i class="go" style="--w:${Math.min(1, p)}"></i></div>
     <div class="anum"><div><span class="k">Achieved</span><b>${cnum(A, 'inr', 'aA27')}</b><span class="mut sm">${pct(p, 0)}</span></div><div><span class="k">Remaining to budget</span><b>${cnum(T - A, 'inr', 'aR27')}</b></div><div><span class="k">Latest estimate</span><b>${inr(F)}</b><span class="mut sm">${pct(T ? F / T : null, 0)} of budget</span></div></div>`; return; }
  const g = OTG.root, c = OTC.root, Tg = ms(g.T), Lg = ms(g.L), Tc = ms(c.T), Lc = ms(c.L);
  const minority = D.depts.filter(d => S.dept === 'all' || d === S.dept).reduce((a, d) => { const n = OTG.m['o:' + d]; return a + (n ? ms(n.T) * (1 - shareOf(d)) : 0); }, 0);
  const modelCons = S.dept === 'all' ? ms(TREE.T) : null; // the model tree's own consolidation line, an independent path
  const ok1 = Math.abs(Tg - minority - Tc) < 1, ok2 = modelCons == null || Math.abs(modelCons - Tc) < 1;
  const cur = S.basis === 'cons' ? [Tc, Lc] : [Tg, Lg], p = cur[0] ? cur[1] / cur[0] : 0;
  el.innerHTML = `<div class="hd"><h2>Allocation</h2><span class="mut sm">target backed by an owner and a named customer</span></div>
   <div class="abar" role="img" aria-label="${pct(p, 0)} allocated"><i class="go" style="--w:${Math.min(1, p)}"></i></div>
   <div class="anum"><div><span class="k">Allocated</span><b>${cnum(cur[1], 'inr', 'aL' + S.basis)}</b><span class="mut sm">${pct(p, 1)}</span></div><div><span class="k">Remaining gap</span><b class="gapv">${cnum(cur[0] - cur[1], 'inr', 'aG' + S.basis)}</b><span class="mut sm">${pct(1 - p, 1)}</span></div></div>
   <table class="rec"><thead><tr><th></th><th class="n${S.basis === 'gross' ? ' on' : ''}">Gross operating<br><span>100%</span></th><th class="n${S.basis === 'cons' ? ' on' : ''}">Consolidated<br><span>group share</span></th></tr></thead><tbody>
    <tr><td>Revenue target</td><td class="n">${inr(Tg)}</td><td class="n">${inr(Tc)}</td></tr>
    <tr><td>Allocated</td><td class="n">${inr(Lg)}</td><td class="n">${inr(Lc)}</td></tr>
    <tr><td>Of which confirmed</td><td class="n">${inr(confirmedTotal('gross'))}</td><td class="n">${inr(confirmedTotal('cons'))}</td></tr>
    <tr><td>Remaining gap</td><td class="n">${inr(Tg - Lg)}</td><td class="n">${inr(Tc - Lc)}</td></tr>
    <tr><td>Completion</td><td class="n">${pct(Tg ? Lg / Tg : null)}</td><td class="n">${pct(Tc ? Lc / Tc : null)}</td></tr></tbody></table>
   <p class="recn ${ok1 && ok2 ? '' : 'bad'}">${ok1 && ok2 ? '✓' : '✕'} Gross ${inr(Tg)} − minority share ${inr(minority)} (${pct(1 - D.consol, 0)} of ${esc(jvNames())}) = consolidated ${inr(Tc)}${modelCons != null ? (ok2 ? ', matching the model’s consolidation line' : ` — model shows ${inr(modelCons)}`) : ''}.</p>`;
}
function exceptions() {
  const out = [], fy28 = S.fy === 'FY28';
  if (fy28) {
    for (const n of OT.root.kids.values()) { const d = n.name, T = ms(n.T), L = ms(n.L), F = ms(n.F), gapNode = [...n.kids.values()].find(k => k.gap), gapT = gapNode ? ms(gapNode.T) : 0;
      const st = deptStatus(d), due = dueOf(d), days = dayDiff(due), own = D.bumeta[d]?.owner || 'no owner';
      if (st[0] === 'Awaiting input' || st[0] === 'Changes requested') { const late = days < 0;
        out.push({s: (late ? 2.2 : days <= 7 ? 1.5 : 1) * Math.max(T - L, 1e6), kind: late ? 'Overdue submission' : 'Missing input', tone: late ? 'bad' : 'warn',
          title: `${d}: ${st[0] === 'Changes requested' ? 'changes requested, not resubmitted' : 'no budget input submitted'}`, amt: T - L,
          det: `${own} · due ${fmtD(due)}${late ? ` · ${-days} day${days === -1 ? '' : 's'} late` : ` · ${days} day${days === 1 ? '' : 's'} left`} · ${pct(T ? L / T : 0, 0)} allocated`, go: n.id}); }
      else if (T - L > 1e7) out.push({s: T - L, kind: 'Unallocated target', tone: 'warn', title: `${d}: ${inr(T - L, 1)} not yet with a named customer`, amt: T - L, det: `${own} · ${pct(T ? L / T : 0, 0)} allocated`, go: n.id});
      const base_ = T - gapT; if (base_ > 0 && Math.abs(F - base_) / base_ > .05 && Math.abs(F - base_) > 1e7)
        out.push({s: 1.2 * Math.abs(F - base_), kind: 'Forecast gap', tone: 'bad', title: `${d}: working forecast ${pct(F / base_ - 1, 0)} vs planned lines`, amt: F - base_, det: `Forecast ${inr(F)} vs ${inr(base_)} planned`, go: n.id});
    }
    for (const [uid, s] of Object.entries(LIVE.subs)) if (s.status === 'Submitted') { const age = Math.floor((Date.now() - new Date(s.updatedAt || Date.now())) / 864e5), v = sum((s.rows || []).map(a => a[6] * a[7]));
      out.push({s: (age > 2 ? 2e13 : 1e13) + v, kind: age > 2 ? 'Approval overdue' : 'Awaiting your approval', tone: age > 2 ? 'bad' : 'acc', title: `${s.dept || ''}: ${esc0(s.owner || nm(uid))} submitted ${(s.rows || []).length} rows`, amt: v, det: `Submitted ${when(s.updatedAt)}${age > 2 ? ` · ${age} days waiting` : ''}`, go: 'review:subs'}); }
    if (S.dept === 'all') { const t = totalsFY28(); if (D.profitTarget - t.np > 0) out.push({s: .6 * (D.profitTarget - t.np), kind: 'Profit gap', tone: 'warn', title: `Net profit ${inr(t.np, 1)} vs group target ${inr(D.profitTarget, 1)}`, amt: t.np - D.profitTarget, det: 'Gross profit less BU overhead, on the consolidated basis', go: 'review:scen'});
      for (const x of (D.issues || [])) out.push({s: x.amt * (x.weight || .7), kind: x.kind, tone: 'warn', title: x.title, amt: x.amt, det: x.det, go: x.go}); }
  } else {
    for (const n of OT.root.kids.values()) { const T = ms(n.T), F = ms(n.F); if (T - F > 1e6) out.push({s: T - F, kind: 'Forecast gap', tone: 'bad', title: `${n.name}: estimate ${pct(F / T - 1, 0)} vs budget`, amt: F - T, det: `Estimate ${inr(F)} vs budget ${inr(T)}`, go: n.id}); }
    out.push({s: (D.fy27.pat.budget - D.fy27.pat.latest) * 1e7, kind: 'Profit gap', tone: 'bad', title: `PAT ₹${D.fy27.pat.latest} Cr vs ₹${D.fy27.pat.budget} Cr budget`, amt: (D.fy27.pat.latest - D.fy27.pat.budget) * 1e7, det: `Sourcing US$${D.fy27.loads.costLatest.toFixed(0)} vs US$${D.fy27.loads.costBudget}/Mcf`, go: 'forecasts'});
  }
  out.sort((a, b) => b.s - a.s); const all = S.exAll, list = all ? out : out.slice(0, 5);
  $('#exSub').textContent = `${out.length} open · ranked by ₹ at stake and urgency`;
  $('#exList').innerHTML = list.map((x, i) => `<li><span class="rk">${i + 1}</span><div class="ext"><div><span class="tag ${x.tone}">${esc(x.kind)}</span> <b>${esc(x.title)}</b></div><div class="mut sm">${esc(x.det)}</div></div><span class="exa ${x.amt < 0 ? 'bad' : ''}">${inr(Math.abs(x.amt), 1)}</span><button class="btn sm" data-exgo="${esc(x.go)}">Open</button></li>`).join('') || '<li class="mut">Nothing needs attention.</li>';
  $('#exMore').style.display = out.length > 5 ? '' : 'none'; $('#exMore').textContent = all ? 'Show top 5' : `Show all ${out.length}`;
}

function ovLine(id, per, seriesMode, src) {
  const c = chart(id); if (!c) return; const r = src || TREE; const k = mask(); const L = perLabels(per);
  const ser = [];
  const lineS = (name, arr, color, dash, area) => ({name, type: 'line', smooth: .3, symbol: 'circle', symbolSize: 6, showSymbol: per !== 'm', data: periodize(arr, per), lineStyle: {width: 2.4, color, type: dash ? 'dashed' : 'solid'}, itemStyle: {color, borderColor: '#fff', borderWidth: 1.5}, emphasis: {focus: 'series'}, animationDuration: RM ? 0 : 500, animationDurationUpdate: RM ? 0 : 350, animationEasing: 'cubicOut', ...(area ? {areaStyle: {color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{offset: 0, color: color + '33'}, {offset: 1, color: color + '00'}])}} : {})});
  if (seriesMode === 'div') { [...r.kids.values()].filter(n => !n.ua && n.name !== CONSOL).forEach((n, i) => ser.push(lineS(n.name, S.fy === 'FY28' ? n.T : n.F, PAL[i % PAL.length]))); }
  else { ser.push(lineS(S.fy === 'FY28' ? 'Target' : 'Budget', r.T, '#12223d', false, true)); ser.push(lineS(S.fy === 'FY28' ? 'Latest forecast' : 'Actual + estimate', r.F, '#5fa8a0', true));
    const loaded = actualMonths();
    if (S.fy === 'FY27' || loaded.size) ser.push(lineS('Actual',
      r.A.map((v, i) => (S.fy === 'FY27' ? i < 8 : loaded.has(i)) ? v : null), '#0f766e', false, false)); }
  const marks = per === 'm' && k.some(x => !x) ? [{xAxis: L[k.indexOf(1)]}, {xAxis: L[k.lastIndexOf(1)]}] : null;
  if (marks && ser[0]) ser[0].markArea = {itemStyle: {color: 'rgba(15,118,110,.07)'}, data: [marks]};
  c.setOption({...base(), legend: {top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 4, textStyle: {fontSize: 12}}, xAxis: {type: 'category', data: L, axisLabel: {color: '#6b778c', fontSize: 11}, axisLine: {lineStyle: {color: '#e3e7ee'}}}, yAxis: axCr, series: ser}, true);
  c.off('click'); c.on('click', p => { if (per === 'm') { S.m = String(p.dataIndex); S.q = 'all'; } else if (per === 'q') { S.q = String(p.dataIndex); S.m = 'all'; } refresh(); });
}
function ovDiv() {
  const c = chart('chDiv'); if (!c) return; const divs = [...TREE.kids.values()].filter(n => !n.ua && n.name !== CONSOL);
  const prods = [...new Set(divs.flatMap(d => [...d.kids.values()].map(p => p.name)))];
  const val = (d, p) => { const n = [...d.kids.values()].find(x => x.name === p); return n ? ms(S.fy === 'FY28' ? n.T : n.F) : 0; };
  c.setOption({...base(), tooltip: {...base().tooltip, trigger: 'item', formatter: p => `${esc(p.name)}<br>${esc(p.seriesName)}: <b>${inr(p.value)}</b>`}, grid: {left: 8, right: 16, top: 8, bottom: 8, containLabel: true},
    xAxis: {...axCr}, yAxis: {type: 'category', data: divs.map(d => d.name), inverse: true, axisLabel: {color: '#3d4b63', fontSize: 11.5, width: 150, overflow: 'truncate'}},
    series: prods.map((p, i) => ({name: p, type: 'bar', stack: 'a', barWidth: 16, data: divs.map(d => val(d, p)), itemStyle: {color: p.startsWith('Unalloc') || p.startsWith('Not split') ? '#e7a7a0' : PAL[i % PAL.length]}, emphasis: {focus: 'series'}}))}, true);
  c.off('click'); c.on('click', p => { const d = divs[p.dataIndex]; const pn = [...d.kids.values()].find(x => x.name === p.seriesName); openNode(pn ? pn.id : d.id); });
}
function owners() { const m = {}; const visit = n => { if (n.lv === 4 && !n.ua) { const o = n.name === '(no owner)' ? 'No owner' : n.name; m[o] = m[o] || {T: 0, A: 0, F: 0}; m[o].T += ms(n.T); m[o].A += ms(n.A); m[o].F += ms(n.F); } else for (const k of n.kids.values()) visit(k); };
  visit(TREE); return Object.entries(m).sort((a, b) => (b[1].T || b[1].A) - (a[1].T || a[1].A)); }
function ovOwn() {
  const c = chart('chOwn'); if (!c) return; const o = owners().slice(0, 14);
  const fy28 = S.fy === 'FY28';
  $('#ownTitle').textContent = fy28 ? 'Target vs working forecast by owner' : 'Actual revenue by owner (FY27 customer detail)';
  $('#ownSub').textContent = fy28 ? (actualMonths().size ? 'Finance actuals are available in the Overview for loaded periods' : 'FY28 actuals not loaded') : 'FY27 had no owner-level targets in the source files';
  const s = fy28 ? [{name: 'Target', data: o.map(x => x[1].T), color: '#12223d'}, {name: 'Working forecast', data: o.map(x => x[1].F), color: '#5fa8a0'}] : [{name: 'Actual', data: o.map(x => x[1].A), color: '#0f766e'}];
  c.setOption({...base(), legend: {top: 0, left: 0, itemWidth: 12, itemHeight: 8, textStyle: {fontSize: 12}}, grid: {left: 8, right: 20, top: 30, bottom: 8, containLabel: true}, xAxis: axCr,
    yAxis: {type: 'category', inverse: true, data: o.map(x => x[0]), axisLabel: {fontSize: 11.5, color: '#3d4b63', formatter: v => v === 'No owner' ? '{r|No owner}' : v, rich: {r: {color: '#b91c1c', fontWeight: 600}}}},
    series: s.map(x => ({name: x.name, type: 'bar', barGap: '20%', barMaxWidth: 10, data: x.data.map((v, i) => ({value: v, itemStyle: {color: o[i][0] === 'No owner' && x.name === 'Target' ? '#d9776c' : x.color}}))})), color: s.map(x => x.color)}, true);
  c.off('click'); c.on('click', p => { S.search = o[p.dataIndex][0] === 'No owner' ? '(no owner)' : o[p.dataIndex][0]; $('#q').value = S.search; go('explorer'); });
}
function totalsFY28() { const r = TREE; const rev = sum(r.T), gp = rev - sum(r.cT); let oh = 0;
  for (const [d, m] of Object.entries(D.bumeta)) if (S.dept === 'all' || S.dept === d) oh += (m.overhead || 0) * ((m.consol ?? 1) < 1 ? LIVE_CONSOL() : 1);
  return {rev, gp, np: gp - oh, oh}; }
// ---- budget tree on the overview ----
let OT_PREV = new Set();
function otVisible() {
  const q = (S.otq || '').trim().toLowerCase(), out = [];
  const match = n => !q || n.name.toLowerCase().includes(q) || ownerO(n).toLowerCase().includes(q);
  const has = n => match(n) || [...n.kids.values()].some(has);
  const isOpen = n => q ? (n.kids.size ? true : !!S.ot[n.id]) : (S.ot[n.id] ?? n.lv < S.depth);
  const walk = (n, d) => { if (q && !has(n)) return; out.push([n, d]);
    if (!isOpen(n)) return; if (n.kids.size) for (const k of n.kids.values()) walk(k, d + 1); else if (n.lv > 0) out.push([{mo: true, p: n, id: n.id + '›mo'}, d + 1]); };
  walk(OT.root, 0); return out;
}
function otRender() {
  const fy28 = S.fy === 'FY28', rows = otVisible(), now = new Set(rows.map(([n]) => n.id)), k = mask();
  const H = fy28 ? ['Target', 'Allocated', 'Remaining gap', 'Completion'] : ['Budget', 'Actual', 'Remaining', 'Achieved'];
  const h = [`<thead><tr><th>Budget line</th><th>Accountable owner</th>${H.map(x => `<th class="n">${x}</th>`).join('')}</tr></thead><tbody>`];
  for (const [n, d] of rows) { const fresh = OT_PREV.size && !OT_PREV.has(n.id) ? ' in' : '';
    if (n.mo) { const p = n.p, sec = fy28 ? p.L : p.A, yy = fy28 ? ['27', '28'] : ['26', '27'];
      h.push(`<tr class="mo${fresh}"><td colspan="6" style="padding-left:${34 + d * 20}px"><div class="mgrid">${MON.map((m, i) => `<div class="${k[i] ? '' : 'off'}"><span>${m}-${i < 9 ? yy[0] : yy[1]}</span><b>${inr(p.T[i], 1)}</b><em>${fy28 ? (p.T[i] ? pct(sec[i] / p.T[i], 0) + ' alloc.' : '—') : (sec[i] ? inr(sec[i], 1) + ' act.' : '—')}</em></div>`).join('')}</div></td></tr>`); continue; }
    const T = ms(n.T), X = ms(fy28 ? n.L : n.A), gap = T - X, p = T > 0 ? X / T : null, can = n.kids.size || n.lv > 0, open = (S.otq || '').trim() ? (n.kids.size ? true : !!S.ot[n.id]) : (S.ot[n.id] ?? n.lv < S.depth);
    const own = ownerO(n), tone = p == null ? '' : p >= .8 ? 'g' : p >= .4 ? 'a' : 'r';
    h.push(`<tr class="l${n.lv}${n.gap ? ' gap' : ''}${S.od === n.id ? ' sel' : ''}${fresh}" data-od="${esc(n.id)}"><td style="padding-left:${8 + d * 20}px"><span class="nmw">${can ? `<button class="tw${open ? ' o' : ''}" data-ot="${esc(n.id)}" aria-expanded="${open}" aria-label="${open ? 'Collapse' : 'Expand'} ${esc(n.name)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4"/></svg></button>` : '<span class="tw0"></span>'}<span class="nmt">${esc(n.lv === 0 ? (S.dept === 'all' ? D.org.name : S.dept) : n.name)}</span></span></td>
      <td>${own ? esc(own) : n.gap ? '<span class="tag bad">Unassigned</span>' : n.lv >= 2 && n.lv <= 4 && n.lv !== 2 ? '<span class="tag bad">No owner</span>' : '<span class="mut">—</span>'}</td>
      <td class="n">${inr(T)}</td><td class="n">${X ? inr(X) : '<span class="mut">—</span>'}</td><td class="n ${gap > 1e5 ? 'gapv' : ''}">${Math.abs(gap) > 1e3 ? inr(gap) : '<span class="mut">—</span>'}</td>
      <td class="n"><span class="cp ${tone}"><i style="--w:${Math.max(0, Math.min(1, p || 0))}"></i></span>${p == null ? '—' : pct(p, 0)}</td></tr>`); }
  let foot = '';
  if (fy28 && S.dept === 'all') { const g = ms(OTG.root.T), c = ms(OTC.root.T);
    foot = S.basis === 'gross' ? `<tfoot><tr><td colspan="2">Less minority share (${pct(1 - D.consol, 0)} of ${esc(jvNames())})</td><td class="n">${inr(c - g)}</td><td colspan="3"></td></tr><tr class="tot"><td colspan="2">Consolidated group target</td><td class="n">${inr(c)}</td><td colspan="3"></td></tr></tfoot>`
      : `<tfoot><tr><td colspan="6" class="mut sm">Consolidated basis: ${esc(jvNames())} lines are counted at the group’s ${pct(LIVE_CONSOL(), 0)} share. Gross operating total ${inr(g)}.</td></tr></tfoot>`; }
  $('#otree').innerHTML = h.join('') + '</tbody>' + foot; OT_PREV = now;
  $('#otSub').textContent = `${basisLabel()} · every parent equals the sum of its children · click a row for details`;
  $$('#depthSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === S.depth));
}
function otPath(n) { const out = []; let ks = n.keys; for (let i = 0; i <= ks.length; i++) { const id = 'o:' + ks.slice(0, i).join('›'); if (OT.m[id]) out.push(OT.m[id]); } return out; }
function drawer(id) {
  const el = $('#drawer'), n = id && OT?.m[id];
  if (!n) { el.classList.remove('on'); el.setAttribute('aria-hidden', 'true'); return; }
  const fy28 = S.fy === 'FY28', T = ms(n.T), X = ms(fy28 ? n.L : n.A), F = ms(n.F), own = ownerO(n), d = n.keys[0];
  const meta = n.lv === 1 ? D.bumeta[d] : null, st = d && fy28 ? deptStatus(d) : null;
  const lids = new Set(); if (n.lv >= 1) Object.values(IDX).forEach(x => { if (x.lv === 5 && x.path[0] === d && (n.lv < 2 || x.path[2] === n.keys[1]) && (n.lv < 3 || x.path[3] === n.keys[2]) && (n.lv < 4 || x.path[4] === n.keys[3])) x.lids.forEach(l => lids.add(l)); });
  const lines = n.lv === 4 ? [...lids].map(l => D.lines[l]).filter(Boolean) : [];
  const flags = [...(meta?.flags || []), ...lines.flatMap(l => l.flags || [])];
  const deal = n.lv === 5 && !n.ua ? commercialStatuses.get(n.path.join('|')) : '';
  if (deal) flags.unshift('Commercial status: ' + deal);
 if (!own && !n.gap && n.lv >= 3) flags.push('No accountable owner'); if (n.gap) flags.push('Target with no region, owner or customer yet');
  const kids = [...n.kids.values()].slice(0, 8), kidsSum = sum([...n.kids.values()].map(x => ms(x.T))), rec = !n.kids.size || Math.abs(kidsSum - T) < 1;
  const exId = n.lv === 0 ? 'root' : n.lv === 1 ? d : (Object.values(IDX).find(x => x.lv === (n.lv === 2 ? 3 : n.lv === 3 ? 4 : 5) && x.path[0] === d && x.path[2] === n.keys[1] && (n.lv < 3 || x.path[3] === n.keys[2]) && (n.lv < 4 || x.path[4] === n.keys[3]))?.id || d);
  el.innerHTML = `<div class="dh"><div><div class="crumb">${otPath(n).map(x => esc(x.lv === 0 ? 'Company' : x.name)).join(' <i>›</i> ')}</div><h2>${esc(n.lv === 0 ? D.org.name : n.name)}</h2><span class="mut sm">${esc(lvlName(n))} · ${esc(basisLabel())}</span></div><button class="btn sm" id="dClose" aria-label="Close details">✕</button></div>
   <div class="dm">${(fy28 ? [['Target', T], ['Allocated', X], ['Remaining gap', T - X], ['Completion', T ? X / T : null, 'pct']] : [['Budget', T], ['Actual', X], ['Remaining', T - X], ['Achieved', T ? X / T : null, 'pct']]).map(([l, v, f]) => `<div><span>${l}</span><b>${f ? pct(v, 0) : inr(v)}</b></div>`).join('')}</div>
   <dl class="kv"><dt>Accountable owner</dt><dd>${esc(own || '—')}</dd>${meta?.contributors?.length ? `<dt>Contributors</dt><dd>${esc(meta.contributors.join(', '))}</dd>` : ''}${st ? `<dt>Input status</dt><dd><span class="tag ${st[1]}">${esc(st[0])}</span> · due ${fmtD(dueOf(d))}</dd>` : ''}
    <dt>${fy28 ? 'Latest forecast' : 'Latest estimate'}</dt><dd>${inr(F)}</dd>${fy28 ? `<dt>Gross profit (target)</dt><dd>${inr(T - ms(n.C))} · ${pct(T ? (T - ms(n.C)) / T : null)}</dd>` : ''}<dt>Reconciles</dt><dd class="${rec ? 'ok' : 'bad'}">${rec ? '✓ equals the sum of its lines' : '✕ ' + inr(T - kidsSum)}</dd></dl>
   <div class="ch" id="chDrawer" style="height:180px"></div>
   ${kids.length ? `<h3>Largest lines</h3><ul class="dk">${kids.map(x => { const t = ms(x.T), v = ms(fy28 ? x.L : x.A), p = t ? v / t : 0; return `<li><button data-od="${esc(x.id)}">${esc(x.name)}</button><span class="cp ${p >= .8 ? 'g' : p >= .4 ? 'a' : 'r'}"><i style="--w:${Math.min(1, p)}"></i></span><b>${inr(t, 1)}</b></li>`; }).join('')}</ul>` : ''}
   ${lines.length ? `<h3>Evidence</h3>${lines.slice(0, 3).map(l => `<p class="sm">${esc(l.status || '—')}${l.evidence ? ' · ' + esc(l.evidence) : ''}</p>`).join('')}` : ''}
   ${meta ? `<p class="sm"><b>Assumptions.</b> ${esc(meta.assumptions || '—')}</p>` : ''}
   ${flags.length ? `<h3>Flags</h3><ul class="flags">${[...new Set(flags)].slice(0, 8).map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
   <div class="da"><button class="btn sm" data-open="${esc(exId)}">Open in Budget Explorer</button>${n.lv === 1 && fy28 ? `<button class="btn sm" data-scen="${esc(d)}">Propose a target change…</button>` : ''}</div>`;
  el.classList.add('on'); el.setAttribute('aria-hidden', 'false');
  const c0 = CH.chDrawer; if (c0) { c0.dispose(); delete CH.chDrawer; }
  const c = chart('chDrawer'); if (c) c.setOption({...base(), grid: {left: 4, right: 4, top: 24, bottom: 4, containLabel: true}, legend: {top: 0, left: 0, itemWidth: 10, itemHeight: 6, textStyle: {fontSize: 11}},
    xAxis: {type: 'category', data: MON, axisLabel: {fontSize: 10, color: '#6b778c'}, axisTick: {show: false}, axisLine: {lineStyle: {color: '#e3e7ee'}}}, yAxis: {...axCr, axisLabel: {...axCr.axisLabel, fontSize: 10}},
    series: [{name: fy28 ? 'Target' : 'Budget', type: 'bar', data: n.T, itemStyle: {color: '#12223d', borderRadius: [2, 2, 0, 0]}, barMaxWidth: 9}, {name: fy28 ? 'Allocated' : 'Actual', type: 'bar', data: fy28 ? n.L : n.A, itemStyle: {color: '#14b8a6', borderRadius: [2, 2, 0, 0]}, barMaxWidth: 9}]});
}
function overview() {
  const fy28 = S.fy === 'FY28';
  $('#ovTitle').textContent = fy28 ? 'FY 2027-28 overview' : 'FY 2026-27 overview';
  $('#ovSub').textContent = (S.dept === 'all' ? 'All divisions' : S.dept) + ' · ' + (S.m !== 'all' ? MON[+S.m] : S.q !== 'all' ? 'Q' + (+S.q + 1) : 'Full year') + ' · ' + basisLabel();
  $('#basisSeg').style.display = fy28 ? '' : 'none'; $$('#basisSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === S.basis));
  const lt = $('#liveTag'); if (lt) lt.innerHTML = ENV.db ? (window.claude?.privateBudget ? '<i></i>Private portal' : '<i class="off"></i>Local demo · sample data') : '<i class="off"></i>Preview · not connected';
  if (fy28) { OTG = otree('gross'); OTC = otree('cons'); OT = S.basis === 'cons' ? OTC : OTG; } else { OT = OTG = OTC = otree('gross'); }
  strip(); kpis(); alloc(); exceptions(); ovChart(); otRender(); drawer(S.od);
  $$('#ov [data-num]').forEach(countUp); requestAnimationFrame(() => $$('#ov .abar i, #ov .tl i').forEach(b => b.classList.add('go')));
}
function ovChart() { const r = OT?.root; if (!r) return; const fy28 = S.fy === 'FY28';
  $('#lnSub').textContent = basisLabel() + (fy28 ? (actualMonths().size ? ' · Finance actuals for loaded periods' : ' · FY28 actuals not loaded') : ' · actuals Apr–Nov, estimate Dec–Mar') + ' · click a point to filter';
  ovLine('chLine', S.per, null, r); }

// ---------------- explorer ----------------
function visibleRows() {
  const out = []; const q = S.search.trim().toLowerCase();
  const match = n => !q || n.name.toLowerCase().includes(q) || (ownerOf(n) || '').toLowerCase().includes(q);
  const hasMatch = n => match(n) || [...n.kids.values()].some(hasMatch);
  const walk = (n, d) => { if (q && !hasMatch(n)) return; out.push([n, d]);
    const open = q ? true : S.open[n.id] || n.lv === 0;
    if (open) { if (n.lv === 5 && !n.ua) MON.forEach((m, i) => { if (mask()[i]) out.push([{mo: i, parent: n, id: n.id + '›m' + i}, d + 1]); }); else for (const k of n.kids.values()) walk(k, d + 1); } };
  walk(TREE, 0); return out;
}
let lastRows = new Set();
function explorer() {
  const sel = S.sel && IDX[S.sel] ? IDX[S.sel] : null;
  const br = new Set(); if (sel) { let p = sel; while (p) { br.add(p.id); p = p.parent; } const dn = n => { br.add(n.id); for (const k of n.kids.values()) dn(k); }; dn(sel); }
  const vr = visibleRows(); const now = new Set(vr.map(([n]) => n.id)); const RT = ms(TREE.T) || 1;
  const fy28 = S.fy === 'FY28';
  const h = [`<thead><tr><th style="min-width:300px">Budget line</th><th class="n">Target</th><th class="n">Actual</th><th class="n">Forecast</th><th class="n">Achievement</th><th>Owner</th><th class="n">Remaining gap</th><th class="n">% of company</th></tr></thead><tbody>`];
  for (const [n, d] of vr) {
    const isNew = !lastRows.has(n.id) && lastRows.size ? ' new' : '';
    if (n.mo != null) { const p = n.parent, i = n.mo; const T = p.T[i], A = p.A[i], F = p.F[i];
      h.push(`<tr class="mo${isNew}${br.has(p.id) ? ' br' : ''}"><td style="padding-left:${14 + d * 18}px">${MON[i]}-${fy28 ? (i < 9 ? '27' : '28') : (i < 9 ? '26' : '27')}</td><td class="n">${inr(T)}</td><td class="n">${A ? inr(A) : '—'}</td><td class="n">${inr(F)}</td><td class="n">${A && T ? pct(A / T, 0) : '—'}</td><td class="mut">${esc(ownerOf(p))}</td><td class="n">${inr(T - (A || F))}</td><td class="n mut">${pct(T / RT)}</td></tr>`); continue; }
    const T = ms(n.T), A = ms(n.A), F = ms(n.F), own = ownerOf(n), canOpen = n.kids.size || (n.lv === 5 && !n.ua);
    const ach = A && T ? A / T : null; const gap = T - (fy28 ? F : (F || A));
    h.push(`<tr class="l${n.lv}${n.ua ? ' ua' : ''}${n.id === S.sel ? ' sel' : ''}${br.has(n.id) ? ' br' : ''}${isNew}" data-id="${esc(n.id)}"><td style="padding-left:${6 + d * 18}px;white-space:nowrap">${canOpen ? `<button class="tw${S.open[n.id] || S.search || n.lv === 0 ? ' o' : ''}" data-tw="${esc(n.id)}" aria-label="Expand ${esc(n.name)}">▸</button>` : '<span style="display:inline-block;width:22px"></span>'}<button class="nm" data-sel="${esc(n.id)}">${esc(n.name)}</button></td>
      <td class="n">${inr(T)}</td><td class="n">${A ? inr(A) : '—'}</td><td class="n">${inr(F)}</td><td class="n">${ach == null ? '—' : pct(ach, 0) + `<span class="pbar"><i style="width:${Math.min(100, ach * 100)}%"></i></span>`}</td>
      <td>${own ? esc(own) : (n.lv >= 1 && n.lv <= 5 && !n.ua && n.name !== CONSOL ? '<span class="tag bad">No owner</span>' : '—')}</td><td class="n ${Math.abs(gap) > 1e5 ? (gap > 0 ? 'bad' : 'ok') : ''}">${Math.abs(gap) > 1e3 ? inr(gap) : '—'}</td><td class="n mut">${pct(T / RT)}</td></tr>`);
  }
  $('#tree').innerHTML = h.join('') + '</tbody>'; lastRows = now;
  // crumbs
  const cs = []; let p = sel; while (p) { cs.unshift(p); p = p.parent; } if (!cs.length) cs.push(TREE);
  $('#crumbs').innerHTML = cs.map((n, i) => `${i ? '<i>›</i>' : ''}<button data-sel="${esc(n.id)}">${esc(n.lv === 0 ? 'Company' : n.name)}</button>`).join('');
  panel(sel);
  if (S.exView === 'map') treemap();
}
function panel(n) {
  const el = $('#panel'), wrap = $('#exWrap');
  if (!n) { el.style.display = 'none'; wrap.classList.remove('withp'); return; }
  el.style.display = ''; wrap.classList.add('withp'); el.style.animation = 'none'; el.offsetHeight; el.style.animation = '';
  const T = ms(n.T), A = ms(n.A), F = ms(n.F), GP = T - ms(n.cT); const own = ownerOf(n);
  const kidsSum = sum([...n.kids.values()].map(k => ms(k.T))); const rec = !n.kids.size || Math.abs(kidsSum - T) < 1;
  const meta = n.lv === 1 ? D.bumeta[n.name] : null; const lines = [...n.lids].map(l => D.lines[l]).filter(Boolean);
  const flags = [...(meta?.flags || []), ...lines.flatMap(l => l.flags || [])];
  const deal = n.lv === 5 && !n.ua ? commercialStatuses.get(n.path.join('|')) : '';
  if (deal) flags.unshift('Commercial status: ' + deal);

  if (n.lv === 3 && !n.ua) flags.push('No regional head — region has no accountable owner');
  if (!own && n.lv >= 1 && n.lv <= 5 && !n.ua && n.name !== CONSOL) flags.push('No accountable owner');
  el.innerHTML = `<div class="hd"><div><div class="mut sm">${esc(levelName(n))}</div><h2>${esc(n.name)}</h2></div><button class="btn sm" id="pClose" aria-label="Close details">✕</button></div>
   <dl class="kv"><dt>Target</dt><dd>${inr(T)}</dd><dt>Actual</dt><dd>${A ? inr(A) : '—'}</dd><dt>Forecast</dt><dd>${inr(F)}</dd>
   <dt>${S.fy === 'FY28' ? 'Gross profit (target)' : 'Achievement'}</dt><dd>${S.fy === 'FY28' ? inr(GP) + ' · ' + pct(T ? GP / T : null) : pct(T ? A / T : null, 0)}</dd>
   <dt>Owner</dt><dd>${esc(own || '—')}</dd>${meta?.contributors?.length ? `<dt>Contributors</dt><dd>${esc(meta.contributors.join(', '))}</dd>` : ''}
   <dt>Children</dt><dd>${n.kids.size}</dd><dt>Reconciles</dt><dd class="${rec ? 'ok' : 'bad'}">${rec ? '✓ parent = Σ children' : '✕ ' + inr(T - kidsSum)}</dd>
   ${n.src.size ? `<dt>Source</dt><dd>${esc([...n.src].join(', '))}</dd>` : ''}</dl>
   <div class="ch" id="chPanel" style="height:170px"></div>
   ${meta ? `<p class="sm"><b>Assumptions.</b> ${esc(meta.assumptions || '—')}<br><b>Evidence.</b> ${esc(meta.evidence || '—')}<br><b>Status.</b> ${esc(meta.status || '—')}</p>` : ''}
   ${lines.length === 1 ? `<p class="sm"><b>Status.</b> ${esc(lines[0].status || '—')}<br><b>Evidence.</b> ${esc(lines[0].evidence || '—')}<br><b>Assumptions.</b> ${esc(lines[0].assumptions || '—')}${lines[0].py ? `<br><b>Previous year.</b> ${esc(lines[0].py.label)} ${inr(lines[0].py.value)}` : ''}</p>` : ''}
   ${flags.length ? `<h3 style="margin-top:8px">Flags</h3><ul class="flags">${[...new Set(flags)].slice(0, 12).map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn sm" data-scen="${esc(n.id)}">Change this target…</button>${n.kids.size ? `<button class="btn sm" data-expsub="${esc(n.id)}">Expand branch</button>` : ''}</div>`;
  const c = chart('chPanel'); if (c) { delete CH.chPanel; c.dispose(); }
  const c2 = chart('chPanel'); if (c2) c2.setOption({...base(), grid: {left: 4, right: 4, top: 22, bottom: 4, containLabel: true}, legend: {top: 0, left: 0, itemWidth: 10, itemHeight: 6, textStyle: {fontSize: 11}},
    xAxis: {type: 'category', data: MON, axisLabel: {fontSize: 10, color: '#6b778c'}}, yAxis: {...axCr, axisLabel: {...axCr.axisLabel, fontSize: 10}},
    series: [{name: 'Target', type: 'bar', data: n.T, itemStyle: {color: '#12223d'}, barMaxWidth: 8}, {name: S.fy === 'FY28' ? 'Forecast' : 'Actual', type: 'bar', data: S.fy === 'FY28' ? n.F : n.A, itemStyle: {color: '#5fa8a0'}, barMaxWidth: 8}]});
}
function treemap() {
  const c = chart('chMap'); if (!c) return;
  const conv = (n, d) => ({name: n.name, id: n.id, value: Math.max(0, ms(n.T)), itemStyle: n.ua ? {color: '#e7a7a0'} : undefined, children: d < 4 && !n.ua ? [...n.kids.values()].filter(k => ms(k.T) > 0).map(k => conv(k, d + 1)) : undefined});
  const data = [...TREE.kids.values()].filter(k => ms(k.T) > 0).map(k => conv(k, 1));
  c.setOption({animation: !RM, tooltip: {formatter: p => `${esc(p.treePathInfo.slice(1).map(x => x.name).join(' › '))}<br><b>${inr(p.value)}</b>`}, color: PAL,
    series: [{type: 'treemap', data, roam: false, nodeClick: false, breadcrumb: {show: true, bottom: 0, itemStyle: {color: '#f1f3f7', textStyle: {color: '#12223d'}}}, top: 0, left: 0, right: 0, bottom: 30,
      label: {fontSize: 12, formatter: p => `${p.name}\n${inr(p.value, 1)}`}, upperLabel: {show: true, height: 22, color: '#fff', fontSize: 12},
      levels: [{itemStyle: {borderColor: '#fff', borderWidth: 3, gapWidth: 3}}, {itemStyle: {borderColor: '#fff', borderWidth: 2, gapWidth: 2}, colorSaturation: [.35, .6]}, {itemStyle: {borderWidth: 1, gapWidth: 1, borderColorSaturation: .6}}]}]}, true);
  c.off('click'); c.on('click', p => { if (p.data?.id) { openNode(p.data.id); setExView('tree'); } });
}
function setExView(v) { S.exView = v; $$('#exView button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); $('#treeBox').style.display = v === 'tree' ? '' : 'none'; $('#mapBox').style.display = v === 'map' ? '' : 'none'; if (v === 'map') treemap(); }
function openNode(id) { const n = IDX[id] || [...Object.values(IDX)].find(x => x.path.join('›') === id || x.name === id); if (!n) { go('explorer'); return; }
  let p = n.parent; while (p) { S.open[p.id] = true; p = p.parent; } S.sel = n.id; go('explorer'); }

// ---------------- forecasts ----------------
function forecasts() {
  const f = D.fy27; const rows = Object.keys(f.budget).map(d => { const A = sum(f.actual[d] || []), Fc = sum(f.forecast[d] || []), B = f.budget[d]; return {d, B, A, LE: A + Fc, rem: B - A}; });
  const T = k => sum(rows.map(r => r[k]));
  $('#fcSub').textContent = 'FY27 from the Nov-26 MIS and projections; FY28 from the selected budget version.';
  $('#fcTable').innerHTML = `<table><thead><tr><th>Division</th><th class="n">Budget</th><th class="n">Actual Apr–Nov</th><th class="n">Actual + estimate</th><th class="n">Variance</th><th class="n">Variance %</th><th class="n">Achievement</th><th class="n">Remaining</th><th class="n">Needed / month Dec–Mar</th></tr></thead><tbody>
   ${rows.map(r => `<tr><td>${esc(r.d)}</td><td class="n">${cr(r.B)}</td><td class="n">${cr(r.A)}</td><td class="n">${cr(r.LE)}</td><td class="n ${r.LE < r.B ? 'bad' : 'ok'}">${cr(r.LE - r.B)}</td><td class="n">${pct((r.LE - r.B) / r.B)}</td><td class="n">${pct(r.LE / r.B, 0)}</td><td class="n">${cr(r.rem)}</td><td class="n">${cr(r.rem / 4)}</td></tr>`).join('')}
   <tr style="font-weight:700"><td>Group</td><td class="n">${cr(T('B'))}</td><td class="n">${cr(T('A'))}</td><td class="n">${cr(T('LE'))}</td><td class="n bad">${cr(T('LE') - T('B'))}</td><td class="n">${pct((T('LE') - T('B')) / T('B'))}</td><td class="n">${pct(T('LE') / T('B'), 0)}</td><td class="n">${cr(T('rem'))}</td><td class="n">${cr(T('rem') / 4)}</td></tr></tbody></table>
   <p class="sm mut" style="margin:8px 2px 0">${esc(f.note)} Loads ${f.loads.budget} budgeted vs ${f.loads.latest.toFixed(0)} latest; ASP US$${f.loads.aspBudget} → ${f.loads.aspLatest.toFixed(0)}; sourcing US$${f.loads.costBudget} → ${f.loads.costLatest.toFixed(0)}/Mcf; PAT ₹${f.pat.budget} → ₹${f.pat.latest} Cr.</p>`;
  // waterfall FY27 LE -> FY28 target (approved version, all divisions)
  const keep = {fy: S.fy, dept: S.dept}; S.fy = 'FY28'; S.dept = 'all'; const t28 = build(); S.fy = keep.fy; S.dept = keep.dept;
  const le27 = {}; rows.forEach(r => le27[r.d] = r.LE);
  const steps = [...t28.kids.values()].map(n => [n.name, sum(n.T) - (le27[n.name] || 0), n.id]);
  const start = sum(Object.values(le27)), end = sum(t28.T);
  let run = start; const cats = ['FY27 estimate', ...steps.map(s => s[0]), 'FY28 target'], baseA = [0], up = [start], dn = [0];
  steps.forEach(([, d]) => { if (d >= 0) { baseA.push(run); up.push(d); dn.push(0); run += d; } else { run += d; baseA.push(run); up.push(0); dn.push(-d); } });
  baseA.push(0); up.push(end); dn.push(0);
  const c = chart('chWater'); if (c) { c.setOption({...base(), tooltip: {...base().tooltip, formatter: ps => { const i = ps[0].dataIndex; const v = i === 0 ? start : i === cats.length - 1 ? end : steps[i - 1][1]; return `${esc(cats[i])}<br><b>${inr(v)}</b>`; }},
    grid: {left: 8, right: 12, top: 16, bottom: 8, containLabel: true}, xAxis: {type: 'category', data: cats.map(x => x.replace(' (', '\n(')), axisLabel: {interval: 0, rotate: 30, fontSize: 10.5, color: '#3d4b63', width: 110, overflow: 'truncate'}}, yAxis: axCr,
    series: [{type: 'bar', stack: 'w', data: baseA, itemStyle: {color: 'transparent'}, tooltip: {show: false}, silent: true},
      {type: 'bar', stack: 'w', name: 'Increase', data: up.map((v, i) => ({value: v, itemStyle: {color: i === 0 || i === cats.length - 1 ? '#12223d' : '#0f766e'}})), barMaxWidth: 36},
      {type: 'bar', stack: 'w', name: 'Decrease', data: dn, itemStyle: {color: '#b91c1c'}, barMaxWidth: 36}]}, true);
    c.off('click'); c.on('click', p => { const s = steps[p.dataIndex - 1]; if (s) { S.fy = 'FY28'; FILTERS.forEach(f => f()); refresh(); openNode(s[2]); } }); }
  // region x product (FY28)
  const reg = {}; const prods = new Set(); const vis = n => { if (n.lv === 3 && !n.ua) { const p = n.path[1]; prods.add(p); reg[n.name] = reg[n.name] || {}; reg[n.name][p] = (reg[n.name][p] || 0) + ms(n.T); } for (const k of n.kids.values()) vis(k); }; vis(t28);
  const rn = Object.keys(reg).sort((a, b) => sum(Object.values(reg[b])) - sum(Object.values(reg[a])));
  const c2 = chart('chReg'); if (c2) { c2.setOption({...base(), tooltip: {...base().tooltip, trigger: 'item', formatter: p => `${esc(p.name)} · ${esc(p.seriesName)}<br><b>${inr(p.value)}</b>`}, legend: {top: 0, left: 0, type: 'scroll', textStyle: {fontSize: 11}},
    grid: {left: 8, right: 12, top: 36, bottom: 8, containLabel: true}, xAxis: {type: 'category', data: rn, axisLabel: {fontSize: 11, interval: 0, rotate: 20}}, yAxis: axCr,
    series: [...prods].map((p, i) => ({name: p, type: 'bar', stack: 'r', data: rn.map(r => reg[r][p] || 0), itemStyle: {color: PAL[i % PAL.length]}, barMaxWidth: 40}))}, true);
    c2.off('click'); c2.on('click', p => { S.search = p.name; $('#q').value = p.name; S.fy = 'FY28'; FILTERS.forEach(f => f()); refresh(); go('explorer'); }); }
  ovLine('chTrend', S.per2, 'div'); ovDiv(); ovOwn();
}

// ---------------- validation (shared by upload and direct entry) ----------------
const MONTH_RE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-\/']*(\d{2,4})$/i;
function parseMonth(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date && !isNaN(v)) { const mi = v.getMonth(), y = v.getFullYear(); return fyIdx(mi, y); }
  if (typeof v === 'number' && v > 30000 && v < 60000) { const d = new Date(Math.round((v - 25569) * 864e5)); return fyIdx(d.getUTCMonth(), d.getUTCFullYear()); }
  const s = String(v).trim(); let m = s.match(MONTH_RE); if (m) { const mi = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[1].toLowerCase().slice(0, 3)); let y = +m[2]; if (y < 100) y += 2000; return fyIdx(mi, y); }
  m = s.match(/^(\d{4})-(\d{1,2})/); if (m) return fyIdx(+m[2] - 1, +m[1]); return null;
}
function fyIdx(mi, y) { const i = (mi + 9) % 12; const fyStart = mi >= 3 ? y : y - 1; return fyStart === 2027 ? i : -1; }
const num = v => { if (v == null || v === '') return null; if (typeof v === 'number') return v; const x = parseFloat(String(v).replace(/[,₹\s]/g, '')); return isNaN(x) ? NaN : x; };
function validate(items) { // items: {row, fy, dept, region, owner, cust, prod, unit, month, vol, asp, rev, cost, gp, comment}
  const E = [], W = [], ok = []; const seen = {}; const master = new Set(D.master.map(s => s.toLowerCase())); const owners = new Set(D.owners);
  for (const it of items) {
    const e = (f, m) => E.push({row: it.row, field: f, msg: m}), w = (f, m) => W.push({row: it.row, field: f, msg: m});
    const before = E.length;
    for (const [f, k] of [['Financial Year', 'fy'], ['Department', 'dept'], ['Region', 'region'], ['Customer', 'cust'], ['Product', 'prod'], ['Unit of Measure', 'unit'], ['Month', 'month'], ['Planned Volume', 'vol'], ['Planned ASP', 'asp']])
      if (it[k] == null || it[k] === '') e(f, 'Required — empty');
    if (!it.owner) e('Employee / Owner', 'Missing owner — every line needs one accountable person');
    else if (!owners.has(it.owner)) w('Employee / Owner', `"${it.owner}" is not in the owner list — approver must confirm`);
    if (ENV.pairs && !ENV.pairs.some(([d, o]) => d === it.dept && o === it.owner))
      e('Employee / Owner', 'This division and owner are outside your assignment');
    if (it.fy && !/2027-28|FY ?28|2027\/28/i.test(String(it.fy))) e('Financial Year', `"${it.fy}" — this template is for FY 2027-28`);
    if (it.dept && !D.depts.includes(it.dept)) e('Department', `Unknown department "${it.dept}"`);
    if (it.region && !D.regions.includes(it.region)) e('Region', `Unknown region "${it.region}"`);
    if (it.prod && !D.products[it.prod]) e('Product', `Unknown product "${it.prod}"`);
    else if (it.prod && it.unit && !D.products[it.prod].includes(it.unit)) e('Unit of Measure', `"${it.unit}" is not valid for ${it.prod} (use ${D.products[it.prod].join(' or ')})`);
    if (it.cust && !master.has(String(it.cust).toLowerCase())) w('Customer', `"${it.cust}" is not in the customer master — new customer, Finance to add`);
    const mi = parseMonth(it.month); if (it.month != null && it.month !== '' && (mi == null || mi < 0)) e('Month', `"${it.month instanceof Date ? it.month.toDateString() : it.month}" is not a month of FY 2027-28 (Apr-2027 … Mar-2028)`);
    const vol = num(it.vol), asp = num(it.asp), cost = num(it.cost), rev = num(it.rev), gp = num(it.gp);
    if (vol != null && !Number.isFinite(vol)) e('Planned Volume', 'Not a number'); else if (vol < 0) e('Planned Volume', 'Negative volume');
    if (asp != null && !Number.isFinite(asp)) e('Planned ASP', 'Not a number'); else if (asp < 0) e('Planned ASP', 'Negative price');
    if (cost == null) (window.claude?.privateBudget ? e : w)('Cost per Unit', 'Missing — gross profit cannot be calculated'); else if (!Number.isFinite(cost) || cost < 0) e('Cost per Unit', 'Not a valid number');
    if (rev != null && !isNaN(rev) && vol != null && asp != null && Math.abs(rev - vol * asp) > Math.max(1, Math.abs(vol * asp) * 0.001)) e('Revenue Target', `${inr(rev)} ≠ volume × ASP = ${inr(vol * asp)}`);
    if (gp != null && !isNaN(gp) && vol != null && asp != null && cost != null && !!Number.isFinite(cost) && Math.abs(gp - (asp - cost) * vol) > Math.max(1, Math.abs((asp - cost) * vol) * 0.001)) e('Expected Gross Profit', `${inr(gp)} ≠ (ASP − cost) × volume = ${inr((asp - cost) * vol)}`);
    const k = [it.dept, it.owner, it.cust, it.prod, mi].join('|').toLowerCase();
    if (mi != null && mi >= 0 && it.cust) { if (seen[k]) e('Duplicate', `Same department, owner, customer, product and month as row ${seen[k]}`); else seen[k] = it.row; }
    if (E.length === before) ok.push([it.dept, it.prod, it.region, it.owner, String(it.cust).trim(), mi, vol, asp, cost ?? 0, it.unit, null, null, it.comment || '']);
  }
  return {E, W, ok};
}

// ---------------- db ----------------
async function initEnv() {
  const C = window.claude; if (!C?.use) { ENV.status = 'none'; envUI(); return; }
  const [db, user, dl] = await Promise.all([C.use('db'), C.use('user'), C.use('downloads')]);
  ENV.db = db; ENV.user = user; ENV.dl = dl;
  if (user) { try { ENV.uid = await user.id(); ENV.admin = !!(await user.canEdit()); ENV.write = await user.can('data.write'); } catch (e) {} }
  ENV.pairs = await user?.assignedPairs?.();
  ENV.dateAdmin = await user?.canSetDates?.();
  ENV.status = db ? 'ok' : 'none'; envUI();
  if (S.page === 'review') review();
  if (!db) return;
  const timer = setTimeout(() => { if (!LIVE.loaded) { $('#dbNote').innerHTML = '<div class="note">Shared budget data has not loaded yet. Figures shown are the draft v2 baseline; approvals may be missing.</div>'; } }, 10000);
  const err = e => { $('#dbNote').innerHTML = `<div class="note">Shared data unavailable (${esc(e?.code || 'error')}). Showing draft figures; nothing can be saved in this view.</div>`; };
  db.collection('approved').onSnapshot(s => { LIVE.approved = {}; s.docs.forEach(d => LIVE.approved[d.id] = d.data()); if (!s.metadata.fromCache) { LIVE.loaded = true; clearTimeout(timer); $('#dbNote').innerHTML = ''; } refresh(); }, err);
  db.doc('targets/current').onSnapshot(s => { LIVE.targets = s.exists ? s.data() : null; refresh(); }, err);
  if (ENV.uid) {
    if (ENV.admin) { db.collection('subs').onSnapshot(s => { LIVE.subs = {}; s.docs.forEach(d => LIVE.subs[d.id] = d.data()); namesFor(); refresh(); }, err);
      db.collection('proposals').onSnapshot(s => { LIVE.props = {}; s.docs.forEach(d => LIVE.props[d.id] = d.data()); namesFor(); refresh(); }, err); }
    else { db.doc('subs/' + ENV.uid).onSnapshot(s => { LIVE.subs = s.exists ? {[ENV.uid]: s.data()} : {}; refresh(); }, err);
      db.doc('proposals/' + ENV.uid).onSnapshot(s => { LIVE.props = s.exists ? {[ENV.uid]: s.data()} : {}; refresh(); }, err); }
  }
  namesFor();
}
async function namesFor() { if (!ENV.user?.profiles) return; const ids = new Set([ENV.uid]); for (const s of [...Object.values(LIVE.subs), ...Object.values(LIVE.props), ...Object.values(LIVE.approved)]) { (s.history || []).forEach(h => ids.add(h.by)); if (s.by) ids.add(s.by); if (s.uid) ids.add(s.uid); }
  if (LIVE.targets?.history) LIVE.targets.history.forEach(h => ids.add(h.by));
  try { const ps = await ENV.user.profiles([...ids].filter(Boolean)); for (const [id, p] of Object.entries(ps || {})) ENV.names[id] = p?.name || ''; } catch (e) {} envUI(); }
const nm = id => id === ENV.uid ? 'You' : (ENV.names[id] || 'A colleague');
function envUI() {
  const w = $('#who'); if (ENV.status === 'connecting') { w.textContent = 'Connecting…'; return; }
  if (!ENV.db) { w.textContent = 'Read-only view'; return; }
  w.textContent = (ENV.names[ENV.uid] || 'Signed in') + ' · ' + (ENV.admin ? 'Approver' : ENV.write === false ? 'Viewer' : 'Contributor');
}
const canSave = () => !!(ENV.db && ENV.uid && ENV.write !== false);
function noSaveNote() { return `<div class="note">${!ENV.db ? 'Saving is not available in this view (signed out, no storage adapter connected, or shared data not granted). You can validate and preview, but nothing will be submitted or saved — and nothing will be shown as submitted.' : 'Your access is view-only. Ask the budget owner to give you Contributor access to submit.'}</div>`; }
async function writeSub(status, rows, extra) {
  const ref = ENV.db.doc('subs/' + ENV.uid); const prev = LIVE.subs[ENV.uid];
  const hist = [...(prev?.history || []), {a: status === 'Draft' ? 'Draft saved' : 'Submitted for review', by: ENV.uid, at: nowISO(), note: extra?.file || ''}].slice(-40);
  const body = {uid: ENV.uid, status, rows, owner: extra.owner, dept: extra.dept, file: extra.file || prev?.file || '', comment: prev?.comment || '', updatedAt: nowISO(), submittedAt: status === 'Submitted' ? nowISO() : (prev?.submittedAt || null), history: hist};
  if (JSON.stringify(body).length > 240000) throw {code: 'too_large', message: 'Too many rows for one submission (about 1,500 max) — split it by department.'};
  await ref.set(body);
}

// ---------------- upload workflow ----------------
const UP = {step: 1, file: null, items: null, res: null, owner: '', dept: '', msg: ''};
const STEPS = ['Download template', 'Fill in Excel', 'Upload file', 'Validate', 'Preview changes', 'Submit for review', 'Manager approves', 'Dashboard updated'];
function mySub() { return ENV.uid ? LIVE.subs[ENV.uid] : null; }
function stepState() { const s = mySub(); if (s?.status === 'Approved') return 8; if (s?.status === 'Submitted') return 7; return UP.step; }
function upload() {
  const cur = stepState(); const s = mySub();
  $('#steps').innerHTML = STEPS.map((t, i) => `<div class="${i + 1 === cur ? 'on' : i + 1 < cur ? 'done' : ''}"><span class="sm">Step ${i + 1}</span><b>${t}</b></div>`).join('');
  const parts = [];
  if (!canSave()) parts.push(noSaveNote());
  if (s) parts.push(`<div class="note info">Your submission: <b>${esc(s.status)}</b> · ${s.rows?.length || 0} rows · ${esc(s.dept || '')} / ${esc(s.owner || '')} · last updated ${when(s.updatedAt)}${s.comment ? ` · approver comment: “${esc(s.comment)}”` : ''}${s.status === 'Approved' ? ' · approved figures are now in the dashboard (version: Approved budget).' : ''}</div>`);
  parts.push(`<div class="g2e"><div class="card"><h2>1–2 · Template</h2><p class="sm mut">One row per customer, product and month. ${window.claude?.privateBudget ? 'The dashboard calculates revenue and gross profit on upload. Enter cost per unit.' : 'Revenue and gross profit calculate in Excel.'} Units must match the product. Required: year, department, region, owner, customer, product, unit, month, volume and ASP.</p>
     <button class="btn pri" id="dlT">Download template (.xlsx)</button> <span class="sm mut" id="dlMsg"></span></div>
    <div class="card"><h2>3 · Upload</h2><label class="drop" id="drop" for="file"><b>Drop the filled template here</b><br><span class="sm mut">or click to choose a .xlsx file</span></label><input type="file" id="file" accept=".xlsx,.xls" hidden>
     <p class="sm" id="fileMsg">${UP.file ? 'Loaded: <b>' + esc(UP.file) + '</b>' : ''}</p></div></div>`);
  if (UP.res) {
    const {E, W, ok} = UP.res;
    parts.push(`<div class="card" style="margin-top:16px"><div class="hd"><h2>4 · Validation</h2><span>${E.length ? `<span class="tag bad">${E.length} error${E.length > 1 ? 's' : ''}</span>` : '<span class="tag ok">No errors</span>'} ${W.length ? `<span class="tag warn">${W.length} warning${W.length > 1 ? 's' : ''}</span>` : ''} <span class="tag">${ok.length} valid rows</span></span></div>
     ${E.length || W.length ? `<div class="scroll" style="max-height:320px;overflow:auto"><table><thead><tr><th>Excel row(s)</th><th>Field</th><th>Issue</th><th>Type</th></tr></thead><tbody>${groupIssues([...E.map(x => ({...x, t: 'Error'})), ...W.map(x => ({...x, t: 'Warning'}))]).slice(0, 300).map(x => `<tr><td>${esc(x.rows)}</td><td>${esc(x.field)}</td><td>${esc(x.msg)}</td><td><span class="tag ${x.t === 'Error' ? 'bad' : 'warn'}">${x.t}</span></td></tr>`).join('')}</tbody></table></div>` : ''}
     ${E.length ? '<p class="sm"><b>Fix these rows in Excel and upload the file again.</b> Nothing has been saved.</p>' : ''}</div>`);
    if (!E.length && ok.length) parts.push(preview(ok));
  }
  $('#upBody').innerHTML = parts.join('');
}
function groupIssues(list) { const g = {}; list.forEach(x => { const k = x.t + '|' + x.field + '|' + x.msg; (g[k] = g[k] || {...x, rs: []}).rs.push(x.row); });
  const rng = rs => { rs = [...new Set(rs)].sort((a, b) => a - b); const out = []; let a = rs[0], b = rs[0]; for (const r of rs.slice(1)) { if (r === b + 1) b = r; else { out.push(a === b ? a : a + '–' + b); a = b = r; } } out.push(a === b ? a : a + '–' + b); return out.join(', '); };
  return Object.values(g).map(x => ({...x, rows: rng(x.rs), first: Math.min(...x.rs)})).sort((a, b) => (a.t === b.t ? 0 : a.t === 'Error' ? -1 : 1) || a.first - b.first); }
function toast(m) { let t = document.getElementById('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#12223d;color:#fff;padding:10px 16px;border-radius:8px;font-size:14px;z-index:50;box-shadow:0 8px 24px rgba(18,34,61,.25);transition:opacity 200ms'; document.body.append(t); }
  t.textContent = m; t.style.opacity = 1; clearTimeout(t._h); t._h = setTimeout(() => t.style.opacity = 0, 3500); }
function preview(ok) {
  const pairs = new Set(ok.map(a => a[0] + '|' + a[3]));
  const cur = approvedRows().filter(r => pairs.has(r.d + '|' + r.o));
  const agg = {}; const k = (d, o, c, p) => [d, o, c, p].join('|');
  cur.forEach(r => { const x = agg[k(r.d, r.o, r.c, r.p)] = agg[k(r.d, r.o, r.c, r.p)] || {cur: 0, nw: 0, d: r.d, o: r.o, c: r.c, p: r.p}; x.cur += r.v * r.a; });
  ok.forEach(a => { const x = agg[k(a[0], a[3], a[4], a[1])] = agg[k(a[0], a[3], a[4], a[1])] || {cur: 0, nw: 0, d: a[0], o: a[3], c: a[4], p: a[1]}; x.nw += a[6] * a[7]; });
  const list = Object.values(agg).sort((a, b) => Math.abs(b.nw - b.cur) - Math.abs(a.nw - a.cur));
  const tc = sum(list.map(x => x.cur)), tn = sum(list.map(x => x.nw));
  const mo = z12(), mc = z12(); cur.forEach(r => mc[r.m] += r.v * r.a); ok.forEach(a => mo[a[5]] += a[6] * a[7]);
  const owners = [...new Set(ok.map(a => a[3]))], depts = [...new Set(ok.map(a => a[0]))];
  return `<div class="card" style="margin-top:16px"><div class="hd"><h2>5 · Preview: approved figures vs your proposal</h2><span class="sm mut">${esc(depts.join(', '))} · owner${owners.length > 1 ? 's' : ''}: ${esc(owners.join(', '))}</span></div>
   <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))"><div class="kpi"><div class="l">Current (approved/draft)</div><div class="v">${inr(tc)}</div></div><div class="kpi"><div class="l">Proposed</div><div class="v">${inr(tn)}</div></div><div class="kpi"><div class="l">Difference</div><div class="v ${tn - tc >= 0 ? 'ok' : 'bad'}">${inr(tn - tc)}</div><div class="d mut">${tc ? pct(tn / tc - 1) : 'new'}</div></div></div>
   <div class="scroll"><table class="cmp"><thead><tr><th></th>${MON.map(m => `<th class="n">${m}</th>`).join('')}<th class="n">Year</th></tr></thead><tbody>
    <tr><td>Current</td>${mc.map(v => `<td class="n">${cr(v)}</td>`).join('')}<td class="n">${cr(tc)}</td></tr><tr><td>Proposed</td>${mo.map(v => `<td class="n">${cr(v)}</td>`).join('')}<td class="n"><b>${cr(tn)}</b></td></tr></tbody></table></div>
   <div class="scroll" style="max-height:360px;overflow:auto;margin-top:10px"><table class="cmp"><thead><tr><th>Customer</th><th>Product</th><th>Owner</th><th class="n">Current</th><th class="n">Proposed</th><th class="n">Change</th><th></th></tr></thead><tbody>
    ${list.map(x => `<tr><td>${esc(x.c)}</td><td>${esc(x.p)}</td><td>${esc(x.o)}</td><td class="n">${inr(x.cur)}</td><td class="n">${inr(x.nw)}</td><td class="n ${x.nw - x.cur >= 0 ? 'up' : 'dn'}">${inr(x.nw - x.cur)}</td><td>${!x.nw ? '<span class="tag bad">removed</span>' : !x.cur ? '<span class="tag acc">new</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
   <p class="sm mut">On approval, these lines replace every existing line for the same department and owner; lines marked “removed” disappear from the budget. Approved budgets are never changed until an approver approves.</p>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" id="saveDraftUp" ${canSave() ? '' : 'disabled'}>Save as draft</button><button class="btn pri" id="submitUp" ${canSave() ? '' : 'disabled'}>6 · Submit for review</button><span class="sm" id="upMsg">${esc(UP.msg)}</span></div></div>`;
}
async function handleFile(f) {
  if (!f) return; UP.file = f.name; UP.res = null; UP.msg = '';
  if (!window.XLSX) { $('#fileMsg').textContent = 'The Excel reader has not loaded yet — try again in a moment.'; return; }
  try {
    if (f.size > 5 * 1024 * 1024) throw new Error('Upload an Excel workbook under 5 MB.');
    const wb = XLSX.read(await f.arrayBuffer(), {cellDates: true, sheetRows: 1503});
    const ws = wb.Sheets['Budget input'] || wb.Sheets[wb.SheetNames.find(n => n !== 'How to fill' && n !== 'Lists')];
    if (ws?.['!fullref']) throw new Error('The workbook exceeds the 1,500-row limit.');
    const aoa = XLSX.utils.sheet_to_json(ws, {header: 1, raw: true, defval: null, blankrows: true});
    const r0 = (XLSX.utils.decode_range(ws['!ref']).s.r);
    const hi = aoa.findIndex(r => r && String(r[0] || '').trim().toLowerCase() === 'financial year');
    if (hi < 0) throw new Error('Header row with "Financial Year" not found — use the AirLife template.');
    const H = aoa[hi].map(h => String(h || '').trim().toLowerCase()); const col = n => H.indexOf(n.toLowerCase());
    const need = ['Financial Year', 'Department', 'Region', 'Employee / Owner', 'Customer', 'Product', 'Unit of Measure', 'Month', 'Planned Volume', 'Planned ASP', 'Revenue Target', 'Cost per Unit', 'Expected Gross Profit', 'Comments'];
    const miss = need.filter(n => col(n) < 0); if (miss.length) throw new Error('Missing columns: ' + miss.join(', '));
    const items = []; let skipped = 0;
    for (let i = hi + 1; i < aoa.length; i++) { const r = aoa[i]; if (!r || r.every(v => v == null || v === '')) continue;
      const g = n => { const v = r[col(n)]; return typeof v === 'string' ? v.trim() : v; };
      if (/^EXAMPLE ROW/i.test(String(g('Comments') || ''))) { skipped++; continue; }
      const only = ['Revenue Target', 'Expected Gross Profit'].every(n => true) && need.filter(n => !['Revenue Target', 'Expected Gross Profit'].includes(n)).every(n => g(n) == null || g(n) === '');
      if (only) continue;
      items.push({row: r0 + i + 1, fy: g('Financial Year'), dept: g('Department'), region: g('Region'), owner: g('Employee / Owner'), cust: g('Customer'), prod: g('Product'), unit: g('Unit of Measure'), month: g('Month'), vol: g('Planned Volume'), asp: g('Planned ASP'), rev: g('Revenue Target'), cost: g('Cost per Unit'), gp: g('Expected Gross Profit'), comment: g('Comments')}); }
    if (!items.length) throw new Error('No data rows found' + (skipped ? ' (the example row was skipped)' : '') + '.');
    UP.items = items; UP.res = validate(items); UP.step = UP.res.E.length ? 4 : 5;
    if (skipped) UP.res.W.unshift({row: hi + 2, field: 'Comments', msg: 'Example row skipped'});
  } catch (e) { UP.res = {E: [{row: 0, field: 'File', msg: e.message || String(e)}], W: [], ok: []}; UP.step = 4; }
  upload();
}

// ---------------- employee portal + direct entry ----------------
const PIC = {dl: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>', up: '<path d="M12 20V9"/><path d="M7 14l5-5 5 5"/><path d="M5 4h14"/>', ed: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13 7l4 4"/>'};
function portalHTML(s) { const st = s?.status || 'Not started', stp = !s ? 0 : s.status === 'Draft' ? 1 : s.status === 'Submitted' ? 2 : s.status === 'Approved' ? 3 : 1;
  const card = (attr, ic, h, p, on) => `<button class="pcard${on ? ' on' : ''}" ${attr}><span class="pi"><svg viewBox="0 0 24 24" aria-hidden="true">${PIC[ic]}</svg></span><b>${h}</b><span>${p}</span></button>`;
  return `<div class="portal">${card('id="dlT2"', 'dl', 'Download Excel template', window.claude?.privateBudget ? 'Standard columns and instructions for your assigned lines.' : 'Pre-set columns, dropdowns and formulas for your lines.')}${card('data-portal="upload"', 'up', 'Upload completed Excel', 'Every row is checked. You see errors and changes before submitting.')}${card('data-portal="entry"', 'ed', 'Enter budget online', 'Type lines directly; save a draft or submit for approval.', S.entry)}</div>
   <p class="sm" id="dlMsg2"></p>
   <ol class="flow">${['Prepare', 'Submitted for approval', 'Approved by manager', 'In the approved budget'].map((x, i) => `<li class="${i < stp ? 'done' : i === stp ? 'cur' : ''}"><span>${i + 1}</span>${x}</li>`).join('')}</ol>
   <p class="sm mut">Your status: <b>${esc(st)}</b>. Nothing you upload or type changes the approved budget until an approver accepts it.</p>`; }
let DRAFT = null; // {dept, owner, rows: ok-format}
function inputs() {
  const s = mySub(); const pair = ENV.pairs?.[0]; if (!DRAFT) DRAFT = s ? {dept: s.dept || D.depts[0], owner: s.owner || '', rows: (s.rows || []).slice()} : {dept: pair?.[0] || D.depts[0], owner: pair?.[1] || '', rows: []};
  const lines = {}; DRAFT.rows.forEach((a, i) => { const k = [a[4], a[1], a[2], a[9], a[7], a[8]].join('|'); (lines[k] = lines[k] || {a, vols: z12(), idx: []}).vols[a[5]] += a[6]; lines[k].idx.push(i); });
  const tot = sum(DRAFT.rows.map(a => a[6] * a[7])), gp = sum(DRAFT.rows.map(a => (a[7] - a[8]) * a[6]));
  const prods = Object.keys(D.products);
  const ENTRY = `${canSave() ? '' : noSaveNote()}
   ${s ? `<div class="note info">Status: <b>${esc(s.status)}</b> · updated ${when(s.updatedAt)}${s.comment ? ` · approver comment: “${esc(s.comment)}”` : ''}</div>` : ''}
   <div class="card"><div class="form"><label>Department<select class="inp" id="eDept">${D.depts.map(d => `<option ${d === DRAFT.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></label>
     <label>Submitting as (owner)<select class="inp" id="eOwner"><option value="">Choose…</option>${D.owners.map(o => `<option ${o === DRAFT.owner ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
     <label>&nbsp;<button class="btn" id="eLoad">Start from current approved figures</button></label></div></div>
   <div class="card" style="margin-top:14px"><h2>Add a line</h2><div class="form" style="margin-top:10px">
     <label>Customer<input class="inp" id="eCust" list="custList" placeholder="Type to search the master"></label><datalist id="custList">${D.master.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
     <label>Product<select class="inp" id="eProd">${prods.map(p => `<option>${esc(p)}</option>`).join('')}</select></label>
     <label>Unit<select class="inp" id="eUnit"></select></label>
     <label>Region<select class="inp" id="eReg">${D.regions.map(r => `<option>${esc(r)}</option>`).join('')}</select></label>
     <label>ASP (₹ per unit)<input class="inp" id="eAsp" inputmode="decimal"></label><label>Cost per unit (₹)<input class="inp" id="eCost" inputmode="decimal"></label>
     <label style="grid-column:1/-1">Comments<input class="inp" id="eCom"></label></div>
     <div class="months">${MON.map((m, i) => `<label>${m}-${i < 9 ? '27' : '28'}<input class="inp" id="eM${i}" inputmode="decimal" placeholder="0"></label>`).join('')}</div>
     <div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn pri" id="eAdd">Add line to draft</button><span class="sm" id="eMsg"></span></div></div>
   <div class="card" style="margin-top:14px"><div class="hd"><h2>Your draft · ${Object.keys(lines).length} lines · ${inr(tot)} · GP ${inr(gp)}</h2>
     <div style="display:flex;gap:8px"><button class="btn" id="eSave" ${canSave() ? '' : 'disabled'}>Save draft</button><button class="btn pri" id="eSubmit" ${canSave() && DRAFT.rows.length ? '' : 'disabled'}>Submit for review</button></div></div>
     <div class="scroll"><table><thead><tr><th>Customer</th><th>Product</th><th>Unit</th><th class="n">Volume (year)</th><th class="n">ASP</th><th class="n">Revenue</th><th class="n">Gross profit</th><th></th></tr></thead><tbody>
     ${Object.entries(lines).map(([k, l]) => { const v = sum(l.vols); return `<tr><td>${esc(l.a[4])}</td><td>${esc(l.a[1])}</td><td>${esc(l.a[9])}</td><td class="n">${v.toLocaleString('en-IN', {maximumFractionDigits: 2})}</td><td class="n">${inr(l.a[7])}</td><td class="n">${inr(v * l.a[7])}</td><td class="n">${inr(v * (l.a[7] - l.a[8]))}</td><td><button class="btn sm" data-rm="${esc(k)}">Remove</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="mut">No lines yet. Add a line above, start from the approved figures, or upload an Excel file.</td></tr>'}</tbody></table></div>
     <p class="sm" id="eSaveMsg"></p></div>
   ${s?.history?.length ? `<div class="card" style="margin-top:14px"><h2>History</h2><ul class="hist">${s.history.slice().reverse().map(h => `<li>${when(h.at)} · ${esc(h.a)} · ${esc(nm(h.by))}${h.note ? ' · ' + esc(h.note) : ''}</li>`).join('')}</ul></div>` : ''}`;
  const show = S.entry || DRAFT.rows.length > 0;
  $('#inputsBody').innerHTML = portalHTML(s) + (show ? `<div id="entryWrap" class="reveal"><div class="hd" style="margin-top:22px"><h2>Enter budget online</h2><span class="mut sm">Lines are checked as you add them</span></div>${ENTRY}</div>` : '');
  if (!$('#eProd')) return;
  const fillUnits = () => { $('#eUnit').innerHTML = D.products[$('#eProd').value].map(u => `<option>${esc(u)}</option>`).join(''); }; fillUnits(); $('#eProd').onchange = fillUnits;
}

// ---------------- review: submissions / scenarios / static ----------------
const REVTABS = [['subs', 'Submissions'], ['scen', 'Scenarios'], ['var', 'Variance actions'], ['reg', 'Register & checks'], ['old', 'Old formats → new'], ['miss', 'Missing inputs'], ['proc', 'Monthly review process']];
function review() {
  const tabs = ENV.dateAdmin ? [...REVTABS, ['dates','Due dates']] : REVTABS;
  $('#revTabs').innerHTML = tabs.map(([k, l]) => `<button data-rt="${k}" class="${S.rev === k ? 'on' : ''}">${l}${k === 'subs' ? ` <span class="tag ${pending() ? 'warn' : ''}">${pending()}</span>` : ''}</button>`).join('');
  const b = $('#revBody');
  if (S.rev === 'subs') b.innerHTML = subsView(); else if (S.rev === 'scen') { b.innerHTML = scenView(); scenChart(); } else if (S.rev === 'var') b.innerHTML = varView(); else if (S.rev === 'reg') b.innerHTML = regView();
  else if (S.rev === 'dates' && ENV.dateAdmin) b.innerHTML = datesForm();
  else if (S.rev === 'old') b.innerHTML = OLDHTML; else if (S.rev === 'miss') b.innerHTML = missView(); else b.innerHTML = procView();
}
function datesForm() {
  return `<div class="card"><h2>Edit a division deadline</h2>
    <p class="sm mut">${D.depts.map(d => esc(d + ' · ' + (dueOf(d) || 'unset'))).join(' / ')}</p>
    <div class="form"><label>Division<select class="inp" id="dateDept">${D.depts.map(d => '<option>' + esc(d) + '</option>').join('')}</select></label>
    <label>New due date<input class="inp" id="newDueDate" type="date"></label>
    <label>Source or reason<input class="inp" id="dateSource" maxlength="500"></label></div>
    <button class="btn pri" id="saveDueDate">Save due date</button> <span id="dateMessage" role="status"></span></div>`;
}
const pending = () => Object.values(LIVE.subs).filter(s => s.status === 'Submitted').length + Object.values(LIVE.props).filter(s => s.status === 'Submitted').length;
function expected() { const m = {}; BASE.forEach(r => { if (r.o) m[r.d + '|' + r.o] = (m[r.d + '|' + r.o] || 0) + r.v * r.a; }); return m; }
function subsView() {
  if (!ENV.db) return noSaveNote() + '<p class="mut">Submission status needs shared data.</p>';
  if (!ENV.admin) return `<div class="note info">Only approvers (Editors of this page) see everyone’s submissions. Your own status is on Department Inputs and Upload Excel.</div>`;
  const ex = expected(); const ap = approvedRows(); const tgt = (d, o) => sum(ap.filter(r => r.d === d && r.o === o).map(r => r.v * r.a));
  const rows = [];
  const byPair = {}; Object.entries(LIVE.subs).forEach(([uid, s]) => { byPair[s.dept + '|' + s.owner] = byPair[s.dept + '|' + s.owner] || []; byPair[s.dept + '|' + s.owner].push([uid, s]); });
  const pairs = new Set([...Object.keys(ex), ...Object.keys(byPair)]);
  for (const p of pairs) { const [d, o] = p.split('|'); const subs = byPair[p] || [[null, null]]; for (const [uid, s] of subs) rows.push({d, o, uid, s, T: tgt(d, o), Sub: s ? sum((s.rows || []).filter(a => a[0] === d && a[3] === o).map(a => a[6] * a[7])) : null, st: s ? s.status : 'Not started'}); }
  const F = S.subFilter; const show = rows.filter(r => F === 'all' || (F === 'pending' ? r.st === 'Submitted' : r.st === F)).sort((a, b) => (a.st === 'Submitted' ? -1 : 0) - (b.st === 'Submitted' ? -1 : 0) || a.d.localeCompare(b.d));
  const comp = {}; rows.forEach(r => { comp[r.d] = comp[r.d] || [0, 0]; comp[r.d][1]++; if (r.st === 'Approved') comp[r.d][0]++; });
  const sel = S.subSel && LIVE.subs[S.subSel];
  const stTag = st => `<span class="tag ${st === 'Approved' ? 'ok' : st === 'Submitted' ? 'warn' : st === 'Changes requested' ? 'bad' : st === 'Draft' ? 'acc' : ''}">${esc(st)}</span>`;
  return `<div class="g2e" style="margin-bottom:14px"><div class="card"><h2>Department completion</h2><table><tbody>${Object.entries(comp).map(([d, [a, t]]) => `<tr><td>${esc(d)}</td><td class="n">${a}/${t}</td><td style="width:140px"><span class="prog"><i style="width:${t ? a / t * 100 : 0}%"></i></span></td></tr>`).join('')}</tbody></table></div>
   <div class="card"><h2>Filter</h2><div class="seg" style="margin-top:8px" id="subF">${[['all', 'All'], ['pending', 'Pending approval'], ['Not started', 'Not started'], ['Draft', 'Draft'], ['Changes requested', 'Changes requested'], ['Approved', 'Approved']].map(([v, t]) => `<button data-sf="${esc(v)}" class="${F === v ? 'on' : ''}">${t}</button>`).join('')}</div>
   <p class="sm mut" style="margin-top:10px">Expected submitters come from the owners in the draft budget. Approving replaces that owner’s lines in the approved budget and records who approved it and when.</p></div></div>
   <div class="card"><div class="scroll"><table><thead><tr><th>Employee</th><th>Owner</th><th>Department</th><th class="n">Target (approved)</th><th class="n">Submitted</th><th>Status</th><th>Last updated</th><th></th></tr></thead><tbody>
   ${show.map(r => `<tr><td>${r.uid ? esc(nm(r.uid)) : '<span class="mut">—</span>'}</td><td>${esc(r.o)}</td><td>${esc(r.d)}</td><td class="n">${inr(r.T)}</td><td class="n">${r.Sub == null ? '—' : inr(r.Sub)}</td><td>${stTag(r.st)}</td><td>${r.s ? when(r.s.updatedAt) : '—'}</td><td>${r.uid ? `<button class="btn sm" data-rv="${esc(r.uid)}">Review</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>
   ${sel ? reviewSub(S.subSel, sel) : ''}
   ${propQueue()}`;
}
function reviewSub(uid, s) {
  const ok = s.rows || []; const pv = preview(ok).replace(/<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">[\s\S]*?<\/div><\/div>$/, '</div>').replace('5 · Preview: approved figures vs your proposal', 'Review: approved figures vs proposal from ' + esc(nm(uid)));
  return `${pv}<div class="card" style="margin-top:10px"><h2>Decision</h2><p class="sm">File: ${esc(s.file || 'entered directly')} · ${ok.length} rows · status ${esc(s.status)}</p>
   <label class="sm mut">Comment to submitter<br><textarea class="inp" id="rvNote" rows="2" style="width:100%"></textarea></label>
   <div style="display:flex;gap:8px;margin-top:8px"><button class="btn pri" data-approve="${esc(uid)}" ${s.status !== 'Submitted' || (ENV.db.decide && S.reviewRevision !== s.updatedAt) ? 'disabled' : ''}>Approve and update budget</button><button class="btn" data-reqchg="${esc(uid)}" ${s.status !== 'Submitted' ? 'disabled' : ''}>Request changes</button><span class="sm" id="rvMsg"></span></div>
   <ul class="hist">${(s.history || []).slice().reverse().map(h => `<li>${when(h.at)} · ${esc(h.a)} · ${esc(nm(h.by))}${h.note ? ' · ' + esc(h.note) : ''}</li>`).join('')}</ul></div>`;
}
async function approve(uid, note) {
  const s = LIVE.subs[uid]; if (!s) return;
  if (ENV.db.decide) return ENV.db.decide(uid, S.reviewRevision, note, true);
  const at = nowISO();
  const groups = {}; (s.rows || []).forEach(a => { const k = slug(a[0]) + '__' + slug(a[3]); (groups[k] = groups[k] || {dept: a[0], owner: a[3], rows: []}).rows.push(a); });
  for (const [k, g] of Object.entries(groups)) { const prev = LIVE.approved[k];
    await ENV.db.doc('approved/' + k).set({dept: g.dept, owner: g.owner, rows: g.rows, by: ENV.uid, at, sub: uid, subAt: s.updatedAt, prevTotal: prev ? sum(prev.rows.map(a => a[6] * a[7])) : null, prevAt: prev?.at || null, prevBy: prev?.by || null}); }
  await ENV.db.doc('subs/' + uid).update({status: 'Approved', comment: note || '', reviewedBy: ENV.uid, reviewedAt: at, history: [...(s.history || []), {a: 'Approved', by: ENV.uid, at, note}].slice(-40)});
}
async function reqChanges(uid, note) { const s = LIVE.subs[uid];
  if (ENV.db.decide) return ENV.db.decide(uid, S.reviewRevision, note, false);
  const at = nowISO();
  await ENV.db.doc('subs/' + uid).update({status: 'Changes requested', comment: note || '', reviewedBy: ENV.uid, reviewedAt: at, history: [...(s.history || []), {a: 'Changes requested', by: ENV.uid, at, note}].slice(-40)}); }

// ---------------- scenarios ----------------
function scopeOptions() { const ap = approvedRows(); const o = [['company', 'Whole company']]; D.depts.forEach(d => { o.push(['d|' + d, d]); });
  const seen = new Set(); ap.forEach(r => { const a = 'dp|' + r.d + '|' + r.p, b = 'dr|' + r.d + '|' + r.r, c = 'do|' + r.d + '|' + r.o; for (const [k, t] of [[a, r.d + ' › ' + r.p], [b, r.d + ' › ' + r.r], [c, r.d + ' › owner ' + (r.o || '(none)')]]) if (!seen.has(k)) { seen.add(k); o.push([k, t]); } }); return o; }
const inScope = (r, sc) => { if (sc === 'company') return true; const [t, d, x] = sc.split('|'); if (r.d !== d) return false; return t === 'd' ? true : t === 'dp' ? r.p === x : t === 'dr' ? r.r === x : r.o === x; };
function computeScen(sc, proposed, method, manual) {
  const ap = approvedRows(); const tg = targets('approved');
  const agg = {}; ap.forEach(r => { if (!inScope(r, sc)) return; const k = key(r); (agg[k] = agg[k] || {k, d: r.d, p: r.p, r: r.r, o: r.o, c: r.c, rev: 0, cost: 0}); agg[k].rev += r.v * r.a; agg[k].cost += r.v * r.k; });
  const L = Object.values(agg); const planSum = sum(L.map(x => x.rev));
  const tShare = {}; const scopeDepts = [...new Set(L.map(x => x.d))];
  const tgtGap = {}; if (sc === 'company' || sc.startsWith('d|')) for (const d of scopeDepts) if (tg[d] != null) { const ds = sum(ap.filter(r => r.d === d).map(r => r.v * r.a)); tgtGap[d] = tg[d] - ds; }
  const current = planSum + sum(Object.values(tgtGap));
  const delta = proposed - current; const f = current ? proposed / current : 1;
  let note = '';
  const hist = {}; D.act27.forEach(a => { const k = [a[0], a[1], a[2], a[3], a[4]].join('|'); hist[k] = (hist[k] || 0) + a[7]; });
  if (method === 'hist') { const w = L.map(x => hist[x.k] || 0), ws = sum(w); if (!ws) { note = 'No FY27 sales history in this scope — allocated in proportion to the current plan instead.'; L.forEach(x => x.nw = x.rev * f); }
    else { const dRows = delta * (planSum / (current || 1)); L.forEach((x, i) => x.nw = x.rev + dRows * w[i] / ws); note = `Change spread by FY27 Apr–Aug sales; ${L.filter((x, i) => !w[i]).length} lines without history are unchanged.`; } }
  else if (method === 'manual' && manual) { L.forEach(x => { const mk = manual[x.d + '|' + x.p]; const grp = L.filter(y => y.d === x.d && y.p === x.p); const gs = sum(grp.map(y => y.rev)); x.nw = mk == null ? x.rev : (gs ? x.rev / gs * mk : mk / grp.length); }); }
  else L.forEach(x => x.nw = x.rev * f);
  const newT = {}; for (const [d, g] of Object.entries(tgtGap)) { const ds = sum(L.filter(x => x.d === d).map(x => x.nw)) + (sum(ap.filter(r => r.d === d && !inScope(r, sc)).map(r => r.v * r.a))); newT[d] = ds + g * (method === 'manual' ? 1 : f); }
  const adj = {}; L.forEach(x => { if (x.rev && Math.abs(x.nw - x.rev) > 1) adj[x.k] = x.nw / x.rev; });
  const affected = {}; L.forEach(x => { affected[x.d] = (affected[x.d] || 0) + x.nw - x.rev; });
  const gpCh = sum(L.map(x => (x.nw - x.rev) * (x.rev ? (x.rev - x.cost) / x.rev : 0)));
  const sumNew = sum(L.map(x => x.nw)) + sum(Object.entries(newT).map(([d, t]) => t - (sum(L.filter(x => x.d === d).map(x => x.nw)) + sum(ap.filter(r => r.d === d && !inScope(r, sc)).map(r => r.v * r.a)))));
  return {L, current, proposed, delta, adj, targets: newT, affected, gpCh, note, sumNew, gapSum: sum(Object.values(tgtGap))};
}
let SC_UI = {scope: 'company', proposed: null, method: 'prop', manual: null, name: ''};
function scenView() {
  const opts = scopeOptions(); if (!SC_UI.proposed) { const c = computeScen(SC_UI.scope, 0, 'prop'); SC_UI.proposed = Math.round(c.current / 1e5) / 100; }
  const res = computeScen(SC_UI.scope, SC_UI.proposed * 1e7, SC_UI.method, SC_UI.manual);
  const grpRows = {}; res.L.forEach(x => { const k = x.d + '|' + x.p; grpRows[k] = grpRows[k] || {cur: 0, nw: 0}; grpRows[k].cur += x.rev; grpRows[k].nw += x.nw; });
  const manRem = SC_UI.method === 'manual' ? SC_UI.proposed * 1e7 - sum(Object.entries(grpRows).map(([k, g]) => SC_UI.manual?.[k] ?? g.cur)) - res.gapSum : 0;
  const t = totalsFY28();
  const myProp = ENV.uid ? LIVE.props[ENV.uid] : null;
  return `<div class="g2e"><div class="card"><h2>Change a target</h2><div class="form" style="margin-top:10px">
    <label style="grid-column:1/-1">Branch<select class="inp" id="scScope">${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === SC_UI.scope ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
    <label>Proposed target (₹ Cr)<input class="inp" id="scVal" inputmode="decimal" value="${SC_UI.proposed}"></label>
    <label>Allocation<select class="inp" id="scMeth"><option value="prop" ${SC_UI.method === 'prop' ? 'selected' : ''}>Proportional to current plan</option><option value="hist" ${SC_UI.method === 'hist' ? 'selected' : ''}>Proportional to FY27 sales</option><option value="manual" ${SC_UI.method === 'manual' ? 'selected' : ''}>Manual by product</option></select></label>
    <label style="grid-column:1/-1">Scenario name<input class="inp" id="scName" value="${esc(SC_UI.name)}" placeholder="e.g. Division A −10% conservative"></label></div>
    ${res.note ? `<p class="sm warn">${esc(res.note)}</p>` : ''}
    ${SC_UI.method === 'manual' ? `<h3 style="margin-top:10px">Manual allocation by product</h3><table><tbody>${Object.entries(grpRows).map(([k, g]) => `<tr><td class="sm">${esc(k.replace('|', ' › '))}</td><td class="n mut">${cr(g.cur)}</td><td class="n"><input class="inp" style="width:7em;text-align:right" data-man="${esc(k)}" value="${((SC_UI.manual?.[k] ?? g.cur) / 1e7).toFixed(2)}"></td></tr>`).join('')}</tbody></table><p class="sm ${Math.abs(manRem) > 1e5 ? 'bad' : 'ok'}">Left to allocate: ${inr(manRem)}</p>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" id="scApply">Show as “Scenario” version</button><button class="btn" id="scSave" ${canSave() && !window.claude?.privateBudget ? '' : 'disabled'}>Save privately</button><button class="btn pri" id="scSubmit" ${canSave() && !window.claude?.privateBudget ? '' : 'disabled'}>Submit for approval</button></div><p class="sm" id="scMsg">${myProp ? `Your proposal “${esc(myProp.name)}” is ${esc(myProp.status)} (${when(myProp.updatedAt)}).` : ''}</p></div>
   <div class="card"><h2>Impact</h2><div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-top:10px">
     <div class="kpi"><div class="l">Current approved (100% basis)</div><div class="v">${inr(res.current)}</div></div><div class="kpi"><div class="l">Proposed</div><div class="v">${inr(res.proposed)}</div></div>
     <div class="kpi"><div class="l">Difference</div><div class="v ${res.delta >= 0 ? 'ok' : 'bad'}">${inr(res.delta)}</div><div class="d mut">${pct(res.current ? res.delta / res.current : null)}</div></div>
     <div class="kpi"><div class="l">Gross profit impact</div><div class="v ${res.gpCh >= 0 ? 'ok' : 'bad'}">${inr(res.gpCh)}</div><div class="d mut">net profit ${inr(t.np + res.gpCh)} vs ${inr(D.profitTarget)}</div></div></div>
     <h3>Affected departments</h3><table><tbody>${Object.entries(res.affected).map(([d, v]) => `<tr><td>${esc(d)}</td><td class="n ${v >= 0 ? 'ok' : 'bad'}">${inr(v)}</td></tr>`).join('')}${Object.entries(res.targets).map(([d, v]) => `<tr><td>${esc(d)} — top-down target</td><td class="n">${inr(targets('approved')[d])} → ${inr(v)}</td></tr>`).join('')}</tbody></table>
     <div class="ch" id="chScen" style="height:200px;margin-top:8px"></div></div></div>
   <div class="card" style="margin-top:16px"><div class="hd"><h2>Required changes to customer targets</h2><span class="sm mut">${res.L.filter(x => Math.abs(x.nw - x.rev) > 1).length} lines change</span></div><div class="scroll" style="max-height:380px;overflow:auto"><table><thead><tr><th>Customer</th><th>Department</th><th>Product</th><th>Owner</th><th class="n">Current</th><th class="n">Proposed</th><th class="n">Change</th></tr></thead><tbody>
    ${res.L.filter(x => Math.abs(x.nw - x.rev) > 1).sort((a, b) => Math.abs(b.nw - b.rev) - Math.abs(a.nw - a.rev)).slice(0, 200).map(x => `<tr><td>${esc(x.c)}</td><td>${esc(x.d)}</td><td>${esc(x.p)}</td><td>${esc(x.o || '—')}</td><td class="n">${inr(x.rev)}</td><td class="n">${inr(x.nw)}</td><td class="n ${x.nw >= x.rev ? 'ok' : 'bad'}">${inr(x.nw - x.rev)}</td></tr>`).join('')}</tbody></table></div></div>`;
}
function scenChart() { const c = chart('chScen'); if (!c) return; const res = computeScen(SC_UI.scope, SC_UI.proposed * 1e7, SC_UI.method, SC_UI.manual);
  const ds = Object.keys(res.affected); const cur = ds.map(d => sum(res.L.filter(x => x.d === d).map(x => x.rev))), nw = ds.map(d => sum(res.L.filter(x => x.d === d).map(x => x.nw)));
  c.setOption({...base(), grid: {left: 4, right: 8, top: 24, bottom: 4, containLabel: true}, legend: {top: 0, left: 0, textStyle: {fontSize: 11}}, xAxis: {type: 'category', data: ds, axisLabel: {fontSize: 10, interval: 0, width: 90, overflow: 'truncate'}}, yAxis: axCr,
    series: [{name: 'Approved', type: 'bar', data: cur, itemStyle: {color: '#12223d'}, barMaxWidth: 22}, {name: 'Proposed', type: 'bar', data: nw, itemStyle: {color: '#0f766e'}, barMaxWidth: 22}]}, true); }
function propQueue() { const ps = Object.entries(LIVE.props).filter(([, p]) => p.status === 'Submitted'); if (!ps.length) return '';
  return `<div class="card" style="margin-top:16px"><h2>Target change proposals</h2><table><thead><tr><th>Proposed by</th><th>Scenario</th><th>Branch</th><th class="n">Current</th><th class="n">Proposed</th><th>Submitted</th><th></th></tr></thead><tbody>
   ${ps.map(([uid, p]) => `<tr><td>${esc(nm(uid))}</td><td>${esc(p.name)}</td><td>${esc(p.scopeLabel)}</td><td class="n">${inr(p.current)}</td><td class="n">${inr(p.proposed)}</td><td>${when(p.updatedAt)}</td><td><button class="btn sm pri" data-papprove="${esc(uid)}">Approve</button> <button class="btn sm" data-preject="${esc(uid)}">Request changes</button></td></tr>`).join('')}</tbody></table>
   <p class="sm mut">Approving applies the customer-level changes and any top-down target change to the approved budget, recorded with your name and time.</p></div>`; }
async function approveProp(uid) { const p = LIVE.props[uid]; const cur = LIVE.targets || {targets: {}, adj: {}, history: []}; const adj = {...(cur.adj || {})};
  Object.entries(p.adj || {}).forEach(([k, f]) => adj[k] = (adj[k] || 1) * f); const at = nowISO();
  await ENV.db.doc('targets/current').set({targets: {...(cur.targets || {}), ...(p.targets || {})}, adj, consol: cur.consol ?? D.consol, history: [...(cur.history || []), {a: 'Approved scenario “' + p.name + '”', by: ENV.uid, at, note: p.scopeLabel + ': ' + inr(p.current) + ' → ' + inr(p.proposed)}].slice(-60)});
  await ENV.db.doc('proposals/' + uid).update({status: 'Approved', reviewedBy: ENV.uid, reviewedAt: at, history: [...(p.history || []), {a: 'Approved', by: ENV.uid, at}].slice(-40)}); }

// ---------------- static review content ----------------
function varView() { const t = totalsFY28Fixed();
  const rows = VAR(t);
  return `<div class="card"><div class="scroll"><table><thead><tr><th>Variance</th><th>What changed</th><th>Why — confirmed vs assumption</th><th>Financial impact</th><th>Owner</th><th>Recommended action</th><th>Decision required</th></tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="sm">${i === 0 ? '<b>' + c + '</b>' : c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`; }
function totalsFY28Fixed() { const keep = {fy: S.fy, dept: S.dept}; S.fy = 'FY28'; S.dept = 'all'; const t = build(); S.fy = keep.fy; S.dept = keep.dept; const rev = sum(t.T), gp = rev - sum(t.cT); let oh = 0; for (const m of Object.values(D.bumeta)) oh += (m.overhead || 0) * ((m.consol ?? 1) < 1 ? LIVE_CONSOL() : 1);
  const ind = [...t.kids.values()].find(k => k.name === D.depts[0]); const un = ind ? [...ind.kids.values()].find(k => k.ua) : null; return {rev, gp, np: gp - oh, ind: ind ? sum(ind.T) : 0, indUn: un ? sum(un.T) : 0}; }
function regView() {
  const keep = {fy: S.fy}; const recs = []; let bad = 0, noOwn = 0;
  const visit = (n, p) => { const T = ms(n.T); const ks = sum([...n.kids.values()].map(k => ms(k.T))); const ok = !n.kids.size || Math.abs(ks - T) < 1; if (!ok) bad++;
    const own = ownerOf(n); if (!own && n.lv >= 1 && n.lv <= 5 && !n.ua && n.name !== CONSOL && n.lv !== 3) noOwn++;
    if (n.lv <= 5) recs.push({n, p, T, A: ms(n.A), F: ms(n.F), own, ok}); for (const k of n.kids.values()) visit(k, n); };
  visit(TREE, null);
  return `<div class="g2e" style="margin-bottom:14px"><div class="card"><h2>Checks</h2><ul class="risks">
    <li><b class="${bad ? 'bad' : 'ok'}">${bad ? bad : '✓'}</b><span>${recs.length} lines checked: every parent equals its children plus any unallocated amount${bad ? ` — ${bad} do not reconcile` : ''}.</span></li>
    <li><b class="${noOwn ? 'bad' : 'ok'}">${noOwn}</b><span>lines without an accountable owner (regions are counted separately: none has a regional head).</span></li>
    <li><b class="warn">${recs.filter(r => r.n.ua).length}</b><span>unallocated lines, total ${inr(sum(recs.filter(r => r.n.ua).map(r => r.T)))}.</span></li>
    <li><b class="ok">✓</b><span>Customer names merged before allocation so revenue is counted once. Inter-unit transfers excluded: ${D.excluded.map(x => esc(x[0]) + ' ' + inr(x[1])).join(', ')}.</span></li>
    <li><b class="ok">✓</b><span>Shared responsibilities: contributors are listed on each division but revenue sits only on the accountable owner’s lines.</span></li></ul></div>
   <div class="card"><h2>Audit trail</h2><ul class="hist">${[...Object.values(LIVE.approved).map(a => ({at: a.at, t: `Approved ${a.dept} / ${a.owner} (${a.rows.length} rows)`, by: a.by})), ...((LIVE.targets?.history) || []).map(h => ({at: h.at, t: h.a + ' — ' + h.note, by: h.by}))].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30).map(h => `<li>${when(h.at)} · ${esc(h.t)} · ${esc(nm(h.by))}</li>`).join('') || '<li class="mut">No approvals recorded yet.</li>'}</ul></div></div>
   <div class="card"><div class="scroll" style="max-height:560px;overflow:auto"><table id="regT"><thead><tr><th>Target</th><th>Parent target</th><th>Owner</th><th>Contributors</th><th class="n">Budget</th><th class="n">Actual</th><th class="n">Forecast</th><th class="n">Gap</th><th>Status</th></tr></thead><tbody>
   ${recs.map(r => { const m = r.n.lv === 1 ? D.bumeta[r.n.name] : null; const line = r.n.lids.size === 1 ? D.lines[[...r.n.lids][0]] : null; return `<tr><td style="padding-left:${6 + r.n.lv * 12}px">${esc(r.n.name)}</td><td class="sm mut">${esc(r.p?.name || '—')}</td><td>${r.own ? esc(r.own) : (r.n.ua || r.n.lv === 0 ? '—' : '<span class="tag bad">Missing</span>')}</td><td class="sm">${esc((m?.contributors || []).join(', '))}</td><td class="n">${inr(r.T)}</td><td class="n">${r.A ? inr(r.A) : '—'}</td><td class="n">${inr(r.F)}</td><td class="n ${r.T - r.F > 1e5 ? 'bad' : ''}">${Math.abs(r.T - r.F) > 1e3 ? inr(r.T - r.F) : '—'}</td><td class="sm">${esc(m?.status || line?.status || (r.n.ua ? 'To allocate' : ''))}${r.ok ? '' : ' <span class="tag bad">does not reconcile</span>'}</td></tr>`; }).join('')}</tbody></table></div></div>`;
}
function missView() { return `<div class="card"><div class="scroll"><table><thead><tr><th>Missing input</th><th>Responsible</th><th>Team</th><th>Needed by</th></tr></thead><tbody>${MISS.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`; }
function procView() { return `<div class="g2e"><div class="card"><h2>Monthly budget review</h2><ol>${PROC.map(p => `<li style="margin-bottom:8px">${p}</li>`).join('')}</ol></div>
  <div class="card"><h2>How the upload and approval flow fits</h2><ol class="sm"><li>Owners download the template, fill one row per customer × product × month, and upload.</li><li>The page checks every row and lists errors by Excel row number; nothing saves until it is clean.</li><li>Owners preview approved vs proposed figures and submit.</li><li>An approver (Editor) reviews in Budget Review › Submissions and approves or requests changes.</li><li>Approval replaces that owner’s lines in the approved budget and is logged with name and time. Draft scenarios never change approved figures without approval.</li></ol></div></div>`; }


const VAR = t => [
 ['Plan profit vs group target', `Plan net profit ${inr(t.np)} vs target ${inr(D.profitTarget)}.`, 'Computed from the plan.', inr(t.np - D.profitTarget), D.org.ceo, 'Close the gap by owner: price, volume or overhead.', 'Accept a lower target or approve actions'],
 [`${D.depts[0]} target vs customers`, `Target ${inr(t.ind)}; ${inr(t.indUn)} not assigned to any customer.`, 'Computed from the allocation.', inr(t.indUn) + ' unallocated', D.bumeta[D.depts[0]]?.owner || '', 'Owners submit customer plans by Excel upload or online entry.', 'Keep, lower or assign the unallocated part'],
 ...(D.variance || [])];

// ---------------- routing + events ----------------
function go(p) { if (location.hash !== '#' + p) location.hash = p; else route(); }
function route() { const h = (location.hash || '#overview').slice(1); const p = ['overview', 'explorer', 'inputs', 'upload', 'forecasts', 'review'].includes(h) ? h : 'overview'; if (p !== 'overview') { S.od = null; drawer(null); } S.page = p;
  $$('section.page').forEach(s => s.classList.toggle('on', s.dataset.p === p)); $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.p === p)); render(); requestAnimationFrame(() => Object.values(CH).forEach(c => c.resize())); }
function render() { filterNote(); FILTERS.forEach(f => f()); const nb = $('#navBadge'); if (nb && D) { const n = pending(); nb.textContent = n || ''; nb.style.display = n ? '' : 'none'; }
  if (S.page === 'overview') overview(); else if (S.page === 'explorer') explorer(); else if (S.page === 'forecasts') forecasts(); else if (S.page === 'upload') upload(); else if (S.page === 'inputs') inputs(); else review(); }
let rq = 0; function refresh() { if (!D) return; cancelAnimationFrame(rq); rq = requestAnimationFrame(() => { rebuild(); render(); }); }
addEventListener('hashchange', route);
document.addEventListener('click', async e => {
  const t = e.target.closest('button,[data-go],label#drop') || e.target; const ds = t.dataset || {};
  if (t.dataset?.ot) { const n_ = OT.m[ds.ot]; S.ot[ds.ot] = !(S.ot[ds.ot] ?? ((S.otq || '').trim() ? !!n_?.kids.size : n_?.lv < S.depth)); otRender(); return; }
  if (t.id === 'dClose') { S.od = null; drawer(null); otRender(); return; }
  if (ds.od || (!t.closest?.('button') && e.target.closest('#otree tr[data-od]'))) { const id = ds.od || e.target.closest('#otree tr[data-od]').dataset.od; S.od = S.od === id && e.target.closest('#otree') ? null : id; drawer(S.od); otRender(); return; }
  if (t.closest?.('#basisSeg') && ds.v) { S.basis = ds.v; overview(); return; }
  if (t.closest?.('#depthSeg') && ds.v) { S.depth = +ds.v; S.ot = {}; otRender(); return; }
  if (t.id === 'otCol') { S.depth = 1; S.ot = {}; S.otq = ''; $('#oq').value = ''; otRender(); return; }
  if (t.id === 'exMore') { S.exAll = !S.exAll; exceptions(); return; }
  if (ds.exgo) { const v = ds.exgo; if (v.startsWith('o:')) { S.od = v; S.ot[v] = true; drawer(v); otRender(); $('#otree').closest('.card').scrollIntoView({behavior: RM ? 'auto' : 'smooth', block: 'start'}); } else if (v.startsWith('review:')) { S.rev = v.split(':')[1]; go('review'); } else openNode(v); return; }
  if (ds.portal === 'upload') { go('upload'); setTimeout(() => $('#file')?.click(), 80); return; }
  if (ds.portal === 'entry') { S.entry = !S.entry; inputs(); if (S.entry) setTimeout(() => $('#entryWrap')?.scrollIntoView({behavior: RM ? 'auto' : 'smooth', block: 'start'}), 30); return; }
  if (ds.go) { const [p, sub] = ds.go.split(':'); if (sub) S.rev = sub; if (p === 'explorer') S.sel = TREE.id; go(p); return; }
  if (ds.open) { const v = ds.open; if (v.startsWith('review:')) { S.rev = v.split(':')[1]; go('review'); } else if (v === 'forecasts') go('forecasts'); else openNode(v); return; }
  if (ds.tw) { S.open[ds.tw] = !S.open[ds.tw]; explorer(); return; }
  if (ds.sel) { S.sel = ds.sel === S.sel && e.target.closest('#tree') ? null : ds.sel; const n = IDX[ds.sel]; if (n) { let p = n.parent; while (p) { S.open[p.id] = true; p = p.parent; } } explorer(); return; }
  if (t.id === 'pClose') { S.sel = null; explorer(); return; }
  if (ds.expsub) { const dn = n => { S.open[n.id] = true; for (const k of n.kids.values()) dn(k); }; dn(IDX[ds.expsub]); explorer(); return; }
  if (ds.scen) { const n = IDX[ds.scen]; const sc = n.lv === 0 ? 'company' : n.lv === 1 ? 'd|' + n.path[0] : n.lv === 2 ? 'dp|' + n.path[0] + '|' + n.path[1] : n.lv === 3 ? 'dr|' + n.path[0] + '|' + n.path[2] : 'do|' + n.path[0] + '|' + (n.path[3] === '(no owner)' ? '' : n.path[3]);
    SC_UI = {scope: sc, proposed: null, method: 'prop', manual: null, name: ''}; S.rev = 'scen'; go('review'); return; }
  if (t.id === 'expAll') { Object.values(IDX).forEach(n => { if (n.kids.size) S.open[n.id] = true; }); explorer(); return; }
  if (t.id === 'colAll') { S.open = {}; S.sel = null; explorer(); return; }
  if (t.closest?.('#exView') && ds.v) { setExView(ds.v); return; }
  if (t.closest?.('#perSeg') && ds.v) { S.per = ds.v; $$('#perSeg button').forEach(b => b.classList.toggle('on', b === t)); ovChart(); return; }
  if (t.closest?.('#perSeg2') && ds.v) { S.per2 = ds.v; $$('#perSeg2 button').forEach(b => b.classList.toggle('on', b === t)); ovLine('chTrend', S.per2, 'div'); return; }
  if (t.id === 'saveDueDate') {
    t.disabled = true;
    const division = $('#dateDept').value, date = $('#newDueDate').value, source = $('#dateSource').value;
    try {
      await ENV.db.setDate({division, date, source});
      D.org.due = {...D.org.due, [division]: date};
      review();
      $('#dateMessage').textContent = 'Due date saved.';
    } catch (error) {
      $('#dateMessage').textContent = error.message;
      t.disabled = false;
    }
    return;
  }
  if (ds.rt) { S.rev = ds.rt; review(); return; }
  if (ds.sf) { S.subFilter = ds.sf; review(); return; }
  if (ds.rv) { S.subSel = ds.rv; S.reviewRevision = LIVE.subs[ds.rv]?.updatedAt; review(); setTimeout(() => $('#rvNote')?.scrollIntoView({block: 'center', behavior: RM ? 'auto' : 'smooth'}), 50); return; }
  if (ds.approve) { t.disabled = true; try { await approve(ds.approve, $('#rvNote')?.value || ''); toast('Approved and saved — the approved budget now uses these figures.'); } catch (er) { $('#rvMsg').textContent = 'Not saved: ' + (er.message || er.code); t.disabled = false; } return; }
  if (ds.reqchg) { try { await reqChanges(ds.reqchg, $('#rvNote')?.value || ''); toast('Changes requested — saved and visible to the submitter.'); } catch (er) { $('#rvMsg').textContent = 'Not saved: ' + (er.message || er.code); } return; }
  if (ds.papprove) { try { await approveProp(ds.papprove); toast('Scenario approved — targets updated and logged.'); } catch (er) { alertMsg('Not saved: ' + (er.message || er.code)); } return; }
  if (ds.preject) { const p = LIVE.props[ds.preject]; try { await ENV.db.doc('proposals/' + ds.preject).update({status: 'Changes requested', history: [...(p.history || []), {a: 'Changes requested', by: ENV.uid, at: nowISO()}]}); } catch (er) { alertMsg('Not saved'); } return; }
  if (t.id === 'dlT' || t.id === 'dlT2') { const m = $(t.id === 'dlT2' ? '#dlMsg2' : '#dlMsg'); if (!ENV.dl) { m.textContent = 'Downloads are not available in this view.'; return; }
    try { const b = window.claude?.privateBudget ? privateTemplate() : await (await fetch('AirLife_Budget_Input_Template_FY28.xlsx')).blob(); await ENV.dl.save({filename: 'AirLife_Budget_Input_Template_FY28.xlsx', data: b}); UP.step = Math.max(UP.step, 2); if (S.page === 'upload') upload(); toast('Template saved to your downloads.'); }
    catch (er) { m.textContent = er.code === 'declined' ? 'Download cancelled.' : 'Download failed (' + (er.code || er.message) + ').'; } return; }
  if (t.id === 'saveDraftUp' || t.id === 'submitUp') { const ok = UP.res.ok; const st = t.id === 'submitUp' ? 'Submitted' : 'Draft'; t.disabled = true;
    try { await writeSub(st, ok, {owner: ok[0][3], dept: ok[0][0], file: UP.file}); UP.msg = st === 'Submitted' ? 'Submitted for review — saved.' : 'Draft saved.'; UP.step = st === 'Submitted' ? 7 : 5; DRAFT = null; }
    catch (er) { UP.msg = 'Not saved: ' + (er.message || er.code); } upload(); return; }
  if (t.id === 'eLoad') { const d = $('#eDept').value, o = $('#eOwner').value; if (!o) { $('#eMsg').textContent = 'Choose the owner first.'; return; }
    const rows = approvedRows().filter(r => r.d === d && r.o === o); DRAFT = {dept: d, owner: o, rows: rows.map(r => [r.d, r.p, r.r, r.o, r.c, r.m, r.v, r.a, r.k, r.u, null, null, ''])}; inputs(); return; }
  if (t.id === 'eAdd') { const it = {dept: $('#eDept').value, owner: $('#eOwner').value, cust: $('#eCust').value.trim(), prod: $('#eProd').value, unit: $('#eUnit').value, region: $('#eReg').value, asp: $('#eAsp').value, cost: $('#eCost').value, comment: $('#eCom').value, fy: 'FY 2027-28'};
    const items = MON.map((m, i) => ({...it, row: i + 1, month: m + '-' + (i < 9 ? '2027' : '2028'), vol: $('#eM' + i).value})).filter(x => x.vol !== '' && +x.vol !== 0);
    if (!items.length) { $('#eMsg').textContent = 'Enter at least one monthly volume.'; return; }
    const v = validate(items); if (v.E.length) { $('#eMsg').innerHTML = '<span class="bad">' + v.E.map(x => esc(x.field + ': ' + x.msg)).slice(0, 4).join(' · ') + '</span>'; return; }
    DRAFT.dept = it.dept; DRAFT.owner = it.owner; DRAFT.rows.push(...v.ok); inputs(); $('#eMsg').innerHTML = v.W.length ? '<span class="warn">' + esc(v.W[0].msg) + '</span>' : 'Added.'; return; }
  if (ds.rm) { DRAFT.rows = DRAFT.rows.filter(a => [a[4], a[1], a[2], a[9], a[7], a[8]].join('|') !== ds.rm); inputs(); return; }
  if (t.id === 'eSave' || t.id === 'eSubmit') { const st = t.id === 'eSubmit' ? 'Submitted' : 'Draft'; DRAFT.dept = $('#eDept').value; DRAFT.owner = $('#eOwner').value;
    if (!DRAFT.owner) { $('#eSaveMsg').textContent = 'Choose who you are submitting as.'; return; }
    const re = validate(DRAFT.rows.map((a, i) => ({row: i + 1, fy: 'FY 2027-28', dept: a[0], prod: a[1], region: a[2], owner: DRAFT.owner, cust: a[4], month: MON[a[5]] + '-' + (a[5] < 9 ? '2027' : '2028'), vol: a[6], asp: a[7], cost: a[8], unit: a[9], comment: a[12]})));
    if (re.E.length) { $('#eSaveMsg').innerHTML = '<span class="bad">' + re.E.length + ' problem(s): ' + esc(re.E[0].field + ' — ' + re.E[0].msg) + '</span>'; return; }
    t.disabled = true; try { await writeSub(st, re.ok, {owner: DRAFT.owner, dept: DRAFT.dept, file: 'entered directly'}); $('#eSaveMsg').textContent = st === 'Submitted' ? 'Submitted for review — saved.' : 'Draft saved.'; } catch (er) { $('#eSaveMsg').textContent = 'Not saved: ' + (er.message || er.code); } t.disabled = false; return; }
  if (t.id === 'scApply') { readScen(); const r = computeScen(SC_UI.scope, SC_UI.proposed * 1e7, SC_UI.method, SC_UI.manual); SCEN = {name: SC_UI.name || 'Unsaved scenario', adj: r.adj, targets: r.targets}; S.ver = 'scenario'; S.fy = 'FY28'; refresh(); $('#scMsg').textContent = 'Applied as the “Scenario” budget version. Approved figures are unchanged.'; return; }
  if (t.id === 'scSave' || t.id === 'scSubmit') { readScen(); const r = computeScen(SC_UI.scope, SC_UI.proposed * 1e7, SC_UI.method, SC_UI.manual); const label = scopeOptions().find(o => o[0] === SC_UI.scope)?.[1] || SC_UI.scope;
    const body = {name: SC_UI.name || 'Scenario', scope: SC_UI.scope, scopeLabel: label, method: SC_UI.method, current: r.current, proposed: r.proposed, adj: r.adj, targets: r.targets, updatedAt: nowISO()};
    try { if (t.id === 'scSave') { await ENV.db.doc('data/users/' + ENV.uid + '/scenario').set(body); $('#scMsg').textContent = 'Saved privately (only you can see it).'; }
      else { const prev = LIVE.props[ENV.uid]; await ENV.db.doc('proposals/' + ENV.uid).set({...body, uid: ENV.uid, status: 'Submitted', history: [...(prev?.history || []), {a: 'Submitted', by: ENV.uid, at: nowISO()}].slice(-40)}); $('#scMsg').textContent = 'Submitted for approval. Approved figures stay unchanged until an approver accepts it.'; } }
    catch (er) { $('#scMsg').textContent = 'Not saved: ' + (er.message || er.code); } return; }
});
function privateTemplate() {
  const header = ['Financial Year','Department','Region','Employee / Owner','Customer','Product','Unit of Measure','Month','Planned Volume','Planned ASP','Revenue Target','Cost per Unit','Expected Gross Profit','Comments'];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([header]), 'Budget input');
  const instructions = [['One row per customer, product and month. Month example: Apr-2027.'],
    ['Use only your assigned division and owner. You can leave calculated columns blank.'],
    ['Division','Owner'], ...(ENV.pairs || []), ['Product','Valid units'],
    ...Object.entries(D.products).map(([p,u]) => [p,u.join(', ')]),
    ['Allowed regions'], ...D.regions.map(region => [region])];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(instructions), 'How to fill');
  return new Blob([XLSX.write(workbook,{type:'array',bookType:'xlsx'})],
    {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function readScen() { SC_UI.scope = $('#scScope').value; SC_UI.proposed = parseFloat($('#scVal').value) || 0; SC_UI.method = $('#scMeth').value; SC_UI.name = $('#scName').value;
  if (SC_UI.method === 'manual') { SC_UI.manual = SC_UI.manual || {}; $$('[data-man]').forEach(i => SC_UI.manual[i.dataset.man] = parseFloat(i.value) * 1e7); } }
function alertMsg(m) { $('#dbNote').innerHTML = `<div class="note">${esc(m)}</div>`; }
document.addEventListener('change', e => { const t = e.target;
  if (t.id === 'file') handleFile(t.files[0]);
  if (['scScope', 'scMeth'].includes(t.id)) { const keepV = t.id === 'scMeth'; readScen(); if (!keepV) SC_UI.proposed = null; if (SC_UI.method !== 'manual') SC_UI.manual = null; review(); }
  if (t.id === 'scVal' || t.dataset?.man) { readScen(); review(); }
  if (t.id === 'eDept' || t.id === 'eOwner') { DRAFT.dept = $('#eDept').value; DRAFT.owner = $('#eOwner').value; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.od) { S.od = null; drawer(null); if (S.page === 'overview') otRender(); } });
document.addEventListener('input', e => { if (e.target.id === 'oq') { S.otq = e.target.value; clearTimeout(window._oqt); window._oqt = setTimeout(otRender, 120); return; } if (e.target.id === 'q') { S.search = e.target.value; clearTimeout(window._qt); window._qt = setTimeout(explorer, 150); } });
['dragover', 'dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { const d = e.target.closest?.('#drop'); if (!d) return; e.preventDefault(); d.classList.toggle('over', ev === 'dragover'); if (ev === 'drop') handleFile(e.dataTransfer.files[0]); }));
addEventListener('claude:export', e => { if (!TREE) return; const rows = []; const v = n => { rows.push({Line: n.path.join(' › ') || 'Company', Owner: ownerOf(n), Target: inr(ms(n.T)), Actual: inr(ms(n.A)), Forecast: inr(ms(n.F))}); for (const k of n.kids.values()) v(k); }; v(TREE); e.detail.setRows('#tree', rows); });

// test hook (read-only view of the model for automated checks)
if (!window.claude?.privateBudget) window.__dbg = () => ({OTG, OTC, OT, TREE, D, S, ms, sum, shareOf, deptStatus, CH});
// ---------------- boot ----------------
(async () => {
  const H = window.claude?.hot;
  try { D = await (await fetch('data.json')).json(); } catch (e) { document.querySelector('main').innerHTML = '<div class="note">Budget data could not be loaded.</div>'; return; }
  BASE = D.rows.map(R);
  commercialStatuses = new Map(BASE.flatMap(r => {
    const label = D.lines[r.lid]?.commercialStatus;
    return ['Confirmed', 'Offer pending'].includes(label) ? [[key(r), label]] : [];
  }));

  setupFilters();
  const start = d => { if (d && d.fy) Object.assign(S, {fy: d.fy, q: d.q, m: d.m, dept: d.dept, ver: d.ver === 'scenario' ? 'approved' : d.ver, open: d.open || {}, sel: d.sel, rev: d.rev || 'subs'}); rebuild(); route(); };
  H?.snapshot?.(() => ({fy: S.fy, q: S.q, m: S.m, dept: S.dept, ver: S.ver, open: S.open, sel: S.sel, rev: S.rev}));
  if (H?.ready) H.ready(start); else start(H?.data);
  if (!window.echarts) { const t0 = Date.now(); const iv = setInterval(() => { if (window.echarts || Date.now() - t0 > 20000) { clearInterval(iv); render(); } }, 300); }
  initEnv().catch(e => { $('#who').textContent = 'Unable to connect'; alertMsg(e.message); });
})();
}
