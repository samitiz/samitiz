// Draws every README card as an animated SVG, in a dark and a light version, into assets/cards/.
// Live numbers come from GitHub's GraphQL API: run with GITHUB_TOKEN (or GH_TOKEN) set.
//   GH_TOKEN=$(gh auth token) node scripts/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const LOGIN = 'samitiz';
const OUT = new URL('../assets/cards/', import.meta.url);
const ICONS = JSON.parse(readFileSync(new URL('icons.json', import.meta.url)));
const FACE = readFileSync(new URL('face.txt', import.meta.url), 'utf8').trim().split('\n');

const PALETTES = {
  dark: { bg: '#0d1117', border: '#30363d', text: '#e6edf3', muted: '#8b949e', l: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'] },
  light: { invert: true, bg: '#ffffff', border: '#d0d7de', text: '#1f2328', muted: '#59636e', l: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'] },
};
const W = 840, T = 12; // card width, loop length in seconds
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const d = s => `style="animation-delay:${s.toFixed(2)}s"`;
let seed = 7; // seeded so the random squares do not change between daily runs
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ---------- data ----------
function streaks(days) { // days: [{date, count}] oldest first
  let best = { len: 0, start: 0 }, run = 0;
  days.forEach((x, i) => {
    run = x.count ? run + 1 : 0;
    if (run > best.len) best = { len: run, start: i - run + 1 };
  });
  let cur = 0, i = days.length - 1;
  if (i >= 0 && !days[i].count) i--; // today not counted yet is not a broken streak
  while (i >= 0 && days[i].count) { cur++; i--; }
  return { longest: best, current: cur };
}
assert.deepEqual(streaks([1, 1, 0, 1, 1, 1, 0].map(count => ({ count }))), { longest: { len: 3, start: 3 }, current: 3 });
assert.deepEqual(streaks([0, 0].map(count => ({ count }))), { longest: { len: 0, start: 0 }, current: 0 });

async function fetchCalendar() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) throw new Error('set GITHUB_TOKEN or GH_TOKEN');
  const query = `{ user(login: "${LOGIN}") { contributionsCollection { contributionCalendar {
    totalContributions weeks { contributionDays { date contributionCount contributionLevel } } } } } }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST', headers: { Authorization: `bearer ${token}`, 'User-Agent': 'profile-cards' }, body: JSON.stringify({ query }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  const cal = json.data.user.contributionsCollection.contributionCalendar;
  const LV = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
  const weeks = cal.weeks.map(w => w.contributionDays.map(x => ({ date: x.date, count: x.contributionCount, level: LV[x.contributionLevel] })));
  return { total: cal.totalContributions, weeks };
}

// ---------- svg frame ----------
const CSS = p => `
text{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace;fill:${p.text}}
.m{fill:${p.muted}} .b{font-weight:700} ${p.l.map((c, i) => `.l${i}{fill:${c}}`).join(' ')}
.fade{animation:fade ${T}s infinite backwards}
.drop{animation:drop ${T}s infinite backwards}
.flip{animation:flip ${T}s infinite backwards;transform-box:fill-box;transform-origin:center}
@keyframes fade{0%{opacity:0}5%,80%{opacity:1}88%,100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-40px)}6%{opacity:1;transform:none}80%{opacity:1}88%,100%{opacity:0}}
@keyframes flip{0%{transform:scaleX(0)}6%,80%{transform:scaleX(1)}88%,100%{transform:scaleX(0)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

function write(name, w, h, label, draw, extraCss = () => '') {
  for (const [mode, p] of Object.entries(PALETTES)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<style>${CSS(p)}${extraCss(p)}</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="8" fill="${p.bg}" stroke="${p.border}"/>
${draw(p)}
</svg>\n`;
    writeFileSync(new URL(`${name}-${mode}.svg`, OUT), svg);
  }
}
const title = (s, x = 30, y = 36) => `<text x="${x}" y="${y}" font-size="14" class="b">${esc(s)}</text>`;
const sq = (x, y, s, cls, extra = '') => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${s > 8 ? 2 : 1}" class="${cls}" ${extra}/>`;

// ---------- cards ----------
const FONT = { // 5x7
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
};

function header(cal) {
  // name as a lit-up contribution graph
  const cols = [];
  for (const ch of 'USAMA MALOOK') {
    if (ch === ' ') { cols.push(0, 0); continue; }
    for (let x = 0; x < 5; x++) cols.push(FONT[ch].reduce((m, row, y) => m | (row[x] === '1') << y, 0));
    cols.push(0);
  }
  cols.pop();
  const grid = [0, 0, ...cols, 0, 0]; // two blank columns each side
  const C = 7, nx = 270, ny = 62;
  const nameCells = [];
  grid.forEach((bits, x) => {
    for (let y = 0; y < 9; y++) {
      const on = y > 0 && y < 8 && (bits >> (y - 1)) & 1;
      const start = rand() < 0.35 ? 0 : 1 + Math.floor(rand() * 4);
      nameCells.push(sq(nx + x * C, ny + y * C, 6, `n${start}${on ? 1 : 0} l${on ? 4 : 0}`, d(0.2 + x * 0.015)));
    }
  });
  // light palette runs dark-on-light, so bright skin needs the low levels there
  const face = p => FACE.map((row, y) => `<g class="fade" ${d(y * 0.04)}>${[...row].map((v, x) => v === '0' ? '' : sq(30 + x * 5, 35 + y * 5, 4, `l${p.invert ? 5 - v : v}`)).join('')}</g>`);
  const lines = [
    [`<text x="${nx}" y="50" font-size="12" class="m fade">${cal.total} contributions in the last year</text>`],
    [`<text x="${nx}" y="162" font-size="16" class="fade" ${d(1.6)}>AI engineer building agent platforms, MCP</text>`],
    [`<text x="${nx}" y="186" font-size="16" class="fade" ${d(1.75)}>systems and voice AI that run in production.</text>`],
    [`<text x="${nx}" y="220" font-size="13" class="m fade" ${d(1.9)}>Full Stack AI Engineer at Hyly.AI · Lahore, Pakistan</text>`],
  ];
  const nameCss = p => [0, 1, 2, 3, 4].flatMap(s => [0, 1].map(on => `.n${s}${on}{animation:n${s}${on} ${T}s infinite backwards}
@keyframes n${s}${on}{0%{opacity:0;fill:${p.l[s]}}6%,25%{opacity:1;fill:${p.l[s]}}35%,80%{opacity:1;fill:${p.l[on ? 4 : 0]}}88%,100%{opacity:0;fill:${p.l[on ? 4 : 0]}}}`)).join('\n');
  write('header', W, 270, 'Usama Malook, AI engineer building agent platforms, MCP systems and voice AI that run in production. Full Stack AI Engineer at Hyly.AI, Lahore, Pakistan.',
    p => face(p).join('\n') + '\n' + nameCells.join('') + '\n' + lines.join('\n'), nameCss);
}

const ABOUT = [
  'Full Stack AI Engineer at Hyly.AI: agent automation on MCP',
  'Autonomous Wiki Sync, shipped in 72 hours with Claude Code',
  'AI Command Center: three CRM products behind one AI client',
  'Echo, an AI telesales voice agent: 1,000+ calls a day',
  'Led a team of five at Dubizzle Labs: CRM, messaging, voice AI',
  'Started shipping software in 2021, from Lahore, Pakistan',
];
function about() {
  const y0 = 66, step = 30, gx = 40, len = (ABOUT.length - 1) * step;
  const rows = ABOUT.map((msg, i) => {
    const y = y0 + i * step, hash = createHash('sha1').update(msg).digest('hex').slice(0, 7);
    const head = i === 0 ? `<tspan class="l4">(HEAD -&gt; main) </tspan>` : '';
    return `<g class="fade" ${d(i * 0.55)}>${sq(gx - 5, y - 9, 10, 'l4')}<text x="${gx + 20}" y="${y}" font-size="13"><tspan class="m">${hash} </tspan>${head}${esc(msg)}</text></g>`;
  });
  write('about', W, y0 + len + 34, 'About: ' + ABOUT.join('. ') + '.', p =>
    `<text x="30" y="36" font-size="13" class="m">$ git log --oneline --graph</text>
<path d="M${gx} ${y0 - 4}V${y0 - 4 + len}" stroke="${p.l[2]}" stroke-width="2" stroke-dasharray="${len}" class="line"/>
${rows.join('\n')}`,
    () => `.line{animation:line ${T}s infinite backwards}@keyframes line{0%{stroke-dashoffset:${len};opacity:1}25%,80%{stroke-dashoffset:0;opacity:1}88%,100%{stroke-dashoffset:0;opacity:0}}`);
}

function stack() {
  const names = Object.keys(ICONS), tw = 88, th = 76, gap = 10, x0 = (W - (8 * tw + 7 * gap)) / 2;
  const tiles = names.map((n, i) => {
    const x = x0 + (i % 8) * (tw + gap), y = 54 + Math.floor(i / 8) * (th + gap);
    return `<g class="flip" ${d(i * 0.15)}><rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="6" class="l0"/>
<path transform="translate(${x + tw / 2 - 13} ${y + 12}) scale(${26 / 24})" d="${ICONS[n]}" class="ic"/>
<text x="${x + tw / 2}" y="${y + 62}" font-size="11" text-anchor="middle">${esc(n)}</text></g>`;
  });
  write('stack', W, 54 + 2 * th + gap + 26, 'Stack: ' + names.join(', '), () => title('Stack') + '\n' + tiles.join('\n'), p => `.ic{fill:${p.text}}`);
}

function stats(cal, days, s) {
  const years = Math.floor((Date.now() - Date.parse('2021-03-01')) / 3.15576e10);
  const items = [
    [cal.total, 'contributions', 'last 12 months'],
    [s.longest.len, 'longest streak', 'days in a row'],
    [days.filter(x => x.count).length, 'active days', 'last 12 months'],
    [years, 'years shipping', 'software'],
  ];
  const max = Math.max(...items.map(i => i[0])), C = 14, base = 230, colW = (W - 60) / 4;
  const towers = items.map(([v, a, b], t) => {
    const rows = Math.max(2, Math.round(10 * Math.log(v + 1) / Math.log(max + 1))), cx = 30 + colW * t + colW / 2, x0 = cx - 3 * C;
    const blocks = [];
    for (let r = 0; r < rows; r++) {
      blocks.push(`<g class="drop" ${d(t * 0.35 + r * 0.12)}>${[0, 1, 2, 3, 4, 5].map(c => sq(x0 + c * C, base - (r + 1) * C, 12, `l${1 + Math.min(3, Math.floor(r / 3))}`)).join('')}</g>`);
    }
    const top = base - rows * C;
    return blocks.join('') + `<text x="${cx}" y="${top - 12}" font-size="22" class="b fade" text-anchor="middle" ${d(t * 0.35 + rows * 0.12)}>${v.toLocaleString('en-US')}</text>
<text x="${cx}" y="${base + 24}" font-size="12" text-anchor="middle">${a}</text><text x="${cx}" y="${base + 40}" font-size="12" class="m" text-anchor="middle">${b}</text>`;
  });
  write('stats', W, base + 60, items.map(([v, a, b]) => `${v} ${a}, ${b}`).join('; '), () => title('Numbers') + '\n' + towers.join('\n'));
}

function streak(cal, days, s) {
  const C = 14, cols = cal.weeks.length, x0 = Math.round((W - cols * C + 3) / 2), y0 = 76;
  const fmt = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const months = [];
  const cells = cal.weeks.map((w, wi) => {
    const first = w[0].date;
    if (first.slice(8) <= '07' && wi < cols - 1) months.push(`<text x="${x0 + wi * C}" y="${y0 - 8}" font-size="11" class="m">${fmt(first).split(' ')[0]}</text>`);
    const dow0 = new Date(first + 'T00:00:00Z').getUTCDay();
    return `<g class="fade" ${d(wi * 0.03)}>${w.map((x, k) => sq(x0 + wi * C, y0 + (dow0 + k) * C, 11, `l${x.level}`)).join('')}</g>`;
  });
  // ring each day of the longest streak, one after another
  const pos = new Map();
  cal.weeks.forEach((w, wi) => { const dow0 = new Date(w[0].date + 'T00:00:00Z').getUTCDay(); w.forEach((x, k) => pos.set(x.date, [x0 + wi * C, y0 + (dow0 + k) * C])); });
  const run = days.slice(s.longest.start, s.longest.start + s.longest.len), stepT = Math.min(0.12, 3.5 / Math.max(1, run.length));
  const lit = run.map((x, i) => { const [x1, y1] = pos.get(x.date); return `<rect x="${x1 - 1}" y="${y1 - 1}" width="13" height="13" rx="3" class="lit" ${d(1.8 + i * stepT)}/>`; });
  const summary = s.longest.len
    ? `Longest streak: ${s.longest.len} days, ${fmt(run[0].date)} – ${fmt(run.at(-1).date)} · Current streak: ${s.current} day${s.current === 1 ? '' : 's'}`
    : 'No streak yet';
  write('streak', W, y0 + 7 * C + 52, `${cal.total} contributions in the last year. ${summary}.`, () =>
    title('Contributions') + `<text x="${W - 30}" y="36" font-size="12" class="m" text-anchor="end">${cal.total} in the last year</text>
${months.join('')}\n${cells.join('\n')}\n${lit.join('')}
<text x="${x0}" y="${y0 + 7 * C + 30}" font-size="12" class="m fade" ${d(1.8)}>${esc(summary)}</text>`,
    p => `.lit{fill:none;stroke:${p.text};stroke-width:1.5;animation:fade ${T}s infinite backwards}`);
}

export const PROJECTS = [
  ['echo', 'Echo', 'Dubizzle Labs', 'AI telesales voice agent: streaming speech-to-text and a LangChain dialogue engine', '1,000+ calls a day · 95% intent accuracy'],
  ['command-center', 'AI Command Center', 'Dubizzle Labs', 'MCP platform putting 3 CRM products behind one AI client', '3 CRMs → 1 client, shipped in a week'],
  ['loom', 'Loom', 'Dubizzle Labs', 'Multi-tenant WhatsApp and email platform on Socket.IO, Redis and RabbitMQ', '5,000+ conversations a day · 10+ brands'],
  ['wiki-sync', 'Autonomous Wiki Sync', 'Hyly.AI', 'Self-updating docs that re-sync Notion and source repos on every change', 'Shipped in 72 hours with Claude Code'],
];
function wrap(s, n) {
  const out = [''];
  for (const w of s.split(' ')) (out.at(-1) + ' ' + w).trim().length > n ? out.push(w) : out[out.length - 1] = (out.at(-1) + ' ' + w).trim();
  return out;
}
function projects() {
  PROJECTS.forEach(([slug, name, org, desc, metric], pi) => {
    const motif = [];
    for (let i = 0; i < 15; i++) motif.push(sq(330 + (i % 5) * 11, 24 + Math.floor(i / 5) * 11, 9, `l${1 + ((i * 7 + pi * 3) % 4)} fade`, d(0.1 + i * 0.08)));
    const desc2 = wrap(desc, 50).map((l, i) => `<text x="24" y="${82 + i * 18}" font-size="12.5">${esc(l)}</text>`).join('');
    write(`project-${slug}`, 410, 160, `${name} (${org}): ${desc}. ${metric}.`, () =>
      `${motif.join('')}<text x="24" y="40" font-size="16" class="b">${esc(name)}</text><text x="24" y="58" font-size="12" class="m">${esc(org)}</text>
${desc2}<text x="24" y="136" font-size="12.5" class="l4 b">${esc(metric)}</text>`,
      p => `.l4.b{fill:${p.l[4]}}`);
  });
}

export const LINKS = [['portfolio', 'Portfolio'], ['resume', 'Résumé'], ['github', 'GitHub'], ['linkedin', 'LinkedIn'], ['email', 'Email']];
function links() {
  LINKS.forEach(([slug, label], li) => {
    const dots = [0, 1, 2, 3].map(i => sq(16 + (i % 2) * 8, 13 + Math.floor(i / 2) * 8, 6, `l${2 + (i % 3)} fade`, d(li * 0.2 + i * 0.1))).join('');
    write(`link-${slug}`, 150, 44, label, () => `${dots}<text x="42" y="27" font-size="14">${esc(label)}</text>`);
  });
}

function footer() {
  const cmd = '$ git push origin main', cw = 8.4, x0 = 30;
  const typed = [...cmd].map((ch, i) => ch === ' ' ? '' : `<text x="${x0 + i * cw}" y="42" font-size="14" class="fade" ${d(i * 0.05)}>${esc(ch)}</text>`).join('');
  const label = 'Writing objects: ', bx = x0 + label.length * cw;
  const bar = Array.from({ length: 30 }, (_, i) => sq(bx + i * 12, 60, 10, 'l3 fade', d(1.4 + i * 0.06))).join('');
  write('footer', W, 124, 'git push origin main. Everything up-to-date.', () =>
    `${typed}<text x="${x0}" y="70" font-size="14" class="m fade" ${d(1.3)}>${label}</text>${bar}
<text x="${bx + 30 * 12 + 8}" y="70" font-size="14" class="m fade" ${d(3.2)}>100%</text>
<text x="${x0}" y="98" font-size="14" class="fade l4b" ${d(3.6)}>Everything up-to-date</text>`,
    p => `.l4b{fill:${p.l[4]}}`);
}

// ---------- run ----------
const cal = await fetchCalendar();
const days = cal.weeks.flat(), s = streaks(days);
mkdirSync(OUT, { recursive: true });
header(cal); about(); stack(); stats(cal, days, s); streak(cal, days, s); projects(); links(); footer();
console.log(`cards written: ${cal.total} contributions, longest streak ${s.longest.len}, current ${s.current}`);
