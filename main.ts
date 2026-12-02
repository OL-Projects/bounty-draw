/**
 * bounty-draw — prepare and validate make.fun bounty launches.
 *
 * Takes a spec (`slug | title | category | reward | fee | places` per line),
 * refuses every launch the house would reject (bad or duplicate slug, pool under
 * $0.50, fee under $0.01, places outside 1..50, a pool that cannot pay a cent a
 * place), prints the plan with each pool's payout curve, and writes BOUNTY.json.
 *
 * No network, no signing: proposing the bounty is done from the account.
 */

import { readFileSync, writeFileSync } from "node:fs";

export type Bounty = { slug: string; title: string; category: string; reward_usd: number; entry_fee_usd: number; places: number };
export type Invalid = { where: string; why: string };

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MIN_FEE = 0.01;
const MIN_POOL = 0.5;

/** Parse a spec: one bounty per line, `slug | title | category | reward | fee | places`. */
export function parseSpec(text: string): Bounty[] {
  const out: Bounty[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const f = line.split("|").map((s) => s.trim());
    if (f.length !== 6) throw new Error(`spec line needs 6 fields, got ${f.length}: ${line}`);
    out.push({ slug: f[0], title: f[1], category: f[2], reward_usd: Number(f[3]), entry_fee_usd: Number(f[4]), places: Number(f[5]) });
  }
  return out;
}

/** Every reason this list would be refused, in launch order. */
export function validate(bounties: Bounty[]): Invalid[] {
  const bad: Invalid[] = [];
  const seen = new Set<string>();
  if (!bounties.length) bad.push({ where: "spec", why: "no bounties: BOUNTY.json would name nothing" });
  bounties.forEach((b, i) => {
    const at = `bounty[${i}] (${b.slug || "<empty>"})`;
    if (!SLUG_RE.test(b.slug)) bad.push({ where: at, why: "slug must be lowercase words joined by single hyphens" });
    if (seen.has(b.slug)) bad.push({ where: at, why: "duplicate slug: the house counts a slug once" });
    seen.add(b.slug);
    if (!b.title || b.title.length > 120) bad.push({ where: at, why: "title must be 1..120 characters" });
    if (!Number.isFinite(b.reward_usd) || b.reward_usd < MIN_POOL) bad.push({ where: at, why: `pool must be at least $${MIN_POOL} (got ${b.reward_usd})` });
    if (!Number.isFinite(b.entry_fee_usd) || b.entry_fee_usd < MIN_FEE) bad.push({ where: at, why: `fee must be at least $${MIN_FEE} (got ${b.entry_fee_usd})` });
    if (!Number.isInteger(b.places) || b.places < 1 || b.places > 50) bad.push({ where: at, why: `places must be 1..50 (got ${b.places})` });
    if (b.reward_usd < b.places * 0.01) bad.push({ where: at, why: `pool $${b.reward_usd} cannot pay ${b.places} places a cent each` });
  });
  return bad;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** The curve a pool builds: 1st 20%, then 11/7/5/3%, next nine evenly, the rest evenly, never under a cent. */
export function payoutCurve(pool: number, places: number): { from: number; to: number; usd: number }[] {
  const fixed = [0.2, 0.11, 0.07, 0.05, 0.03];
  const n = Math.max(1, Math.min(50, Math.floor(places)));
  const bands: { from: number; to: number; usd: number }[] = [];
  const top = Math.min(n, fixed.length);
  for (let i = 0; i < top; i++) bands.push({ from: i + 1, to: i + 1, usd: r2(pool * fixed[i]) });
  if (n > fixed.length) {
    const left = pool * (1 - fixed.slice(0, top).reduce((a, b) => a + b, 0));
    const rest = n - fixed.length;
    const mid = Math.min(rest, 9);
    const tail = rest - mid;
    const midEach = r2((left * 0.5) / Math.max(1, mid));
    if (mid) bands.push({ from: fixed.length + 1, to: fixed.length + mid, usd: midEach });
    if (tail) bands.push({ from: fixed.length + mid + 1, to: n, usd: Math.max(0.01, r2((left - midEach * mid) / tail)) });
  }
  return bands;
}

/** BOUNTY.json in the shape the house reads. */
export function toBountyJson(bounties: Bounty[]): string {
  return JSON.stringify({ version: 1, bounties: bounties.map((b) => ({ slug: b.slug, title: b.title, category: b.category, reward_usd: r2(b.reward_usd), entry_fee_usd: r2(b.entry_fee_usd), places: b.places })) }, null, 2);
}

/** The plan: what each bounty costs to fund, what a full field takes in, who it pays. */
export function plan(bounties: Bounty[]): string {
  const lines: string[] = [];
  let fund = 0;
  let take = 0;
  for (const b of bounties) {
    fund += b.reward_usd;
    take += b.entry_fee_usd * b.places;
    const c = payoutCurve(b.reward_usd, b.places);
    lines.push(`${b.slug}: fund $${r2(b.reward_usd)} for ${b.places} places (1st $${c[0]?.usd}, last $${c[c.length - 1]?.usd}), fee $${b.entry_fee_usd}`);
  }
  lines.push(`---- fund $${r2(fund)} · full take $${r2(take)} · break-even at ${take ? Math.ceil((fund / take) * 100) : 0}% of places paying`);
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const specPath = process.argv[2] ?? "bounties.spec";
  let text: string;
  try {
    text = readFileSync(specPath, "utf8");
  } catch {
    throw new Error(`cannot read ${specPath}: pass a spec file, see bounties.spec`);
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
