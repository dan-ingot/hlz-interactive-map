// Sheet -> public/data.json. Writes nothing if validation fails.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parseCsv } from './csv.mjs';
import { transform } from './transform.mjs';
import { addRoutes } from './routes.mjs';
import { SHEET_ID, TABS, sheetUrl } from './config.mjs';

const local = process.argv.includes('--local');

async function load(tab) {
  if (local) return parseCsv(await readFile(`sheet-import/${tab}.csv`, 'utf8'));
  if (!SHEET_ID) throw new Error('SHEET_ID is not set (see README)');
  const res = await fetch(sheetUrl(SHEET_ID, tab));
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || !type.includes('text/csv')) throw new Error(`Cannot read "${tab}". Is the sheet shared by link?`);
  // Google returns the first tab when a name does not exist; the column check catches that.
  return parseCsv(await res.text());
}

const [places, trips, stops] = await Promise.all(TABS.map(load));
const { data, errors, warnings } = transform({ places, trips, stops });

if (data) await addRoutes(data, warnings);
for (const w of warnings) console.warn(`warning: ${w}`);
if (!data) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error('\ndata.json was not changed.');
  process.exit(1);
}
await mkdir('public', { recursive: true });
await writeFile('public/data.json', JSON.stringify({ generatedAt: new Date().toISOString(), ...data }));
console.log(`public/data.json: ${data.places.length} places, ${data.trips.length} trips, ${warnings.length} warnings`);
