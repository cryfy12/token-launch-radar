// Token Launch Radar — value model and farm plans (v2).
//
// Every number comes from the frozen DefiLlama snapshot: no hand-written list
// of names, no figure guessed from outside the file. A protocol "records no
// token" when gecko_id and symbol are both null; that is not proof it has no
// token, only what DefiLlama records.
//
// What changed in v2, and why:
//  1. The base multiple is no longer assumed. It is calibrated from the
//     snapshot itself: the median market-cap / TVL ratio of the protocols
//     whose token already trades (129 of them in this snapshot). The board
//     shows that calibration and the live-token comparables behind it, so a
//     reader can see pre-token estimates and traded tokens side by side.
//  2. Categories whose TVL is mostly stablecoin supply (CDP, stablecoin
//     wrappers) are discounted: that TVL is other people's dollars, not
//     equity-like value a governance token would capture.
//  3. Farm plans are written per category — risk curators, capital
//     allocators, CDPs, basis trading and the rest each get their own six
//     steps with a cost and a time on every step, amounts scaled to the
//     protocol's TVL tier, and a second-chain step for multi-chain rows.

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
  score: {
    base: number;
    multiple: number;
    growth: number;
    age: number;
    breadth: number;
    category: number;
    penalty: number;
  };
}

export interface Comparable {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

export interface Calibration {
  /** Median mcap/TVL of live-token protocols, clamped to a sane band. */
  multiple: number;
  /** How many live-token protocols the median was taken over. */
  sample: number;
  p25: number;
  p75: number;
}

// ------------------------------------------------------------------ filters

// Categories that mark a derivative product of a token that already trades.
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

// True when a protocol looks like a derivative product, not a fresh launch.
export function isDerivative(p: SnapshotProtocol): boolean {
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return true;
  if (VERSION_SUFFIX.test(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  const lower = p.name.toLowerCase();
  return EXCHANGE_PREFIXES.some((e) => lower.startsWith(e));
}

// -------------------------------------------------------------- calibration

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = clamp(Math.floor(q * sorted.length), 0, sorted.length - 1);
  return sorted[at]!;
}

/**
 * Calibrate the base multiple from the snapshot's own live tokens: for every
 * protocol with a recorded market cap, ratio = mcap / TVL. The median is the
 * multiple a typical traded DeFi token carries against its TVL, so applying
 * it to a pre-token protocol prices the launch the way the market prices the
 * launches that already happened. Clamped to [0.08, 0.60] so a skewed
 * snapshot can never produce an absurd board. In this snapshot the median
 * lands near 0.22× — below the 0.30× v1 assumed, which is the point:
 * the number now comes from the data, not from the author.
 */
export function calibrate(snapshot: Snapshot): Calibration {
  const ratios = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => p.mcap_usd! / p.tvl_usd)
    .sort((a, b) => a - b);
  const median = quantile(ratios, 0.5);
  return {
    multiple: clamp(median, 0.08, 0.6),
    sample: ratios.length,
    p25: quantile(ratios, 0.25),
    p75: quantile(ratios, 0.75),
  };
}

/** The largest live-token protocols, shown beside the pre-token board. */
export function comparables(snapshot: Snapshot, limit = 24): Comparable[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, limit)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      ratio: p.mcap_usd! / p.tvl_usd,
    }));
}

// ------------------------------------------------------------------ scoring

export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(listedAt + 'T00:00:00Z');
  const end = Date.parse(asOf + 'T00:00:00Z');
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

/**
 * Maturity curve. Under 90 days a protocol is unproven, so it ramps up to
 * par. The sweet spot is roughly three months to two years with no token:
 * proven, still pre-launch. Past that the launch window slowly narrows, but
 * never below 0.95 — old and tokenless is a weaker signal, not a dead one.
 */
export function ageFactor(age: number | null): number {
  if (age === null) return 0.9;
  if (age < 90) return 0.7 + (0.3 * age) / 90;
  if (age < 730) return 1.0 + (0.1 * (age - 90)) / 640;
  return Math.max(0.95, 1.1 - (age - 730) / 7300);
}

