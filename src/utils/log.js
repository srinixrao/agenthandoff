// Minimal styled output. Honors NO_COLOR and non-TTY streams.
const useColor = (stream) => Boolean(stream?.isTTY) && !process.env.NO_COLOR && process.env.TERM !== 'dumb';

export function createIO({ stdout = process.stdout, stderr = process.stderr, quiet = false } = {}) {
  const paint = (stream) => (code) => (s) => (useColor(stream) ? `\x1b[${code}m${s}\x1b[0m` : String(s));
  const o = paint(stdout);
  const e = paint(stderr);
  return {
    c: { green: o(32), yellow: o(33), red: o(31), dim: o(2), bold: o(1), cyan: o(36) },
    /** Primary output (prompts, JSON). Printed even with --quiet. */
    out: (s = '') => stdout.write(`${s}\n`),
    info: (s = '') => { if (!quiet) stdout.write(`${s}\n`); },
    warn: (s) => { if (!quiet) stderr.write(`${e(33)('!')} ${s}\n`); },
    error: (s) => stderr.write(`${e(31)('x')} ${s}\n`),
  };
}
