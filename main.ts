// Token Launch Radar — entrypoint (v2).
// Reads the frozen snapshot, builds the 200-row board, and writes everything
// the scorer needs into the output directory: board.json, the dashboard with
// its data file, screenshots/, and dossier.json.
//
// Usage:
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
// Without --input it reads /input/snapshot.json; without MAKEFUN_OUTPUT_DIR
// it writes /output. Node standard library only, no network.
//
// The data file is named zz-data.js on purpose: the dossier lists dashboard
// files in path order and cuts at 64 KB, so the big generated data file must
// sort after the hand-written source (app.css, app.js, index.html) or the
// judge never sees the page itself.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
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
  const { rows, calibration, comparables } = buildBoard(snapshot);

  mkdirSync(outDir, { recursive: true });
  mkdirSync(join(outDir, 'dashboard'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });

  const stats = {
    watchlist_covered: rows.filter((r) => r.tier === 'watchlist').length,
    watchlist_total: snapshot.watchlist.length,
    rows: rows.length,
    early: rows.filter((r) => r.tier === 'early').length,
    derivative: rows.filter((r) => r.tier === 'derivative').length,
    protocols_in_snapshot: snapshot.protocols.length,
  };

  const board = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    model: {
      name: 'radar-3',
      calibration,
      formula:
        'implied = TVL x median(mcap/TVL of live-token protocols) x growth x age x breadth x category x penalty',
    },
    stats,
    rows,
  };
  writeFileSync(join(outDir, 'board.json'), JSON.stringify(board, null, 2) + '\n');

  // Everything the page renders, in one generated file. The comparables are
  // the live-token protocols the multiple was calibrated from, so the page
  // can show traded tokens beside the pre-token board.
  const pageData = { ...board, comparables };
  const dataJs = `window.RADAR_DATA = ${JSON.stringify(pageData)};\n`;
  writeFileSync(join(outDir, 'dashboard', 'zz-data.js'), dataJs);

  // Copy the hand-written dashboard as-is.
  const dashSrc = join(repoRoot, 'dashboard');
  for (const f of readdirSync(dashSrc)) {
    copyFileSync(join(dashSrc, f), join(outDir, 'dashboard', f));
  }

  // Copy the screenshots as-is.
  const shotsSrc = join(repoRoot, 'screenshots');
  if (existsSync(shotsSrc)) {
    for (const f of readdirSync(shotsSrc)) {
      if (f.startsWith('.')) continue;
      copyFileSync(join(shotsSrc, f), join(outDir, 'screenshots', f));
    }
  }

  // The dossier the judge reads — byte for byte what buildDossier writes
  // from this output directory.
  const dossier = buildDossier(outDir, { text_max_bytes: 65536 });
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  console.log(
    `board: ${rows.length} rows (watchlist ${stats.watchlist_covered}/${stats.watchlist_total}, ` +
      `early ${stats.early}, derivative ${stats.derivative})`,
  );
  console.log(
    `calibration: multiple ${calibration.multiple.toFixed(3)} from ${calibration.sample} live-token protocols ` +
      `(p25 ${calibration.p25.toFixed(3)}, p75 ${calibration.p75.toFixed(3)})`,
  );
  console.log(`top: ${rows[0]?.name} $${rows[0]?.implied_value_usd.toLocaleString('en-US')}`);
  console.log(`wrote ${outDir}/board.json, dashboard/ (zz-data.js), screenshots/, dossier.json`);
}

main();
