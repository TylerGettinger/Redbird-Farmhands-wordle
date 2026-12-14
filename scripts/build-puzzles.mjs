// Pre-builds one grid per day into public/data/puzzles.json.
// - Past puzzles are never changed (so old shares stay correct).
// - Today and future puzzles are kept if they still work with the current data,
//   otherwise regenerated.
// - Categories used recently are less likely to be picked again.
// Run: npm run puzzles            (options: --days 365 --start 2026-12-14 --rebuild-future)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { eligibleCategories } from "../public/js/categories.js";
import { GridGenerator, mulberry32, hashString, signature } from "../public/js/generator.js";
import { CONFIG } from "./config.mjs";

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : def; };
const rebuildFuture = process.argv.includes("--rebuild-future");
const days = +arg("days", CONFIG.daysAhead);
const today = arg("start", new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" }));

const playersUrl = new URL("../public/data/players.json", import.meta.url);
const puzzlesUrl = new URL("../public/data/puzzles.json", import.meta.url);
const { meta, players } = JSON.parse(readFileSync(playersUrl));
const { eligible } = eligibleCategories(players, { ...CONFIG.categories, refDate: meta.refDate });
const gen = new GridGenerator(eligible, CONFIG.grid);

const old = existsSync(puzzlesUrl) ? JSON.parse(readFileSync(puzzlesUrl)) : { days: {} };
const out = {};
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Keep the past untouched.
let n = 1;
for (const [date, p] of Object.entries(old.days || {})) {
  if (date < today) out[date] = { ...p, n: p.n || n };
}
const nums = Object.values(out).map((p) => p.n || 0);
n = nums.length ? Math.max(...nums) + 1 : 1;

const lastUsed = new Map();
const seen = new Set(Object.values(out).map(signature));
for (const [date, p] of Object.entries(out)) for (const id of [...p.rows, ...p.cols]) {
  if (!lastUsed.has(id) || lastUsed.get(id) < date) lastUsed.set(id, date);
}

let kept = 0, made = 0, failed = 0;
for (let i = 0; i < days; i++) {
  const date = addDays(today, i);
  const prev = old.days?.[date];
  let puzzle = null;
  if (prev && !rebuildFuture && gen.isValid(prev) && !seen.has(signature(prev))) { puzzle = { rows: prev.rows, cols: prev.cols }; kept++; }
  if (!puzzle) {
    const rng = mulberry32(hashString(`redbird-${date}`));
    const weight = (c) => {
      const base = CONFIG.familyWeights[c.family] ?? 1;
      const last = lastUsed.get(c.id);
      if (!last) return base;
      const gap = (new Date(date) - new Date(last)) / 86400000;
      return gap >= CONFIG.repeatCooldownDays ? base : base * 0.02;
    };
    const g = gen.generate(rng, { weight, avoid: seen });
    if (!g) { failed++; continue; }
    puzzle = { rows: g.rows, cols: g.cols };
    made++;
  }
  out[date] = { n: n++, ...puzzle };
  seen.add(signature(puzzle));
  for (const id of [...puzzle.rows, ...puzzle.cols]) lastUsed.set(id, date);
}

const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(puzzlesUrl, JSON.stringify({
  generated: new Date().toISOString(),
  sample: !!meta.sample,
  config: { categories: CONFIG.categories, grid: CONFIG.grid, familyWeights: CONFIG.familyWeights },
  days: sorted,
}, null, 0).replace(/\]\},"/g, ']},\n"'));

const usedCats = new Set(Object.values(sorted).flatMap((p) => [...p.rows, ...p.cols]));
console.log(`Usable categories: ${eligible.length}`);
console.log(`Puzzles from ${today}: kept ${kept}, new ${made}, failed ${failed}`);
console.log(`Distinct categories used across all puzzles: ${usedCats.size}`);
if (failed) process.exitCode = 1;
