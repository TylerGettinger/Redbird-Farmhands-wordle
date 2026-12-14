// Grid generator — picks 3 row + 3 column categories so every cell is solvable.
import { EXCLUSIVE_FAMILIES } from "./categories.js";

export function hashString(s) {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return (h >>> 0) || 1;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function intersect(a, b) {
  const [small, big] = a.members.length <= b.memberSet.size ? [a, b] : [b, a];
  return small.members.filter((i) => big.memberSet.has(i));
}

export class GridGenerator {
  /**
   * @param {Array} cats eligible categories (with members/memberSet)
   * @param {object} opts minAnswers: valid players needed per cell
   *                      maxPerFamily: max categories from one family in a grid
   *                      familyMax: per-family overrides, e.g. { firstLetter: 1 }
   */
  constructor(cats, { minAnswers = 2, maxPerFamily = 2, familyMax = {} } = {}) {
    this.cats = cats;
    this.minAnswers = minAnswers;
    this.maxPerFamily = maxPerFamily;
    this.familyMax = familyMax;
    this.index = new Map(cats.map((c, i) => [c.id, i]));
    const n = cats.length;
    // cross[i][j]: i and j can meet in a cell (different axes)
    // nested[i][j]: one category contains the other (redundant pairing)
    this.cross = Array.from({ length: n }, () => new Uint8Array(n));
    this.nested = Array.from({ length: n }, () => new Uint8Array(n));
    let pairs = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = cats[i], b = cats[j];
        const k = intersect(a, b).length;
        const isNested = k === a.members.length || k === b.members.length;
        this.nested[i][j] = this.nested[j][i] = isNested ? 1 : 0;
        const sameExclusive = a.family === b.family && EXCLUSIVE_FAMILIES.has(a.family);
        const ok = !sameExclusive && !isNested && k >= minAnswers;
        this.cross[i][j] = this.cross[j][i] = ok ? 1 : 0;
        if (ok) pairs++;
      }
    }
    this.validPairs = pairs;
  }

  answers(rowId, colId) {
    const a = this.cats[this.index.get(rowId)], b = this.cats[this.index.get(colId)];
    if (!a || !b) return [];
    return intersect(a, b);
  }

  // Is there a way to fill all 9 cells with 9 different players? (bipartite matching)
  solvable(rows, cols) {
    const cells = [];
    for (const r of rows) for (const c of cols) cells.push(intersect(this.cats[r], this.cats[c]));
    const owner = new Map();
    const tryCell = (ci, seen) => {
      for (const p of cells[ci]) {
        if (seen.has(p)) continue;
        seen.add(p);
        if (!owner.has(p) || tryCell(owner.get(p), seen)) { owner.set(p, ci); return true; }
      }
      return false;
    };
    return cells.every((_, ci) => tryCell(ci, new Set()));
  }

  /**
   * @param {function} rng  () => [0,1)
   * @param {function} weight (category) => relative pick weight (e.g. lower if used recently)
   * @param {Set} avoid grid signatures that must not be produced again
   */
  generate(rng, { weight = () => 1, avoid = new Set(), maxAttempts = 4000 } = {}) {
    const n = this.cats.length;
    const all = [...Array(n).keys()];
    const pick = (cands) => {
      let total = 0;
      const w = cands.map((i) => { const x = Math.max(0, weight(this.cats[i])); total += x; return x; });
      if (!cands.length || total <= 0) return -1;
      let r = rng() * total;
      for (let k = 0; k < cands.length; k++) { r -= w[k]; if (r <= 0) return cands[k]; }
      return cands[cands.length - 1];
    };
    const familyOk = (chosen, i) => {
      const fam = this.cats[i].family;
      const max = this.familyMax[fam] ?? this.maxPerFamily;
      return chosen.filter((c) => this.cats[c].family === fam).length < max;
    };
    // Same axis: no duplicates, no nested pairs (e.g. "10+ HR" with "20+ HR").
    const axisOk = (axis, i) => !axis.includes(i) && axis.every((a) => !this.nested[a][i]);

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const rows = [pick(all)];
      if (rows[0] < 0) break;
      const cols = [];
      while (cols.length < 3) {
        const cands = all.filter((i) => this.cross[rows[0]][i] && axisOk(cols, i) && familyOk([...rows, ...cols], i));
        const c = pick(cands);
        if (c < 0) break;
        cols.push(c);
      }
      if (cols.length < 3) continue;
      while (rows.length < 3) {
        const cands = all.filter((i) => cols.every((c) => this.cross[c][i]) && axisOk(rows, i) && familyOk([...rows, ...cols], i));
        const r = pick(cands);
        if (r < 0) break;
        rows.push(r);
      }
      if (rows.length < 3) continue;
      // Exclusive families may sit on one axis only.
      const rowFams = new Set(rows.map((r) => this.cats[r].family));
      if (cols.some((c) => EXCLUSIVE_FAMILIES.has(this.cats[c].family) && rowFams.has(this.cats[c].family))) continue;
      if (!this.solvable(rows, cols)) continue;
      // Shuffle order so the "first pick" isn't always top-left.
      const sh = (a) => a.map((x) => [rng(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
      const R = sh(rows).map((i) => this.cats[i].id), C = sh(cols).map((i) => this.cats[i].id);
      const sig = [...R].sort().join("|") + "#" + [...C].sort().join("|");
      const sigFlip = [...C].sort().join("|") + "#" + [...R].sort().join("|");
      if (avoid.has(sig) || avoid.has(sigFlip)) continue;
      return { rows: R, cols: C, sig };
    }
    return null;
  }

  // Check a stored puzzle still works with the current data.
  isValid(puzzle) {
    const r = puzzle.rows.map((id) => this.index.get(id)), c = puzzle.cols.map((id) => this.index.get(id));
    if ([...r, ...c].some((x) => x === undefined)) return false;
    for (const a of r) for (const b of c) if (!this.cross[a][b]) return false;
    return this.solvable(r, c);
  }
}

export const signature = (p) => [...p.rows].sort().join("|") + "#" + [...p.cols].sort().join("|");
