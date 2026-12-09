// Tiny ANSI helper. Respects NO_COLOR, FORCE_COLOR and non-TTY output.

let enabled = computeEnabled();

function computeEnabled() {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR && process.env.FORCE_COLOR !== '0') return true;
  return Boolean(process.stdout && process.stdout.isTTY);
}

export function setColor(on) {
  enabled = Boolean(on);
}

export function colorEnabled() {
  return enabled;
}

const wrap = (open, close) => (s) => (enabled ? `\x1b[${open}m${s}\x1b[${close}m` : String(s));
const rgb = (r, g, b) => (s) => (enabled ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[39m` : String(s));
const bgRgb = (r, g, b) => (s) => (enabled ? `\x1b[48;2;${r};${g};${b}m${s}\x1b[49m` : String(s));

export const c = {
  bold: wrap(1, 22),
  dim: wrap(2, 22),
  italic: wrap(3, 23),
  underline: wrap(4, 24),
  // Brand palette
  lime: rgb(198, 241, 53),
  amber: rgb(255, 176, 32),
  red: rgb(255, 90, 71),
  paper: rgb(244, 242, 236),
  muted: rgb(138, 145, 140),
  faint: rgb(84, 90, 86),
  sky: rgb(120, 200, 255),
  onLime: (s) => (enabled ? `\x1b[38;2;14;17;16m\x1b[48;2;198;241;53m${s}\x1b[49m\x1b[39m` : `[${s}]`),
  onAmber: (s) => (enabled ? `\x1b[38;2;14;17;16m\x1b[48;2;255;176;32m${s}\x1b[49m\x1b[39m` : `[${s}]`),
  onRed: (s) => (enabled ? `\x1b[38;2;14;17;16m\x1b[48;2;255;90;71m${s}\x1b[49m\x1b[39m` : `[${s}]`),
  bgFaint: bgRgb(30, 34, 32),
};

// Visible width of a string with ANSI codes removed.
// The command people should type next: "npx golive-cli" when they ran it through npx, "golive" when installed.
export function cmdName() {
  return process.env.npm_command === 'exec' || /[\\/]_npx[\\/]/.test(process.argv[1] || '') ? 'npx golive-cli' : 'golive';
}

export function visibleLength(s) {
  return String(s).replace(/\x1b\[[0-9;]*m/g, '').length;
}

export function padEnd(s, width) {
  const len = visibleLength(s);
  return len >= width ? s : s + ' '.repeat(width - len);
}

export function padStart(s, width) {
  const len = visibleLength(s);
  return len >= width ? s : ' '.repeat(width - len) + s;
}
