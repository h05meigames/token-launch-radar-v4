// Token Launch Radar v4 — capital efficiency + inflow momentum + launch timing.
//
// A NEW model written for this entry (v4). It does not reuse v3's
// comparable-multiple model: no peer mcap/TVL multiple, no readiness score.
// Every number below comes from the sealed snapshot itself:
//
//   implied value = TVL x efficiency factor x momentum factor x timing factor
//
// - capital efficiency: TVL per chain (tvl_usd / chains.length) against the
//   median TVL per chain of the pre-token protocols in the SAME category
//   (at least 3 peers, else the global pre-token median). A protocol that
//   concentrates a large TVL on a few chains uses its capital efficiently;
//   one spread thin across dozens of chains is diluted.
// - inflow momentum: the protocol's 7-day TVL change (change_7d, in PER CENT)
//   is compounded to a 30-day run-rate, and the resulting 30-day inflow in
//   dollars is set against the median positive 30-day inflow of its category
//   peers. Money moving in now matters more than money that sat there.
// - launch timing: how long the protocol has run with no token on record
//   (listed_at to the snapshot date). The timing factor peaks near two
//   tokenless years and fades for the very new and the very overdue, and the
//   same tenure plus the sign of the inflow gives an estimated launch window
//   (next 3 months / 3-6 / 6-12 / 12+ months).
//
// A second number, momentum score (0-100), blends the monthlyised inflow rate
// (50), the efficiency ratio (30) and the timing factor (20), so the
// dashboard can plot implied value against momentum: the top right is where a
// big launch meets money moving in now.
//
// The board's universe is the launch candidates: protocols that record no
// token (both gecko_id and symbol null) AND pass the house's own watchlist
// exclusion — not a wrapped, staked or bridged product of a protocol whose
// token already trades (excluded categories, version-marked names, wrapped /
// staked / staking names, exchange-prefixed names). Without that rule the
// board's top rows would be Bybit, Bitfinex and the big bridges: products of
// tokens that already trade, not launches. The 40-protocol watchlist is the
// floor of that universe, never the ceiling: the board also ranks the
// candidates below the $50,000,000 floor.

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
  inflow_30d_usd: number;
  efficiency: number;
  momentum: number;
  timing: number;
  momentum_score: number;
  launch_window: string;
  listed_at: string | null;
  on_watchlist: boolean;
}

export interface RadarMeta {
  as_of: string;
  source: string;
  floor_usd: number;
  protocol_count: number;
  watchlist_count: number;
  board_rows: number;
  pre_token_count: number;
  model: string;
}

export interface RadarData {
  meta: RadarMeta;
  rows: BoardRow[];
}

