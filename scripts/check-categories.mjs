// Lists every category, how many players match it, and whether it is usable.
// Exits with an error if fewer than MIN_CATEGORIES are usable.
// Run: npm run check            (add --all to also list the rejected ones)
import { readFileSync } from "node:fs";
import { eligibleCategories, FAMILY_LABELS } from "../public/js/categories.js";
import { GridGenerator } from "../public/js/generator.js";
import { CONFIG } from "./config.mjs";

const { meta, players } = JSON.parse(readFileSync(new URL("../public/data/players.json", import.meta.url)));
const { all, eligible } = eligibleCategories(players, { ...CONFIG.categories, refDate: meta.refDate });
const gen = new GridGenerator(eligible, CONFIG.grid);
const showAll = process.argv.includes("--all");

const byFamily = new Map();
for (const c of eligible) byFamily.set(c.family, (byFamily.get(c.family) || []).concat(c));
for (const [fam, list] of byFamily) {
  console.log(`\n${FAMILY_LABELS[fam] || fam} (${list.length})`);
  for (const c of list) console.log(`  ${String(c.members.length).padStart(4)}  ${c.label}`);
}
if (showAll) {
  const ok = new Set(eligible.map((c) => c.id));
  console.log("\nRejected (too few or too many players):");
  for (const c of all.filter((c) => !ok.has(c.id))) console.log(`  ${c.label}`);
}

// Rough count of distinct grids: every valid 3x3 crossing is a candidate.
console.log(`\nPlayers:                     ${players.length}${meta.sample ? "  (SAMPLE DATA)" : ""}`);
console.log(`Categories built:            ${all.length}`);
console.log(`Usable categories:           ${eligible.length}  (each usable on rows AND columns)`);
console.log(`Valid row×column pairings:   ${gen.validPairs.toLocaleString()}`);
const usableAll = eligible.filter((c, i) => gen.cross[i].reduce((a, b) => a + b, 0) >= 3).length;
console.log(`Categories that can anchor a grid: ${usableAll}`);

if (usableAll < CONFIG.minCategories) {
  console.error(`\n✗ Only ${usableAll} categories can appear in a grid (need ${CONFIG.minCategories}). Lower grid.minAnswers or categories.minPlayers in scripts/config.mjs, or add players.`);
  process.exit(1);
}
console.log(`\n✓ ${usableAll} categories can appear in a grid, every square with ${CONFIG.grid.minAnswers}+ answers (target ${CONFIG.minCategories}+)`);