/** Seven-day TVL momentum, clamped so one wild week cannot dominate. */
export function growthFactor(change7d: number | null): number {
  if (change7d === null) return 1.0;
  return 1 + (clamp(change7d, -40, 120) / 100) * 0.6;
}

/** Each extra chain is distribution a launch can inherit: +2.5%, cap +15%. */
export function breadthFactor(chains: string[]): number {
  return 1 + Math.min(0.15, 0.025 * Math.max(0, chains.length - 1));
}

/**
 * Category factor, from the snapshot's own category field. A CDP's TVL is
 * mostly stablecoins minted against collateral — dollars that belong to
 * holders, not value a future governance token captures — so CDPs and
 * stablecoin wrappers are discounted hard. Everything else is par; the
 * derivative penalty below handles wrapped/bridged products separately.
 */
export function categoryFactor(category: string | null): number {
  switch (category) {
    case 'CDP':
    case 'CDP Manager':
      return 0.55;
    case 'Stablecoin Wrapper':
    case 'Dual-Token Stablecoin':
      return 0.4;
    case 'Prediction Market':
      return 0.85;
    default:
      return 1;
  }
}

/**
 * Implied value = TVL × calibrated multiple, adjusted for seven-day growth,
 * age with no token, chain breadth, category and the derivative penalty.
 * It is the model's claim about what a launch would be worth if the record
 * stayed as it is — an estimate, never a price promise.
 */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  multiple: number,
  penalty: number,
): { value: number; score: BoardRow['score'] } {
  const age = ageDays(p.listed_at, asOf);
  const score = {
    base: p.tvl_usd * multiple,
    multiple,
    growth: growthFactor(p.change_7d),
    age: ageFactor(age),
    breadth: breadthFactor(p.chains),
    category: categoryFactor(p.category),
    penalty,
  };
  const raw =
    score.base * score.growth * score.age * score.breadth * score.category * score.penalty;
  const value = clamp(Math.round(raw), 1, 100_000_000_000_000);
  return { value, score };
}

// ---------------------------------------------------------------- farm plans

const GAS: Record<string, string> = {
  Ethereum: '$3–$10',
  Arbitrum: '$0.05–$0.30',
  Optimism: '$0.05–$0.30',
  Base: '$0.02–$0.20',
  Solana: 'about $0.01',
  Polygon: '$0.01–$0.10',
  Avalanche: '$0.10–$0.50',
  Tron: '$1–$3',
  BSC: '$0.05–$0.30',
  Binance: '$0.05–$0.30',
};

function gasFor(chain: string): string {
  return GAS[chain] ?? '$0.10–$1';
}

/**
 * Position size scaled to the protocol: a $2B protocol and a $6M protocol
 * should not get the same farm budget. The slug hash varies the amount a
 * little per protocol so neighbouring rows do not read identically.
 */
function stake(p: SnapshotProtocol): { small: number; main: number; large: number } {
  let hash = 0;
  for (const ch of p.slug) hash = (hash * 31 + ch.charCodeAt(0)) % 997;
  const jitter = 0.8 + (hash % 5) * 0.1; // 0.8×–1.2×, deterministic
  const round = (n: number): number => Math.max(10, Math.round((n * jitter) / 10) * 10);
  if (p.tvl_usd >= 500_000_000) return { small: round(100), main: round(400), large: round(1000) };
  if (p.tvl_usd >= 50_000_000) return { small: round(50), main: round(200), large: round(500) };
  return { small: round(25), main: round(75), large: round(200) };
}

interface PlanCtx {
  name: string;
  chain: string;
  chain2: string | null;
  gas: string;
  gas2: string;
  small: number;
  main: number;
  large: number;
}

/**
 * Six concrete steps per category. Every step names what to do, what it
 * costs and how long it takes. Step five is the second-chain step for
 * multi-chain protocols; the last step is always an honest exit/evaluate
 * step, replaced by a derivative warning where that applies.
 */
