import { BRAND as B, esc, clip, markSvg, verdictColor, scoreHex, embeddedFonts } from './brand.js';
import { roastLines, closer } from './roast.js';
import { compare } from './versus.js';
import { wrap } from './terminal.js';

const W = 1200;
const H = 630;

function frame(inner, { date }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="golive Launch Card">
<defs><style>${embeddedFonts()}</style></defs>
<rect width="${W}" height="${H}" fill="${B.ink}"/>
${markSvg(64, 52, 44)}
<text x="122" y="84" font-family="${B.sans}" font-size="30" font-weight="700" fill="${B.paper}" letter-spacing="-0.5">golive</text>
<text x="${W - 64}" y="82" text-anchor="end" font-family="${B.mono}" font-size="18" fill="${B.muted}">${esc(date)}</text>
${inner}
<line x1="64" y1="548" x2="${W - 64}" y2="548" stroke="${B.line}" stroke-width="1"/>
<text x="64" y="590" font-family="${B.sans}" font-size="24" font-weight="600" fill="${B.paper}">Don't launch. <tspan fill="${B.lime}">golive.</tspan></text>
<text x="${W - 64}" y="590" text-anchor="end" font-family="${B.mono}" font-size="19" fill="${B.muted}">npx golive-cli yoursite.com</text>
</svg>
`;
}

function pill(x, y, verdict) {
  const w = verdict === 'CAUTION' ? 150 : verdict === 'NO-GO' ? 128 : 76;
  return `<rect x="${x}" y="${y}" width="${w}" height="44" rx="22" fill="${verdictColor(verdict)}"/>
<text x="${x + w / 2}" y="${y + 30}" text-anchor="middle" font-family="${B.sans}" font-size="22" font-weight="700" fill="${B.ink}" letter-spacing="0.5">${verdict}</text>`;
}

function scoreBlock(report, x, y, size = 200) {
  const color = verdictColor(report.verdict);
  const digits = String(report.score);
  const approxW = digits.length * size * 0.58;
  return `<text x="${x - 8}" y="${y}" font-family="${B.sans}" font-size="${size}" font-weight="700" fill="${color}" letter-spacing="-8">${digits}</text>
<text x="${x + approxW + 6}" y="${y}" font-family="${B.sans}" font-size="${size * 0.17}" font-weight="500" fill="${B.muted}">/100</text>`;
}

export function launchCard(report, { date = fmtDate(report.scannedAt), roast = false } = {}) {
  const left = `
<text x="64" y="178" font-family="${B.sans}" font-size="46" font-weight="700" fill="${B.paper}" letter-spacing="-1">${esc(clip(report.target, 24))}</text>
<text x="64" y="216" font-family="${B.sans}" font-size="21" fill="${B.muted}">${esc(clip(report.title || report.url, 44))}</text>
${scoreBlock(report, 64, 428)}
${pill(64, 458, report.verdict)}
<text x="${64 + (report.verdict === 'CAUTION' ? 150 : report.verdict === 'NO-GO' ? 128 : 76) + 20}" y="488" font-family="${B.sans}" font-size="22" fill="${B.muted}">Grade <tspan fill="${B.paper}" font-weight="700">${report.grade}</tspan></text>`;

  let right;
  if (roast) {
    const lines = roastLines(report, 2);
    const quote = lines.length ? lines : [closer(report.score)];
    let y = 186;
    right = `<rect x="640" y="128" width="496" height="384" rx="20" fill="${B.panel}" stroke="${B.line}"/>`;
    right += `<text x="672" y="${y}" font-family="${B.sans}" font-size="20" font-weight="600" fill="${B.red}">Roasted</text>`;
    y += 44;
    for (const q of quote) {
      const qLines = wrap(q, 36);
      if (y + (qLines.length - 1) * 34 > 430) break;
      for (const line of qLines) {
        right += `<text x="672" y="${y}" font-family="${B.sans}" font-size="25" font-weight="500" fill="${B.paper}">${esc(line)}</text>`;
        y += 34;
      }
      y += 18;
    }
    const closing = wrap(closer(report.score), 44).slice(0, 2);
    closing.forEach((line, i) => {
      right += `<text x="672" y="${490 - (closing.length - 1 - i) * 24}" font-family="${B.sans}" font-size="19" font-style="italic" fill="${B.muted}">${esc(line)}</text>`;
    });
  } else {
    const cats = report.categories.slice(0, 7);
    const rowH = Math.min(56, 360 / Math.max(1, cats.length));
    right = '';
    cats.forEach((cat, i) => {
      const y = 160 + i * rowH;
      const color = scoreHex(cat.score);
      const bw = 456;
      right += `<text x="680" y="${y}" font-family="${B.sans}" font-size="21" fill="${B.paper}">${esc(cat.label)}</text>
<text x="${680 + bw}" y="${y}" text-anchor="end" font-family="${B.mono}" font-size="21" font-weight="700" fill="${color}">${cat.score}</text>
<rect x="680" y="${y + 12}" width="${bw}" height="8" rx="4" fill="${B.line}"/>
<rect x="680" y="${y + 12}" width="${Math.max(8, (bw * cat.score) / 100)}" height="8" rx="4" fill="${color}"/>`;
    });
  }
  return frame(left + right, { date });
}

export function versusCard(a, b, { date = fmtDate(a.scannedAt) } = {}) {
  const cmp = compare(a, b);
  const side = (r, x, anchor) => {
    const color = verdictColor(r.verdict);
    return `<text x="${x}" y="168" text-anchor="${anchor}" font-family="${B.sans}" font-size="34" font-weight="700" fill="${B.paper}">${esc(clip(r.target, 22))}</text>
<text x="${x}" y="300" text-anchor="${anchor}" font-family="${B.sans}" font-size="140" font-weight="700" fill="${color}" letter-spacing="-6">${r.score}</text>
<text x="${x}" y="340" text-anchor="${anchor}" font-family="${B.sans}" font-size="22" font-weight="700" fill="${color}">${r.verdict} <tspan fill="${B.muted}" font-weight="400">· grade ${r.grade}</tspan></text>`;
  };
  let inner = side(a, 64, 'start') + side(b, W - 64, 'end');
  inner += `<text x="${W / 2}" y="270" text-anchor="middle" font-family="${B.sans}" font-size="40" font-weight="500" fill="${B.muted}">vs</text>`;
  // Butterfly rows: category label in the middle, each site's bar grows outward.
  const rows = cmp.rows.slice(0, 7);
  const half = 290;
  const gap = 84;
  const cx = W / 2;
  rows.forEach((r, i) => {
    const y = 380 + i * 22;
    const av = r.a ?? 0;
    const bv = r.b ?? 0;
    const aw = Math.max(4, (half * av) / 100);
    const bw = Math.max(4, (half * bv) / 100);
    const aWin = av > bv;
    const bWin = bv > av;
    inner += `<text x="${cx}" y="${y + 9}" text-anchor="middle" font-family="${B.sans}" font-size="14" fill="${B.muted}">${esc(r.label)}</text>
<rect x="${cx - gap - aw}" y="${y}" width="${aw}" height="10" rx="3" fill="${aWin ? B.lime : B.line}"/>
<rect x="${cx + gap}" y="${y}" width="${bw}" height="10" rx="3" fill="${bWin ? B.lime : B.line}"/>
<text x="${cx - gap - half - 12}" y="${y + 10}" text-anchor="end" font-family="${B.mono}" font-size="14" fill="${aWin ? B.lime : B.paper}">${r.a ?? '–'}</text>
<text x="${cx + gap + half + 12}" y="${y + 10}" font-family="${B.mono}" font-size="14" fill="${bWin ? B.lime : B.paper}">${r.b ?? '–'}</text>`;
  });
  return frame(inner, { date });
}

export function badge(report, { label = 'golive' } = {}) {
  const value = `${report.score} ${report.grade}`;
  const lw = 16 + label.length * 7 + 14;
  const vw = 14 + value.length * 7.4;
  const total = lw + vw;
  const fill = verdictColor(report.verdict);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="20" role="img" aria-label="${label}: ${value}">
<title>${label}: ${report.score}/100, ${report.verdict}</title>
<clipPath id="r"><rect width="${total}" height="20" rx="4"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="${B.ink}"/><rect x="${lw}" width="${vw}" height="20" fill="${fill}"/></g>
<circle cx="10" cy="10" r="4" fill="${B.lime}"/>
<g font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="19" y="14" fill="${B.paper}">${label}</text>
<text x="${lw + vw / 2}" y="14" text-anchor="middle" fill="${B.ink}" font-weight="bold">${value}</text>
</g></svg>
`;
}

// shields.io endpoint format, for people who prefer dynamic badges.
export function shieldsEndpoint(report) {
  return {
    schemaVersion: 1,
    label: 'golive',
    message: `${report.score} ${report.grade}`,
    color: report.verdict === 'GO' ? 'C6F135' : report.verdict === 'CAUTION' ? 'FFB020' : 'FF5A47',
    labelColor: '0E1110',
  };
}

function fmtDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
