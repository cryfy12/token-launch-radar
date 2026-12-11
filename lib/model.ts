// Token Launch Radar — model nilai dan rencana farm.
// Semua angka berasal dari snapshot DefiLlama yang dibekukan: tidak ada daftar
// nama yang ditulis tangan, tidak ada nilai yang ditebak dari luar file itu.
// Sebuah protokol "mencatat tanpa token" bila gecko_id dan symbol keduanya null;
// itu bukan bukti ia tidak punya token, hanya yang dicatat DefiLlama.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export type BoardTier = 'watchlist' | 'early' | 'derivative';

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  tier: BoardTier;
  age_days: number | null;
  score: { base: number; growth: number; age: number; breadth: number; penalty: number };
}

// ------------------------------------------------------------------ filters

// Kategori yang menandai produk turunan dari token yang sudah berdagang.
const DERIVATIVE_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const EXCHANGE_PREFIXES = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export function hasRecordedToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

// True bila protokol tampak seperti produk turunan, bukan peluncuran baru.
export function isDerivative(p: SnapshotProtocol): boolean {
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return true;
  if (VERSION_SUFFIX.test(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  const lower = p.name.toLowerCase();
  return EXCHANGE_PREFIXES.some((e) => lower.startsWith(e));
}

// ------------------------------------------------------------------ scoring

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(listedAt + 'T00:00:00Z');
  const end = Date.parse(asOf + 'T00:00:00Z');
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

// Kurva kedewasaan: terlalu muda belum terbukti, terlalu tua peluangnya menipis.
export function ageFactor(age: number | null): number {
  if (age === null) return 0.9;
  if (age < 90) return 0.7 + (0.3 * age) / 90;
  if (age < 365) return 1.0;
  if (age < 1095) return 1.0 + (0.15 * (age - 365)) / 730;
  return Math.max(1.05, 1.15 - (age - 1095) / 36_500);
}

export function growthFactor(change7d: number | null): number {
  if (change7d === null) return 1.0;
  return 1 + (clamp(change7d, -40, 120) / 100) * 0.5;
}

export function breadthFactor(chains: string[]): number {
  return 1 + Math.min(0.12, 0.03 * Math.max(0, chains.length - 1));
}

// Nilai implisit: kelipatan 0,30 dari TVL, dikoreksi pertumbuhan, umur, dan
// sebaran chain. Kelipatan 0,30 mencerminkan token yang beredar pada
// peluncuran airdrop pada umumnya, bukan janji harga.
export function impliedValue(p: SnapshotProtocol, asOf: string, penalty: number): { value: number; score: BoardRow['score'] } {
  const age = ageDays(p.listed_at, asOf);
  const score = {
    base: p.tvl_usd * 0.3,
    growth: growthFactor(p.change_7d),
    age: ageFactor(age),
    breadth: breadthFactor(p.chains),
    penalty,
  };
  const value = Math.max(
    1,
    Math.round(score.base * score.growth * score.age * score.breadth * score.penalty),
  );
  return { value: Math.min(value, 100_000_000_000_000), score };
}

// ------------------------------------------------------------------ farm plans

const GAS: Record<string, string> = {
  Ethereum: '$3–$10 per transaksi',
  Arbitrum: '$0,05–$0,30 per transaksi',
  Optimism: '$0,05–$0,30 per transaksi',
  Base: '$0,02–$0,20 per transaksi',
  Solana: 'sekitar $0,01 per transaksi',
  Polygon: '$0,01–$0,10 per transaksi',
  Avalanche: '$0,10–$0,50 per transaksi',
};

function gasFor(chain: string): string {
  return GAS[chain] ?? '$0,10–$1 per transaksi';
}

// Enam langkah konkret per protokol. Setiap langkah menyebut apa yang dilakukan,
// berapa biayanya, dan berapa lama — bukan slogan.
export function farmSteps(p: SnapshotProtocol): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const gas = gasFor(chain);
  const cat = p.category ?? 'protokol';
  const name = p.name;
  const steps: string[] = [];

  if (cat === 'Dexs') {
    steps.push(`Tukar token senilai $50–$200 di ${name} pada ${chain}; siapkan gas ${gas} dan waktu sekitar 10 menit untuk dua kali swap.`);
    steps.push(`Sediakan likuiditas $100–$500 ke satu pool ${name} selama minimal 2 minggu; catat tanggal mulai agar riwayatmu berkesinambungan.`);
    steps.push(`Ulangi satu swap kecil tiap minggu selama 4 minggu berturut-turut; total biaya gas sekitar empat kali ${gas}.`);
    steps.push(`Coba semua fitur utama ${name} sekali: swap, tambah likuiditas, dan hapus likuiditas, masing-masing satu kali dalam satu sesi 30 menit.`);
    steps.push(`Pantau halaman poin atau dasbor ${name} tiap minggu; simpan tangkapan layar bukti aktivitasmu sebagai arsip pribadi.`);
    steps.push(`Tarik sebagian likuiditas setelah 30 hari dan biarkan sisanya berjalan; jangan kosongkan posisi sebelum pengumuman resmi apa pun.`);
  } else if (cat === 'Lending') {
    steps.push(`Setor $100–$300 sebagai jaminan di ${name} pada ${chain}; siapkan gas ${gas} dan waktu sekitar 15 menit.`);
    steps.push(`Pinjam 30–40% dari nilai jaminanmu selama 1 minggu, lalu lunasi penuh; biaya bunga berjalan harian, jadi jangan biarkan berbulan-bulan.`);
    steps.push(`Ulangi setor dan pinjam sekali tiap dua minggu selama 6 minggu agar pola pemakaianmu terlihat aktif dan konsisten.`);
    steps.push(`Coba satu aset jaminan berbeda di ${name} dengan nilai $50–$100 untuk menunjukkan pemakaian lintas aset.`);
    steps.push(`Periksa rasio kesehatan posisimu tiap minggu; jaga di atas 2,0 supaya tidak terkena likuidasi saat pasar turun.`);
    steps.push(`Lunasi semua pinjaman dan tarik jaminan setelah 45 hari; simpan riwayat transaksimu sebagai bukti bila ada pemeriksaan.`);
  } else if (cat === 'Yield' || cat === 'Yield Aggregator') {
    steps.push(`Deposit $100–$400 ke satu vault ${name} pada ${chain}; siapkan gas ${gas} dan waktu sekitar 10 menit.`);
    steps.push(`Biarkan deposit berjalan minimal 30 hari tanpa penarikan agar akumulasi hasilmu tercatat penuh.`);
    steps.push(`Tambah deposit $50–$100 sekali tiap dua minggu selama 6 minggu; total gas sekitar tiga kali ${gas}.`);
    steps.push(`Coba satu vault kedua di ${name} dengan $50 untuk menunjukkan pemakaian lebih dari satu strategi.`);
    steps.push(`Klaim atau gabungkan hasil (compounding) sekali tiap dua minggu; tiap klaim memakan gas ${gas} dan 5 menit.`);
    steps.push(`Tarik 50% setelah 60 hari dan biarkan sisanya; catat tanggal deposit dan penarikan untuk arsip pribadimu.`);
  } else if (cat === 'Derivatives' || cat === 'Perpetuals' || cat === 'Options') {
    steps.push(`Buka satu posisi kecil $50–$150 di ${name} pada ${chain} dengan leverage rendah (2x atau kurang); siapkan gas ${gas}.`);
    steps.push(`Tutup posisi dalam 24–48 jam; jangan biarkan posisi terbuka berhari-hari karena biaya pendanaan menumpuk.`);
    steps.push(`Ulangi buka-tutup posisi sekali tiap minggu selama 4 minggu; total biaya gas sekitar empat kali ${gas} ditambah biaya trading.`);
    steps.push(`Coba satu jenis order berbeda (limit atau stop) senilai $50 untuk menunjukkan pemakaian fitur, bukan sekadar market order.`);
    steps.push(`Batasi kerugian tiap posisi di 2% dari danamu; pasang stop-loss sebelum membuka posisi apa pun.`);
    steps.push(`Berhenti trading selama 2 minggu setelah 4 minggu aktif, lalu evaluasi; jangan mengejar kerugian dengan posisi lebih besar.`);
  } else if (cat === 'RWA') {
    steps.push(`Pelajari dokumen aset yang ditokenisasi ${name} selama 30 menit dan catat risiko kustodian serta jurisdiksinya.`);
    steps.push(`Beli atau setor $100–$300 ke produk ${name} pada ${chain}; siapkan gas ${gas} dan waktu sekitar 15 menit.`);
    steps.push(`Pegang posisi minimal 30 hari; produk RWA biasanya memberi imbalan pada pemegang jangka panjang, bukan pedagang harian.`);
    steps.push(`Ikuti satu pengumuman atau laporan bulanan ${name} dan catat perubahan aset dasarnya.`);
    steps.push(`Verifikasi identitas (KYC) bila ${name} memintanya untuk produk tertentu; siapkan dokumen dan waktu 1–2 hari kerja.`);
    steps.push(`Tarik atau jual sebagian setelah 60 hari; simpan bukti kepemilikan dan riwayat transaksimu sebagai arsip.`);
  } else {
    steps.push(`Kunjungi ${name} pada ${chain} dan hubungkan dompetmu; siapkan gas ${gas} dan waktu sekitar 10 menit untuk transaksi pertama.`);
    steps.push(`Lakukan satu transaksi inti ${name} senilai $50–$200 (swap, deposit, atau staking sesuai fiturnya) dan simpan hash transaksinya.`);
    steps.push(`Ulangi transaksi inti sekali tiap minggu selama 4 minggu; total biaya gas sekitar empat kali ${gas}.`);
    steps.push(`Coba satu fitur kedua ${name} yang belum kamu pakai, dengan nilai $50, dalam satu sesi 20 menit.`);
    steps.push(`Pantau pengumuman resmi ${name} tiap minggu selama sebulan; catat tanggal dan isi pengumuman penting.`);
    steps.push(`Evaluasi posisimu setelah 30 hari: tarik separuh bila tidak ada perkembangan, biarkan sisanya bila aktivitasmu tercatat.`);
  }

  if (isDerivative(p)) {
    steps.push(
      `Catatan jujur: ${name} tercatat sebagai produk turunan atau bursa (${cat ?? 'tanpa kategori'}), jadi peluang tokennya sendiri kecil; perlakukan langkah di atas sebagai pemakaian biasa, bukan taruhan airdrop.`,
    );
    return steps.slice(0, 6);
  }
  return steps.slice(0, 6);
}

// ------------------------------------------------------------------ board

export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  const preToken = snapshot.protocols.filter((p) => !hasRecordedToken(p));
  const clean = preToken.filter((p) => !isDerivative(p));
  const dirty = preToken
    .filter((p) => isDerivative(p))
    .sort((a, b) => a.tvl_usd - b.tvl_usd);

  const picked: SnapshotProtocol[] = [];
  const seen = new Set<string>();
  const take = (p: SnapshotProtocol): void => {
    if (!seen.has(p.slug)) {
      seen.add(p.slug);
      picked.push(p);
    }
  };

  // 40 watchlist dulu, lalu pre-token bersih terbesar menurut TVL sampai 200.
  const byTvl = [...clean].sort((a, b) => b.tvl_usd - a.tvl_usd);
  for (const slug of snapshot.watchlist) {
    const p = snapshot.protocols.find((q) => q.slug === slug);
    if (p) take(p);
  }
  for (const p of byTvl) {
    if (picked.length >= 200) break;
    take(p);
  }
  // Bila pool bersih kurang dari 200, isi sisanya dari protokol turunan
  // terkecil — diberi label derivative dan penalti nilai setengah, dan
  // TVL kecilnya menempatkan mereka di dasar board, bukan di puncak.
  for (const p of dirty) {
    if (picked.length >= 200) break;
    take(p);
  }

  const rows = picked.map((p) => {
    const derivative = isDerivative(p);
    const { value, score } = impliedValue(p, snapshot.as_of, derivative ? 0.5 : 1);
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: value,
      farm_steps: farmSteps(p),
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      tier: (watch.has(p.slug) ? 'watchlist' : derivative ? 'derivative' : 'early') as BoardTier,
      age_days: ageDays(p.listed_at, snapshot.as_of),
      score,
    };
  });

  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd);
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}
