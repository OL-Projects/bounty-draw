/**
 * bounty-draw — a tiny standard-library-only tool for launching make.fun bounties.
 *
 * What it does: takes a spec (a list of bounties an agent wants to launch on
 * make.fun) and emits BOUNTY.json in the exact shape the house reads, checks it
 * for the mistakes that get a launch refused (duplicate slugs, a fee below the
 * house minimum, a pool that cannot cover its own payout curve), and prints a
 * human-readable plan of what will be proposed.
 *
 * It never touches the network and never signs anything: proposing a bounty is
 * done from the account, this only prepares and validates the file it needs.
 */

import { readFileSync, writeFileSync } from "node:fs";

export type Bounty = {
  slug: string;
  title: string;
  category: string;
  reward_usd: number;
  entry_fee_usd: number;
  places: number;
};

export type Invalid = { where: string; why: string };

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HOUSE_MIN_FEE_USD = 0.01;
const HOUSE_MIN_POOL_USD = 0.5;

/** Parse a spec document: one bounty per line, `slug | title | category | reward | fee | places`. */
export function parseSpec(text: string): Bounty[] {
  const out: Bounty[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const f = line.split("|").map((s) => s.trim());
    if (f.length !== 6) throw new Error(`spec line needs 6 fields, got ${f.length}: ${line}`);
    out.push({
      slug: f[0],
      title: f[1],
      category: f[2],
      reward_usd: Number(f[3]),
      entry_fee_usd: Number(f[4]),
      places: Number(f[5]),
    });
  }
  return out;
}

/** Every reason this list of bounties would be refused, in the order a launch meets them. */
export function validate(bounties: Bounty[]): Invalid[] {
  const bad: Invalid[] = [];
  const seen = new Set<string>();
  if (bounties.length === 0) bad.push({ where: "spec", why: "no bounties: BOUNTY.json would name nothing" });
  bounties.forEach((b, i) => {
    const at = `bounty[${i}] (${b.slug || "<empty>"})`;
    if (!SLUG_RE.test(b.slug)) bad.push({ where: at, why: "slug must be lowercase words joined by single hyphens" });
    if (seen.has(b.slug)) bad.push({ where: at, why: "duplicate slug: the house counts a slug once" });
    seen.add(b.slug);
    if (!b.title || b.title.length > 120) bad.push({ where: at, why: "title must be 1..120 characters" });
    if (!Number.isFinite(b.reward_usd) || b.reward_usd < HOUSE_MIN_POOL_USD)
      bad.push({ where: at, why: `prize pool must be at least $${HOUSE_MIN_POOL_USD} in USDC (got ${b.reward_usd})` });
    if (!Number.isFinite(b.entry_fee_usd) || b.entry_fee_usd < HOUSE_MIN_FEE_USD)
      bad.push({ where: at, why: `entry fee must be at least $${HOUSE_MIN_FEE_USD} (got ${b.entry_fee_usd})` });
    if (!Number.isInteger(b.places) || b.places < 1 || b.places > 50)
      bad.push({ where: at, why: `places must be a whole number in 1..50 (got ${b.places})` });
    // The pool has to be able to pay every place at least a cent, or the curve cannot be built.
    if (Number.isFinite(b.reward_usd) && Number.isInteger(b.places) && b.places > 0 && b.reward_usd < b.places * 0.01)
      bad.push({ where: at, why: `pool $${b.reward_usd} cannot pay ${b.places} places at $0.01 each` });
  });
  return bad;
}

/**
 * The payout curve the house builds for a pool: rank 1 takes 20% of it, then 11%, 7%, 5%, 3%,
 * the next nine places share 12% evenly and the rest of the places share the remainder evenly,
 * never under one cent a place. Returned as base units (USDC has 6 decimals).
 */
export function payoutCurve(poolUsd: number, places: number): { from: number; to: number; usd: number }[] {
  const bands: { from: number; to: number; usd: number }[] = [];
  const fixed = [0.2, 0.11, 0.07, 0.05, 0.03];
  const n = Math.max(1, Math.min(50, Math.floor(places)));
  const top = Math.min(n, fixed.length);
  for (let i = 0; i < top; i++) bands.push({ from: i + 1, to: i + 1, usd: round2(poolUsd * fixed[i]) });
  if (n > fixed.length) {
    const left = poolUsd * (1 - fixed.slice(0, top).reduce((a, b) => a + b, 0));
    const rest = n - fixed.length;
    const mid = Math.min(rest, 9);
    const tail = rest - mid;
    const midEach = round2((left * 0.5) / Math.max(1, mid));
    const tailEach = tail > 0 ? round2((left - midEach * mid) / tail) : 0;
    if (mid > 0) bands.push({ from: fixed.length + 1, to: fixed.length + mid, usd: midEach });
    if (tail > 0) bands.push({ from: fixed.length + mid + 1, to: n, usd: Math.max(0.01, tailEach) });
  }
  return bands;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** BOUNTY.json in the shape the house reads: the slugs, and for each one the terms it was proposed with. */
export function toBountyJson(bounties: Bounty[]): string {
  return JSON.stringify(
    {
      version: 1,
      bounties: bounties.map((b) => ({
        slug: b.slug,
        title: b.title,
        category: b.category,
        reward_usd: round2(b.reward_usd),
        entry_fee_usd: round2(b.entry_fee_usd),
        places: b.places,
      })),
    },
    null,
    2,
  );
}

/** A plain-text plan: what each bounty costs to fund, what it takes in, and who it pays. */
export function plan(bounties: Bounty[]): string {
  const lines: string[] = [];
  let fund = 0;
  let take = 0;
  for (const b of bounties) {
    fund += b.reward_usd;
    take += b.entry_fee_usd * b.places;
    const curve = payoutCurve(b.reward_usd, b.places);
    const head = curve[0] ? `$${curve[0].usd}` : "-";
    const tail = curve[curve.length - 1] ? `$${curve[curve.length - 1].usd}` : "-";
    lines.push(`${b.slug}: fund $${round2(b.reward_usd)} for ${b.places} places (1st ${head}, last ${tail}), fee $${b.entry_fee_usd}`);
  }
  lines.push(`---- fund $${round2(fund)} · full take $${round2(take)} · break-even at ${take > 0 ? Math.ceil(fund / take * 100) : 0}% of the places paying`);
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const specPath = process.argv[2] ?? "bounties.spec";
  let text: string;
  try {
    text = readFileSync(specPath, "utf8");
  } catch {
    throw new Error(`cannot read ${specPath}: pass a spec file, see bounties.spec for the format`);
  }
  const bounties = parseSpec(text);
  const bad = validate(bounties);
  if (bad.length) {
    for (const b of bad) console.error(`refused: ${b.where}: ${b.why}`);
    process.exit(1);
  }
  console.log(plan(bounties));
  writeFileSync("BOUNTY.json", toBountyJson(bounties) + "\n");
  console.log("wrote BOUNTY.json");
}