function categorySteps(cat: string, c: PlanCtx): string[] {
  const { name, chain, gas, small, main, large } = c;
  switch (cat) {
    case 'Risk Curators':
      return [
        `Open ${name}'s vault list on ${chain} and pick one curated vault whose curator you can name; read its allocation page for 15 minutes before depositing anything. Cost: $0 to read, ${gas} of gas to connect.`,
        `Deposit $${main} into that vault and keep the vault shares in the same wallet. Cost: $${main} of capital plus ${gas} of gas. Time: 15 minutes to set up.`,
        `Add $${small} once a week for four weeks, always to the same vault, so the position shows a steady build rather than one snapshot-day deposit. Cost: ${gas} of gas each week. Time: 10 minutes a week.`,
        `Check the curator's reallocation notes weekly and screenshot your share balance; if the vault's underlying markets change, note the date. Cost: $0. Time: 10 minutes a week.`,
        `Hold the full position at least 45 days so it is counted across more than one snapshot window. Cost: the $${main + small * 4} stays parked. Time: 45 days.`,
        `Withdraw half after 60 days and leave the rest; claim anything owed only from links ${name} itself publishes. Cost: ${gas} of gas. Time: 15 minutes.`,
      ];
    case 'Onchain Capital Allocator':
      return [
        `Read how ${name} allocates capital on ${chain}: which strategies it routes to and who sets the weights. Cost: $0. Time: 20 minutes of reading before any deposit.`,
        `Deposit $${main} into ${name}'s main allocation vault and keep the receipt token. Cost: $${main} of capital plus ${gas} of gas. Time: 15 minutes.`,
        `Top up $${small} every two weeks for six weeks; allocators reward duration-weighted balances, so steady beats large-and-late. Cost: ${gas} of gas per top-up. Time: 10 minutes each.`,
        `Try a second strategy or risk tier inside ${name} with $${small} so your usage is not a single vault. Cost: $${small} plus ${gas} of gas. Time: 15 minutes.`,
        `Leave the position untouched for at least 45 days and record your balance weekly. Cost: $0 beyond the parked capital. Time: 5 minutes a week.`,
        `Redeem half after 60 days, keep the rest earning, and archive every deposit hash. Cost: ${gas} of gas. Time: 15 minutes.`,
      ];
    case 'CDP':
    case 'CDP Manager':
      return [
        `Study ${name}'s collateral list and liquidation ratio on ${chain} before minting; a CDP can be liquidated, unlike a plain deposit. Cost: $0. Time: 20 minutes.`,
        `Lock $${large} of a major collateral asset and mint about 40% of its value in ${name}'s stablecoin, keeping the health ratio above 2.0. Cost: ${gas} of gas, twice. Time: 20 minutes.`,
        `Use the minted stablecoin once — swap it, lend it, or provide liquidity — so the position shows real usage, not idle minting. Cost: ${gas} of gas. Time: 10 minutes.`,
        `Check the health ratio every week and top up collateral if it falls toward 1.6; never let it drift. Cost: ${gas} of gas when you top up. Time: 5 minutes a week.`,
        `Hold the CDP open at least 30 days, repaying a small slice ($${small}) once mid-way to show two-way activity. Cost: ${gas} of gas. Time: 10 minutes.`,
        `Repay in full and withdraw collateral after 45 days, or keep a small CDP open if a points page exists. Cost: ${gas} of gas. Time: 15 minutes.`,
      ];
    case 'Basis Trading':
      return [
        `Read ${name}'s basis mechanics on ${chain}: what you are long, what you are short, and when funding flips. Cost: $0. Time: 25 minutes; do not skip this step.`,
        `Open a small basis position with $${main}, sized so a funding flip costs you coffee money, not rent. Cost: $${main} of capital plus ${gas} of gas. Time: 20 minutes.`,
        `Record the funding rate you earn or pay every day for the first week. Cost: $0. Time: 5 minutes a day.`,
        `Close and reopen once after two weeks so the account shows more than one trade. Cost: ${gas} of gas each way plus trading fees. Time: 15 minutes.`,
        `Keep total exposure under $${large} and never add leverage to chase a points tier. Cost: $0. Time: one honest review, 15 minutes.`,
        `Unwind fully after 45 days and total your funding P&L before deciding whether to return. Cost: ${gas} of gas. Time: 20 minutes.`,
      ];
    case 'Liquidity Manager':
      return [
        `Pick one pool ${name} manages on ${chain} and read its range strategy: how often it rebalances and what it charges. Cost: $0. Time: 15 minutes.`,
        `Deposit $${main} into that managed position instead of setting your own range. Cost: $${main} of capital plus ${gas} of gas. Time: 15 minutes.`,
        `Leave it through at least two rebalances (usually 2–4 weeks) so fees and any incentives actually accrue. Cost: $0 while parked. Time: 5 minutes a week to check.`,
        `Add $${small} to a second pool or a second range width to show breadth. Cost: $${small} plus ${gas} of gas. Time: 10 minutes.`,
        `Compare your net return against holding the two assets; write the number down. Cost: $0. Time: 15 minutes.`,
        `Withdraw half after 60 days and keep the rest in range. Cost: ${gas} of gas. Time: 15 minutes.`,
      ];
    case 'Prediction Market':
      return [
        `Browse ${name}'s open markets on ${chain} and pick one you actually have a view on; random bets are just a donation. Cost: $0. Time: 20 minutes.`,
        `Take a $${small} position and note the resolution source and date in writing. Cost: $${small} at risk plus ${gas} of gas. Time: 10 minutes.`,
        `Trade once a week for four weeks, $${small} or less each time, across at least two different market categories. Cost: ${gas} of gas per trade. Time: 15 minutes a week.`,
        `Provide liquidity to one market with $${main} if ${name} allows it, and leave it until resolution. Cost: $${main} parked plus ${gas} of gas. Time: 15 minutes to set up.`,
        `Settle or claim every resolved position promptly; unclaimed winnings earn nothing. Cost: ${gas} of gas per claim. Time: 10 minutes.`,
        `Stop after 60 days and total wins, losses and fees before deciding to continue. Cost: $0. Time: 20 minutes of honest accounting.`,
      ];
    case 'Restaking':
      return [
        `Read ${name}'s operator and slashing terms on ${chain}: restaking adds a second way to lose money, so know it first. Cost: $0. Time: 25 minutes.`,
        `Restake $${main} worth of staked assets and delegate to one named operator. Cost: $${main} of capital plus ${gas} of gas. Time: 20 minutes.`,
        `Add $${small} every two weeks for six weeks to build a duration-weighted balance. Cost: ${gas} of gas each time. Time: 10 minutes.`,
        `Check operator performance and any slashing events weekly. Cost: $0. Time: 10 minutes a week.`,
        `Hold at least 60 days; restaking rewards, if any, are almost always time-weighted. Cost: capital stays parked. Time: 60 days.`,
        `Undelegate half after 60 days, respecting the unbonding period, and keep the rest delegated. Cost: ${gas} of gas. Time: 15 minutes plus the unbonding wait.`,
      ];
    case 'Staking Pool':
      return [
        `Check ${name}'s pool terms on ${chain}: lock-up, unbonding period and who holds the keys. Cost: $0. Time: 15 minutes.`,
        `Stake $${main} into the pool and keep the receipt token in your wallet. Cost: $${main} of capital plus ${gas} of gas. Time: 10 minutes.`,
        `Add $${small} once a week for four weeks rather than one lump sum. Cost: ${gas} of gas a week. Time: 10 minutes a week.`,
        `Claim or compound rewards every two weeks so the account shows ongoing activity. Cost: ${gas} of gas per claim. Time: 5 minutes.`,
        `Stay staked at least 45 days, past any single snapshot. Cost: capital parked. Time: 45 days.`,
        `Unstake half after 60 days, note the unbonding wait, and leave the rest staked. Cost: ${gas} of gas. Time: 10 minutes plus unbonding.`,
      ];
    case 'Chain':
      return [
        `Bridge $${main} of gas token to ${name} from a chain you already use, through the official bridge only. Cost: $${main} moved plus bridge fees and ${gas} of gas. Time: 20 minutes including the wait.`,
        `Make five small transactions on ${name} in the first week: a swap, a transfer, a contract call. Cost: ${gas} of gas each. Time: 30 minutes total.`,
        `Use two different applications native to ${name} with $${small} each. Cost: $${small * 2} of capital plus ${gas} of gas per app. Time: 30 minutes.`,
        `Stay active weekly for six weeks — chains reward sustained addresses, not one-day tourists. Cost: ${gas} of gas a week. Time: 15 minutes a week.`,
        `Keep a balance of at least $${small} on ${name} at all times so the address never looks abandoned. Cost: $${small} parked. Time: 0 minutes once set.`,
        `Bridge half back after 60 days and keep using the chain monthly. Cost: bridge fees plus ${gas} of gas. Time: 20 minutes.`,
      ];
    case 'Dexs':
      return [
        `Swap $${small}–$${main} on ${name} (${chain}) in both directions so the pair shows round-trip usage. Cost: ${gas} of gas per swap plus the pool fee. Time: 10 minutes.`,
        `Provide $${main} of liquidity to one pool and keep the LP position at least two weeks. Cost: $${main} of capital plus ${gas} of gas. Time: 15 minutes.`,
        `Swap once a week for four weeks, varying the pair at least once. Cost: ${gas} of gas a week. Time: 10 minutes a week.`,
        `Use one advanced feature — limit order, concentrated range or aggregator route — with $${small}. Cost: ${gas} of gas. Time: 15 minutes.`,
        `Claim any fees or incentives every two weeks instead of letting them sit. Cost: ${gas} of gas per claim. Time: 5 minutes.`,
        `Remove half the liquidity after 45 days and leave the rest working. Cost: ${gas} of gas. Time: 10 minutes.`,
      ];
    case 'Lending':
      return [
        `Supply $${main} of a major asset to ${name} on ${chain} and keep the receipt token. Cost: $${main} of capital plus ${gas} of gas. Time: 15 minutes.`,
        `Borrow 30–40% of the supplied value for one week, then repay in full; interest accrues daily. Cost: ${gas} of gas twice plus a week of interest. Time: 15 minutes.`,
        `Repeat supply-and-borrow every two weeks for six weeks so usage looks habitual, not staged. Cost: ${gas} of gas per cycle. Time: 15 minutes each.`,
        `Supply a second collateral asset worth $${small} to show cross-asset usage. Cost: $${small} plus ${gas} of gas. Time: 10 minutes.`,
        `Watch the health factor weekly and keep it above 2.0. Cost: $0 to check. Time: 5 minutes a week.`,
        `Repay everything and withdraw after 45 days, archiving the transaction hashes. Cost: ${gas} of gas. Time: 15 minutes.`,
      ];
    case 'Yield':
    case 'Yield Aggregator':
      return [
        `Deposit $${main} into one ${name} vault on ${chain} after reading what the strategy actually does. Cost: $${main} of capital plus ${gas} of gas. Time: 15 minutes including reading.`,
        `Leave the deposit untouched for at least 30 days so yield and any points accrue in full. Cost: $0 while parked. Time: 30 days.`,
        `Add $${small} every two weeks for six weeks. Cost: ${gas} of gas per top-up. Time: 10 minutes each.`,
        `Try a second vault with $${small} so usage spans two strategies. Cost: $${small} plus ${gas} of gas. Time: 10 minutes.`,
        `Harvest or compound every two weeks. Cost: ${gas} of gas per harvest. Time: 5 minutes.`,
        `Withdraw half after 60 days and let the rest keep earning. Cost: ${gas} of gas. Time: 10 minutes.`,
      ];
    case 'Derivatives':
    case 'Perpetuals':
    case 'Options':
      return [
        `Open one small position on ${name} (${chain}) with $${small} margin and leverage of 2x or less. Cost: $${small} at risk plus ${gas} of gas. Time: 15 minutes.`,
        `Close it within 24–48 hours; funding payments punish positions left open for days. Cost: ${gas} of gas plus trading fees. Time: 10 minutes.`,
        `Trade once a week for four weeks, same small size, win or lose. Cost: ${gas} of gas a week. Time: 15 minutes a week.`,
        `Place one limit or stop order worth $${small} to show feature breadth, not just market orders. Cost: ${gas} of gas. Time: 10 minutes.`,
        `Cap every loss at 2% of your farming budget and set the stop before entering. Cost: $0. Time: 5 minutes of discipline per trade.`,
        `Stop after four active weeks, total the P&L honestly, and only return if the numbers justify it. Cost: $0. Time: 20 minutes.`,
      ];
    case 'RWA':
      return [
        `Read ${name}'s asset documents for 30 minutes: what backs it, who custodies it, which jurisdiction. Cost: $0. Time: 30 minutes.`,
        `Buy or deposit $${main} into the ${name} product on ${chain}. Cost: $${main} of capital plus ${gas} of gas. Time: 15 minutes.`,
        `Hold at least 30 days; RWA products reward holders, not day traders. Cost: capital parked. Time: 30 days.`,
        `Read one monthly report or attestation and note any change in the underlying assets. Cost: $0. Time: 15 minutes.`,
        `Complete KYC if ${name} requires it for your tier; have documents ready. Cost: $0 in fees, your documents in trust. Time: 1–2 business days.`,
        `Sell or redeem half after 60 days and archive proof of ownership. Cost: ${gas} of gas. Time: 15 minutes.`,
      ];
    case 'Farm':
    case 'Leveraged Farming':
      return [
        `Read ${name}'s farm terms on ${chain}: what the reward token is, when emissions end, and the lock-up. Cost: $0. Time: 15 minutes.`,
        `Stake $${main} into one farm and keep the receipt token. Cost: $${main} of capital plus ${gas} of gas. Time: 10 minutes.`,
        `Harvest rewards weekly and restake half of them. Cost: ${gas} of gas per harvest. Time: 10 minutes a week.`,
        `Add $${small} to a second farm so usage is not one pool. Cost: $${small} plus ${gas} of gas. Time: 10 minutes.`,
        `Stay staked at least 30 days past the first harvest. Cost: capital parked. Time: 30 days.`,
        `Exit half after 45 days, before emissions decay eats the return. Cost: ${gas} of gas. Time: 10 minutes.`,
      ];
    case 'Stablecoin Wrapper':
    case 'Dual-Token Stablecoin':
      return [
        `Understand what ${name} wraps on ${chain} and what you can redeem it for, at what rate. Cost: $0. Time: 15 minutes of reading.`,
        `Wrap $${main} and hold the wrapped token in your wallet. Cost: $${main} of capital plus ${gas} of gas. Time: 10 minutes.`,
        `Use the wrapped token once in a pool or lending market so it circulates. Cost: ${gas} of gas. Time: 10 minutes.`,
        `Unwrap $${small} after two weeks to prove the exit works, then re-wrap it. Cost: ${gas} of gas twice. Time: 10 minutes.`,
        `Hold the position at least 30 days and watch the peg weekly. Cost: $0. Time: 5 minutes a week.`,
        `Unwrap half after 45 days and keep the rest. Cost: ${gas} of gas. Time: 10 minutes.`,
      ];
    case 'Anchor BTC':
    case 'Decentralized BTC':
      return [
        `Read how ${name} backs its bitcoin token on ${chain}: custodian, bridge or over-collateralisation. Cost: $0. Time: 20 minutes.`,
        `Mint or buy $${main} worth and hold it in your own wallet, not on an exchange. Cost: $${main} of capital plus ${gas} of gas. Time: 15 minutes.`,
        `Use it once as collateral or in a pool so the balance is active, not idle. Cost: ${gas} of gas. Time: 10 minutes.`,
        `Redeem $${small} back to the underlying once to test the exit path. Cost: ${gas} of gas plus any redemption fee. Time: 15 minutes.`,
        `Hold at least 45 days and follow the reserve or attestation updates monthly. Cost: $0. Time: 10 minutes a month.`,
        `Redeem half after 60 days and keep the rest. Cost: ${gas} of gas. Time: 15 minutes.`,
      ];
    case 'CeDeFi':
    case 'Payments':
    case 'Collateral Markets':
    default:
      return [
        `Connect a fresh wallet to ${name} on ${chain} and read its docs for 15 minutes before transacting. Cost: ${gas} of gas to connect. Time: 15 minutes.`,
        `Make the core transaction ${name} exists for — deposit, swap, stake or pay — with $${main}. Cost: $${main} of capital plus ${gas} of gas. Time: 15 minutes.`,
        `Repeat the core action once a week for four weeks at $${small} a time. Cost: ${gas} of gas a week. Time: 10 minutes a week.`,
        `Use a second feature of ${name} you have not touched, with $${small}. Cost: ${gas} of gas. Time: 15 minutes.`,
        `Follow ${name}'s official announcements weekly for a month and note anything about points or a token. Cost: $0. Time: 10 minutes a week.`,
        `Review after 30 days: withdraw half if nothing has developed, keep the rest if your activity is being recorded. Cost: ${gas} of gas. Time: 15 minutes.`,
      ];
  }
}

