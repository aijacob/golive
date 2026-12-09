// 3-line tall block digits for the terminal score.
const FONT = {
  0: ['111', '101', '101', '101', '111'],
  1: ['110', '010', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '011', '001', '111'],
  4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'],
  7: ['111', '001', '001', '010', '010'],
  8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
};

export function bigNumber(n) {
  const digits = String(n).split('');
  const lines = ['', '', ''];
  digits.forEach((d, di) => {
    const rows = FONT[d];
    for (let line = 0; line < 3; line++) {
      const top = rows[line * 2];
      const bottom = rows[line * 2 + 1] || '000';
      let out = '';
      for (let col = 0; col < 3; col++) {
        const t = top[col] === '1';
        const b = bottom[col] === '1';
        const ch = t && b ? '█' : t ? '▀' : b ? '▄' : ' ';
        out += ch + ch;
      }
      lines[line] += out + (di < digits.length - 1 ? '  ' : '');
    }
  });
  return lines;
}
