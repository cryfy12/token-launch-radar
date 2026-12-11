// Token Launch Radar — entrypoint.
// Membaca snapshot beku, membangun board 200 baris, lalu menulis semua yang
// dibutuhkan penilai ke direktori output: board.json, data.js, dashboard/,
// screenshots/, dan dossier.json.
//
// Pemakaian:
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
// Tanpa --input, dibaca /input/snapshot.json; tanpa MAKEFUN_OUTPUT_DIR,
// ditulis ke /output. Hanya memakai pustaka standar Node.

import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-board.ts';
import { buildBoard } from './lib/model.ts';
import type { Snapshot } from './lib/model.ts';

function argValue(flag: string, fallback: string): string {
  const at = process.argv.indexOf(flag);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  return fallback;
}

function main(): void {
  const inputPath = argValue('--input', '/input/snapshot.json');
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const repoRoot = new URL('.', import.meta.url).pathname;

  const snapshot = JSON.parse(readFileSync(inputPath, 'utf8')) as Snapshot;
  const rows = buildBoard(snapshot);

  mkdirSync(outDir, { recursive: true });
  mkdirSync(join(outDir, 'dashboard'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });

  const board = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    rows,
  };
  writeFileSync(join(outDir, 'board.json'), JSON.stringify(board, null, 2) + '\n');

  // Data yang dibaca halaman dasbor: satu file JS, tanpa jaringan.
  const dataJs = `window.RADAR_DATA = ${JSON.stringify(board)};\n`;
  writeFileSync(join(outDir, 'dashboard', 'data.js'), dataJs);

  // Salin halaman dasbor apa adanya.
  const dashSrc = join(repoRoot, 'dashboard');
  for (const f of readdirSync(dashSrc)) {
    copyFileSync(join(dashSrc, f), join(outDir, 'dashboard', f));
  }

  // Salin screenshot apa adanya.
  const shotsSrc = join(repoRoot, 'screenshots');
  if (existsSync(shotsSrc)) {
    for (const f of readdirSync(shotsSrc)) {
      if (f.startsWith('.')) continue;
      copyFileSync(join(shotsSrc, f), join(outDir, 'screenshots', f));
    }
  }

  // Dossier yang dibaca juri — harus sama persis dengan yang ditulis
  // buildDossier dari direktori output ini.
  const dossier = buildDossier(outDir, { text_max_bytes: 65536 });
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  const watchCount = rows.filter((r) => r.tier === 'watchlist').length;
  const earlyCount = rows.filter((r) => r.tier === 'early').length;
  const derivCount = rows.filter((r) => r.tier === 'derivative').length;
  console.log(`board: ${rows.length} rows (watchlist ${watchCount}, early ${earlyCount}, derivative ${derivCount})`);
  console.log(`top: ${rows[0]?.name} $${rows[0]?.implied_value_usd.toLocaleString('en-US')}`);
  console.log(`wrote ${outDir}/board.json, dashboard/, screenshots/, dossier.json`);
}

main();