export function farmSteps(p: SnapshotProtocol): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const chain2 = p.chains.length > 1 ? p.chains[1]! : null;
  const amounts = stake(p);
  const ctx: PlanCtx = {
    name: p.name,
    chain,
    chain2,
    gas: gasFor(chain),
    gas2: chain2 ? gasFor(chain2) : '',
    ...amounts,
  };
  const steps = categorySteps(p.category ?? 'protocol', ctx);

  // Multi-chain protocols: replace the fifth step with a second-chain step,
  // so the plan uses the breadth the model already credits.
  if (chain2 !== null) {
    steps[4] =
      `Repeat the core action on ${chain2}, ${p.name}'s second chain, with $${amounts.small}: ` +
      `multi-chain activity is exactly what breadth rewards. Cost: $${amounts.small} of capital plus ` +
      `${ctx.gas2} of gas on ${chain2}. Time: 20 minutes including bridging.`;
  }

  if (isDerivative(p)) {
    steps[5] =
      `Honest note: ${p.name} records as a derivative or exchange product (${p.category ?? 'uncategorised'}), ` +
      `so its own token is unlikely; treat the steps above as ordinary usage, not an airdrop bet. ` +
      `Cost: nothing extra. Time: one clear-eyed review, 10 minutes.`;
  }
  return steps.slice(0, 6);
}

// -------------------------------------------------------------------- board

export interface Board {
  rows: BoardRow[];
  calibration: Calibration;
  comparables: Comparable[];
}

export function buildBoard(snapshot: Snapshot): Board {
  const calibration = calibrate(snapshot);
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

  // All 40 watchlist first, then the largest clean pre-token protocols to 200.
  const byTvl = [...clean].sort((a, b) => b.tvl_usd - a.tvl_usd);
  for (const slug of snapshot.watchlist) {
    const p = snapshot.protocols.find((q) => q.slug === slug);
    if (p) take(p);
  }
  for (const p of byTvl) {
    if (picked.length >= 200) break;
    take(p);
  }
  // If the clean pool runs short, fill from the smallest derivative products:
  // labelled derivative, value halved, and their small TVL keeps them at the
  // foot of the board rather than the top.
  for (const p of dirty) {
    if (picked.length >= 200) break;
    take(p);
  }

  const rows = picked.map((p) => {
    const derivative = isDerivative(p);
    const { value, score } = impliedValue(
      p,
      snapshot.as_of,
      calibration.multiple,
      derivative ? 0.5 : 1,
    );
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
  return { rows, calibration, comparables: comparables(snapshot) };
}
