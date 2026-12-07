// Find/replace a delimited block inside a text file. Everything outside the markers is untouched.

export class MarkerError extends Error {
  constructor(msg) { super(msg); this.name = 'MarkerError'; }
}

/**
 * Insert or replace `body` between `start` and `end` markers.
 * @param {string} text normalized (\n) file content
 * @param {{heading?: string}} [opts] heading placed above the block when it is appended
 * @returns {{text: string, action: 'appended'|'updated'|'unchanged'}}
 */
export function upsertBlock(text, start, end, body, opts = {}) {
  const src = text ?? '';
  const s = src.indexOf(start);
  const e = src.indexOf(end);
  const block = `${start}\n${body.replace(/^\n+|\s+$/g, '')}\n${end}`;

  if (s === -1 && e === -1) {
    const base = src.replace(/\s+$/, '');
    const heading = opts.heading ? `${opts.heading}\n\n` : '';
    return { text: `${base ? `${base}\n\n` : ''}${heading}${block}\n`, action: 'appended' };
  }
  if (s === -1 || e === -1 || e < s) {
    throw new MarkerError(`Found only one of ${start} / ${end}. Fix or remove the broken marker and re-run.`);
  }
  if (src.indexOf(start, s + start.length) !== -1) {
    throw new MarkerError(`Found ${start} more than once. Remove the duplicate block and re-run.`);
  }
  const next = src.slice(0, s) + block + src.slice(e + end.length);
  return { text: next, action: next === src ? 'unchanged' : 'updated' };
}

export function readBlock(text, start, end) {
  if (!text) return null;
  const s = text.indexOf(start);
  const e = text.indexOf(end);
  if (s === -1 || e === -1 || e < s) return null;
  return text.slice(s + start.length, e).trim();
}

export const hasBlock = (text, start, end) => readBlock(text, start, end) !== null;