const DAY_MS = 86_400_000;
const MAX_IMPLIED = 100_000_000_000_000;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return 0;
  if (n % 2 === 1) return sorted[(n - 1) / 2]!;
  return (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Whole days between the snapshot date and listed_at; null when unknown. */
function ageDays(listedAt: string | null, asOfMs: number): number | null {
  if (listedAt === null) return null;
  const ms = Date.parse(`${listedAt}T00:00:00Z`);
  if (Number.isNaN(ms)) return null;
  return Math.max(0, Math.floor((asOfMs - ms) / DAY_MS));
}

/** 30-day run-rate of the 7-day change: (1 + weekly)^(30/7) - 1.
 *  change_7d is in PER CENT, so it is divided by 100 first. The weekly
 *  change is clamped to [-50%, +100%] before compounding, and the monthly
 *  rate to [-90%, +300%]: without the clamp one protocol's +4448% week
 *  compounds to a $606 trillion "30-day inflow", a number no reader could
 *  trust. The clamp is the model saying a weekly spike does not compound
 *  forever. */
function monthlyRate(change7d: number | null): number {
  if (change7d === null) return 0;
  const weekly = clamp(change7d / 100, -0.5, 1);
  return clamp(Math.pow(1 + weekly, 30 / 7) - 1, -0.9, 3);
}

/** 0.85 for a protocol under six months on record, rising to 1.30 at two
 *  tokenless years, then fading to 0.70 past five years: launches cluster in
 *  the middle, not at the very start and not after years of waiting. */
function timingFactor(age: number): number {
  if (age < 180) return 0.85;
  if (age < 730) return 1.0 + 0.3 * ((age - 180) / 550);
  if (age < 1460) return 1.3 - 0.35 * ((age - 730) / 730);
  return Math.max(0.7, 0.95 - 0.25 * ((age - 1460) / 385));
}

/** Estimated launch window from tenure (days) and the sign of the inflow. */
function launchWindow(age: number, inflowPositive: boolean): string {
  if (age < 180) return '12+ months';
  if (age < 545) return inflowPositive ? '3–6 months' : '6–12 months';
  if (age < 1460) return inflowPositive ? 'Next 3 months' : '3–6 months';
  return '12+ months';
}

/** 0-100: monthlyised inflow rate 50, efficiency ratio 30, timing 20. */
function momentumScore(monthly: number, effRatio: number, timing: number): number {
  const normRate = clamp((monthly + 0.9) / 3.9, 0, 1);
  const normEff = clamp((Math.log10(Math.max(effRatio, 0.001)) + 1) / 2, 0, 1);
  const normTiming = clamp((timing - 0.7) / 0.6, 0, 1);
  return Math.round(100 * (0.5 * normRate + 0.3 * normEff + 0.2 * normTiming));
}

// ---------------------------------------------------------------------------
// Launch candidates. The house's own watchlist rule, minus the TVL floor and
// the token check (already applied): a candidate must not be a wrapped,
// staked or bridged product of a protocol whose token already trades.
// ---------------------------------------------------------------------------

const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_MARKER = /\s(v\d+(\.\d+)?|\d+\.\d+)$/i;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** True when the protocol can be a launch at all, by the house's own rule. */
function isLaunchCandidate(p: SnapshotProtocol): boolean {
  if (EXCLUDED_CATEGORIES.has(p.category ?? '')) return false;
  if (VERSION_MARKER.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((prefix) => p.name.startsWith(prefix))) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Farm plans. Two concrete core actions per category, picked by a hash of the
// slug so two protocols in one category do not get identical plans. Every
// step names the protocol, its chain and a cost or a time, and the fourth step
// is paced by the protocol's own estimated launch window. {n} = protocol
// name, {c} = first chain, {c2} = second chain or the first, {w} = window.
// ---------------------------------------------------------------------------

type CorePair = [string, string];

const CORE_ACTIONS: Record<string, CorePair[]> = {
  Dexs: [
    [
      'Swap about $25 through {n} on {c} into the pool’s main asset, then swap half back a week later, so the record shows two-way use; each leg costs a few dollars in gas and about 10 minutes.',
      'Add about $100–250 of liquidity to {n}’s deepest pool on {c} and leave it in place for a month, collecting the fees, instead of depositing and withdrawing in the same week.',
    ],
    [
      'Make {n} on {c} your default swap route for one regular trade a week, keeping each trade above $10, so the volume builds steadily over the {w} window; gas is a few dollars per swap.',
      'Try {n}’s concentrated-liquidity range with about $100 on {c}, set the range around the current price, and adjust it only when the price leaves the range; check it weekly for 15 minutes.',
    ],
  ],
  Lending: [
    [
      'Supply about $100–250 of a major asset to {n} on {c} and leave it earning for at least a month; the supply is the protocol’s core action and costs roughly $5–20 in gas to enter.',
      'Borrow under 40% of that collateral, hold the loan for two weeks, then repay it in full, keeping the health factor above 2 throughout; the round trip shows both sides of {n}.',
    ],
    [
      'Deposit a stablecoin into {n}’s pool on {c} and hold the deposit through the whole {w} window, topping it up once mid-way by about $50; a topped-up deposit reads as a continuing user.',
      'Open a second, smaller supply position on {c2} if {n} runs there, about $50, and keep both positions live for a month; using two chains beats a single-chain deposit.',
    ],
  ],
  Yield: [
    [
      'Deposit about $100–250 into {n}’s largest vault on {c} and leave it compounding for a full month; entry costs roughly $5–20 in gas and the vault fee is shown before you confirm.',
      'Harvest the vault’s yield once after two weeks and restake it, so the record holds a complete deposit-and-harvest cycle rather than a deposit that was never touched again.',
    ],
    [
      'Split $200 across two of {n}’s vaults on {c} with different risk levels and compare the net yields after a month; keep both positions for the whole month so the test is honest.',
      'Move one vault position to {c2} after two weeks and hold it there for the rest of the {w} window; a position that moves chains is harder to mistake for a one-off deposit.',
    ],
  ],
  'Yield Aggregator': [
    [
      'Deposit about $100–250 into {n}’s flagship strategy on {c} and hold it for a month while the aggregator rotates the underlying positions; entry costs roughly $5–20 in gas.',
      'Run two of {n}’s strategies side by side for a month with $100 in each, then move the weaker one’s funds into the stronger; the comparison itself is the usage the record keeps.',
    ],
    [
      'Use {n}’s zap-in once with about $100 on {c}, then leave the position untouched for the whole {w} window; the zap saves the manual steps and costs a single transaction.',
      'Harvest and restake the strategy rewards after two weeks, and write down the net yield after fees; one full harvest cycle proves the aggregator was used end to end.',
    ],
  ],
  Derivatives: [
    [
      'Open a small perpetual position of about $50 notional on {n} via {c} at no more than 2x leverage and close it within the week; the round trip costs a few dollars and teaches you the funding rate.',
      'Place one limit order on {n} and let it fill or expire on its own, then compare the fill price with the mark price; a filled limit order is a cleaner record than a market order alone.',
    ],
    [
      'Trade once a week for a month on {n}, keeping each position under $50 notional and total exposure under $200; never raise leverage to chase a loss, and keep a note of every fill.',
      'Supply about $100 to {n}’s market-making vault if it has one and hold it for three weeks, so you are on the other side of the trades as well as making them.',
    ],
  ],
  RWA: [
    [
      'Buy or mint about $100–250 of {n}’s tokenised asset on {c}, read the underlying asset’s disclosure first, and hold it for at least a month; the purchase costs a few dollars plus gas.',
      'Claim the asset’s yield or distribution once after the first payout cycle and write down the amount and the date; a claimed distribution proves the position lived through a cycle.',
    ],
    [
      'Use {n}’s tokenised asset as collateral for a small loan (under 40% of its value), repay it within the month, and keep the loan-to-value conservative the whole time.',
      'Hold about $100 of {n}’s asset and $100 of a similar tokenised asset from another issuer for a month, then keep the one whose reporting you trust more.',
    ],
  ],
  'Risk Curators': [
    [
      'Deposit about $100–250 into a curated vault on {n} via {c}, read the curator’s strategy note first so you know what risk you accepted, and hold it for a full month; entry costs roughly $5–20 in gas.',
      'After a month, compare the curator’s reported return with the vault’s actual balance after fees; a full month is the smallest honest comparison, so do not judge it after a week.',
    ],
    [
      'Split $200 between two curators on {n} with different risk profiles and track both for a month; the split shows which curator’s judgement you would trust with more.',
      'Withdraw a small slice after a month to confirm the withdrawal timing, then redeposit it if the curator’s performance held up; the exit test costs one transaction.',
    ],
  ],
  'Onchain Capital Allocator': [
    [
      'Allocate about $100–250 through {n} on {c} to the strategy whose mandate you understand best and hold the allocation for at least a month; entry costs roughly $5–20 in gas.',
      'Read {n}’s allocation report after the first month and check that the deployed positions match what the mandate promised; an allocator that reports clearly is worth more than one that does not.',
    ],
    [
      'Try two allocations of $100 each with different horizons and compare their net returns after fees over a month; keep both for the full month before judging either.',
      'Rebalance once after a month, moving no more than a third of the allocation, and write down why; one deliberate rebalance beats weekly tinkering.',
    ],
  ],
  'Basis Trading': [
    [
      'Deposit about $100–250 into {n}’s basis strategy on {c} and hold it through at least one funding cycle (2–4 weeks); the strategy earns from the futures-spot gap, so a full cycle is the minimum test.',
      'Check the strategy’s funding-rate history before depositing and skip the week if funding is deeply negative; timing the entry to the rate is part of using a basis product well.',
    ],
    [
      'Split $200 between {n}’s delta-neutral vault and a plain holding of the same asset, and compare the two after a month; the comparison tells you whether the basis trade earned its keep.',
      'Withdraw and redeposit a small slice after a month to confirm the redemption timing; basis vaults can queue exits, and you should know the queue before you commit more.',
    ],
  ],
  CDP: [
    [
      'Open a collateralised debt position on {n} via {c} with about $200 of collateral and mint no more than 40% of its value in stablecoins; keep the collateral ratio above the protocol’s safe line.',
      'Repay a quarter of the minted debt after two weeks and top up collateral if the ratio drifts down; managing the position for a month shows you used the CDP, not just opened it.',
    ],
    [
      'Mint a small amount of {n}’s stablecoin, spend it in one real purchase or deposit, then buy it back and repay within the month; the round trip costs a few dollars in fees.',
      'Work out {n}’s liquidation price with its calculator before minting, and set a weekly reminder to check the ratio; a CDP left unchecked is how positions get liquidated.',
    ],
  ],
  Restaking: [
    [
      'Restake about $100–250 of staked assets through {n} on {c} and hold the position for at least a month; the restake costs roughly $5–20 in gas and the extra yield accrues on top of staking.',
      'Pick one operator or service {n} offers and keep the delegation unchanged for the whole month; switching operators weekly looks like farming, not use.',
    ],
    [
      'Deposit in two tranches a fortnight apart, about $100 each, and hold both for a month; the staggered entry shows sustained interest rather than a single deposit.',
      'Withdraw a small slice after a month to confirm the withdrawal queue, then redeposit it; restaking exits can queue, and you should know the timing.',
    ],
  ],
  'Liquidity Manager': [
    [
      'Deposit about $100–250 into a managed liquidity position on {n} via {c} and let the manager rebalance it for at least a month; entry costs roughly $5–20 in gas.',
      'Compare the managed position’s month return with an unmanaged position of the same pair, after fees; a month is the smallest honest comparison.',
    ],
    [
      'Try {n}’s narrow-range strategy with $100 and its wide-range strategy with $100 for a month, then keep the one whose fees beat its impermanent loss.',
      'Withdraw a small slice after a month to confirm the exit timing, then redeposit it if the manager’s performance held up.',
    ],
  ],
};

const GENERIC_CORE: CorePair[] = [
  [
    'Use {n}’s main feature on {c} with about $100–250, following its own guide, and keep the position open for at least a month; entry costs roughly $5–20 in gas.',
    'Repeat the same action once a week for a month, keeping each use above $10, so the record shows a habit rather than a single visit; each repeat costs one transaction.',
  ],
  [
    'Try {n} on {c} with a $50 test first, learn the fee and the timing, then scale to about $100–250 for the {w} window; the test costs a few dollars and prevents an expensive mistake.',
    'Combine two of {n}’s features in one session — deposit and then use the receipt elsewhere, for example — and hold the result for at least two weeks.',
  ],
];

function hashSlug(slug: string): number {
  let hash = 0;
  for (let i = 0; i < slug.length; i++) hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  return hash;
}

function fill(template: string, name: string, chain: string, chain2: string, window: string): string {
  return template.replaceAll('{n}', name).replaceAll('{c}', chain).replaceAll('{c2}', chain2).replaceAll('{w}', window);
}

/** The fourth step is paced by the protocol's own estimated launch window. */
function windowStep(name: string, window: string): string {
  if (window === 'Next 3 months') {
    return `Front-load the work: use ${name} weekly from now, because the estimated window is the next 3 months, and check its announcements twice a week so a launch, points snapshot or eligibility cut does not pass while you are away.`;
  }
  if (window === '3–6 months') {
    return `Keep a steady weekly rhythm on ${name} for the next 3–6 months — one real action a week, same wallet — and check its announcements weekly; the window is near enough that a gap month would cost you.`;
  }
  if (window === '6–12 months') {
    return `Pace yourself: use ${name} every two weeks for the next 6–12 months rather than burning out in a month, and check its announcements monthly; the window is far enough that consistency beats intensity.`;
  }
  return `Treat ${name} as a slow watch: use it once a month, keep the position small, and check its announcements quarterly; with a 12+ month window the work is staying on the list, not rushing it.`;
}

/** Five concrete farm steps for one protocol, each 20-600 characters. */
function farmSteps(p: SnapshotProtocol, window: string): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const chain2 = p.chains.length > 1 ? p.chains[1]! : chain;
  const variants = CORE_ACTIONS[p.category ?? ''] ?? GENERIC_CORE;
  const core = variants[hashSlug(p.slug) % variants.length]!;
  const test =
    `Open ${p.name} on ${chain} with a fresh wallet and run one small test transaction of about $25, so you learn the interface, the fee and the confirmation time before committing more; budget roughly $5–20 in gas and 10 minutes.`;
  const records =
    `Save every transaction hash, the dates and the amounts in a note, and check ${p.name}’s announcements monthly; the snapshot only records no token, so never pay anyone promising an early allocation.`;
  return [
    test,
    fill(core[0], p.name, chain, chain2, window),
    fill(core[1], p.name, chain, chain2, window),
    windowStep(p.name, window),
    records,
  ];
}

// ---------------------------------------------------------------------------
// Snapshot parsing and the radar build.
// ---------------------------------------------------------------------------

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!raw || typeof raw !== 'object') throw new Error('snapshot is not an object');
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot is missing protocols or watchlist');
  }
  if (typeof raw.as_of !== 'string' || typeof raw.floor_usd !== 'number') {
    throw new Error('snapshot is missing as_of or floor_usd');
  }
  return raw;
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const asOfMs = Date.parse(`${snapshot.as_of}T00:00:00Z`);
  const watchlist = new Set(snapshot.watchlist);

  const preToken = snapshot.protocols.filter(
    (p) => p.gecko_id === null && p.symbol === null && isLaunchCandidate(p),
  );
  const preTokenCount = snapshot.protocols.filter((p) => p.gecko_id === null && p.symbol === null).length;

  // Capital efficiency: TVL per chain, benchmarked per category (pre-token
  // peers only, at least 3, else the global pre-token median).
  const tvlPerChain = (p: SnapshotProtocol): number => p.tvl_usd / Math.max(p.chains.length, 1);
  const effByCategory = new Map<string, number[]>();
  for (const p of preToken) {
    const key = p.category ?? '';
    const list = effByCategory.get(key) ?? [];
    list.push(tvlPerChain(p));
    effByCategory.set(key, list);
  }
  const globalEff = median(preToken.map(tvlPerChain));
  const effMedianFor = (category: string | null): number => {
    const peers = effByCategory.get(category ?? '') ?? [];
    return peers.length >= 3 ? median(peers) : globalEff;
  };

  // Inflow momentum: the 30-day run-rate inflow in dollars, benchmarked
  // against the median POSITIVE inflow of the category's pre-token peers
  // (at least 3 positives, else the global positive median).
  const inflowByCategory = new Map<string, number[]>();
  const allPositive: number[] = [];
  for (const p of preToken) {
    const inflow = p.tvl_usd * monthlyRate(p.change_7d);
    if (inflow > 0) {
      allPositive.push(inflow);
      const key = p.category ?? '';
      const list = inflowByCategory.get(key) ?? [];
      list.push(inflow);
      inflowByCategory.set(key, list);
    }
  }
  const globalPosInflow = median(allPositive);
  const posInflowMedianFor = (category: string | null): number => {
    const peers = inflowByCategory.get(category ?? '') ?? [];
    if (peers.length >= 3) return median(peers);
    return globalPosInflow;
  };

  // Median tokenless age, for protocols whose listed_at is missing.
  const ages = snapshot.protocols
    .map((p) => ageDays(p.listed_at, asOfMs))
    .filter((a): a is number => a !== null);
  const medianAge = ages.length > 0 ? median(ages) : 365;

  const rows: BoardRow[] = preToken.map((p) => {
    const age = ageDays(p.listed_at, asOfMs) ?? medianAge;
    const effRatio = tvlPerChain(p) / Math.max(effMedianFor(p.category), 1);
    // Log-compressed, not linearly clamped: a linear [0.5, 2.0] clamp put
    // 60 rows at the cap and 49 at the floor, so the factor stopped ranking.
    // log10 spreads a 100x efficiency gap across the factor's range instead.
    const efficiency = clamp(1 + 0.5 * Math.log10(Math.max(effRatio, 0.001)), 0.5, 2.0);
    const monthly = monthlyRate(p.change_7d);
    const inflow30d = Math.round(p.tvl_usd * monthly);
    const posMedian = Math.max(posInflowMedianFor(p.category), 1);
    const inflowRatio = inflow30d / posMedian;
    // Same log compression for momentum: an inflow 100x its category's
    // median positive inflow is strong, not infinitely strong, and a large
    // outflow is bad without zeroing the protocol.
    const momentum = clamp(1 + 0.35 * Math.sign(inflowRatio) * Math.log10(1 + Math.abs(inflowRatio)), 0.5, 2.0);
    const timing = timingFactor(age);
    const implied = Math.min(
      MAX_IMPLIED,
      Math.max(1, Math.round(p.tvl_usd * efficiency * momentum * timing)),
    );
    const window = launchWindow(age, inflow30d > 0);
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: implied,
      farm_steps: farmSteps(p, window),
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      inflow_30d_usd: inflow30d,
      efficiency: Math.round(efficiency * 1000) / 1000,
      momentum: Math.round(momentum * 1000) / 1000,
      timing: Math.round(timing * 1000) / 1000,
      momentum_score: momentumScore(monthly, effRatio, timing),
      launch_window: window,
      listed_at: p.listed_at,
      on_watchlist: watchlist.has(p.slug),
    };
  });

  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  rows.forEach((row, index) => {
    row.rank = index + 1;
  });

  const radar: RadarData = {
    meta: {
      as_of: snapshot.as_of,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      protocol_count: snapshot.protocols.length,
      watchlist_count: snapshot.watchlist.length,
      board_rows: rows.length,
      pre_token_count: preTokenCount,
      model:
        'implied value = TVL x capital-efficiency factor (TVL per chain vs category median) x inflow-momentum factor (30-day run-rate inflow in dollars vs median positive category inflow) x launch-timing factor (tenure with no token, peaking near two years). Momentum score 0-100 blends the monthlyised inflow rate 50, the efficiency ratio 30, timing 20.',
    },
    rows,
  };
  return { board: rows, radar };
}

/** The gate's own shape, checked before anything is written. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100) return `board holds ${board.length} rows, fewer than 100`;
  const watchlist = new Set(snapshot.watchlist);
  const seen = new Set<string>();
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  for (const row of board) {
    if (!slugs.has(row.slug)) return `row names ${row.slug}, not in the snapshot`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    watchlist.delete(row.slug);
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `${row.slug}: ${row.farm_steps.length} farm steps`;
    }
    for (const step of row.farm_steps) {
      const trimmed = step.trim();
      if (trimmed.length < 20 || trimmed.length > 600) {
        return `${row.slug}: farm step of ${trimmed.length} characters`;
      }
    }
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1) {
      return `${row.slug}: implied value ${row.implied_value_usd}`;
    }
  }
  if (watchlist.size > 0) return `watchlist slugs missing: ${[...watchlist].slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `ranks are not 1..N (first gap at ${i + 1})`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `implied value rises from rank ${i} to ${i + 1}`;
    }
  }
  if (new Set(board.map((r) => r.implied_value_usd)).size < 2) return 'all implied values are equal';
  return null;
}

/** dashboard/data.js: one script tag, no fetch, so the page works offline. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR_DATA = ${JSON.stringify(radar)};\n`;
}
