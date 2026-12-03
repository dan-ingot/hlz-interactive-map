export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [header = [], ...body] = rows;
  const names = header.map((h) => h.replace(/^﻿/, '').trim());
  const records = body
    .filter((r) => r.some((v) => v.trim()))
    .map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] ?? '').trim()])));
  return { header: names, records };
}

export function toCsv(header, records) {
  const esc = (v) => (/[",\n]/.test(v ?? '') ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
  return [header, ...records.map((r) => header.map((h) => r[h]))]
    .map((r) => r.map(esc).join(',')).join('\n') + '\n';
}

export const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
