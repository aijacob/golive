// Brand primitives shared by the Launch Card, badges and the logo files.
import fs from 'node:fs';

let fontCss = null;
// Embedded so cards render with the right type everywhere, including PNG exports (fonts are SIL OFL 1.1).
export function embeddedFonts() {
  if (fontCss !== null) return fontCss;
  const face = (family, weight, file) => {
    try {
      const data = fs.readFileSync(new URL(`./fonts/${file}`, import.meta.url)).toString('base64');
      return `@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${data}) format('woff2')}`;
    } catch {
      return '';
    }
  };
  fontCss = [
    face('Space Grotesk', '400 500', 'space-grotesk-latin-500-normal.woff2'),
    face('Space Grotesk', '600 700', 'space-grotesk-latin-700-normal.woff2'),
    face('JetBrains Mono', 400, 'jetbrains-mono-latin-400-normal.woff2'),
    face('JetBrains Mono', 700, 'jetbrains-mono-latin-700-normal.woff2'),
  ].join('');
  return fontCss;
}
export const BRAND = {
  ink: '#0E1110',
  panel: '#161A18',
  line: '#2A302D',
  paper: '#F4F2EC',
  muted: '#8A918C',
  lime: '#C6F135',
  amber: '#FFB020',
  red: '#FF5A47',
  sans: "'Space Grotesk', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
  mono: "'JetBrains Mono', 'SFMono-Regular', Consolas, 'Liberation Mono', monospace",
};

export function verdictColor(verdict) {
  return verdict === 'GO' ? BRAND.lime : verdict === 'CAUTION' ? BRAND.amber : BRAND.red;
}

export function scoreHex(score) {
  return score >= 85 ? BRAND.lime : score >= 65 ? BRAND.amber : BRAND.red;
}

// The golive mark: a lime tile, an almost-closed score ring, and a go arrow.
export function markPaths({ tile = BRAND.lime, ink = BRAND.ink } = {}) {
  return [
    `<rect width="100" height="100" rx="24" fill="${tile}"/>`,
    `<path d="M50 21 A29 29 0 1 1 29.49 29.49" fill="none" stroke="${ink}" stroke-width="9" stroke-linecap="round"/>`,
    `<path d="M44 39 L44 61 L62 50 Z" fill="${ink}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>`,
  ].join('');
}

export function markSvg(x, y, size, opts) {
  return `<g transform="translate(${x} ${y}) scale(${size / 100})">${markPaths(opts)}</g>`;
}

export function esc(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function clip(s = '', n) {
  s = String(s);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
