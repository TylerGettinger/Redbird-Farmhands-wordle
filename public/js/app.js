import { eligibleCategories, FAMILY_LABELS, LEVELS, LEVEL_NAMES } from "./categories.js";
import { GridGenerator, mulberry32, hashString } from "./generator.js";

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

// ---------- data ----------
const [pdata, puz] = await Promise.all([
  fetch("data/players.json").then((r) => r.json()),
  fetch("data/puzzles.json").then((r) => r.json()).catch(() => ({ days: {}, config: {} })),
]);
const players = pdata.players;
const cfg = puz.config || {};
const { eligible } = eligibleCategories(players, { ...(cfg.categories || {}), refDate: pdata.meta.refDate });
const gen = new GridGenerator(eligible, cfg.grid || {});
const catById = new Map(eligible.map((c) => [c.id, c]));
const idxById = new Map(players.map((p, i) => [p.id, i]));
const familyWeight = (c) => (cfg.familyWeights || {})[c.family] ?? 1;

if (pdata.meta.sample) $("sampleBanner").classList.remove("hidden");
$("dataNote").textContent = ` · ${players.length} players · ${eligible.length} categories`;

const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const searchIndex = players.map((p, i) => ({ i, key: norm(p.name) }));
const peak = (p) => { const lv = new Set(p.seasons.map((s) => s.level)); return [...LEVELS].reverse().find((l) => lv.has(l)); };
const metaLine = (p) => [p.pos, peak(p) ? LEVEL_NAMES[peak(p)] : null].filter(Boolean).join(" · ");
const todayISO = () => new Date().toLocaleDateString("en-CA");
const prettyDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

// ---------- puzzle selection ----------
const params = new URLSearchParams(location.search);
const dailyDates = Object.keys(puz.days || {}).filter((d) => d <= todayISO()).sort();
let mode, key, puzzle, title;

function loadPuzzle() {
  const practice = params.get("practice");
  if (practice) {
    mode = "practice";
    key = `practice-${practice}`;
    const g = gen.generate(mulberry32(hashString(practice)), { weight: familyWeight });
    puzzle = g;
    title = `Practice grid`;
  } else {
    mode = "daily";
    const date = params.get("date") && params.get("date") <= todayISO() ? params.get("date") : todayISO();
    key = `daily-${date}`;
    const stored = puz.days?.[date];
    if (stored && gen.isValid(stored)) {
      puzzle = stored;
    } else {
      // No pre-built puzzle for this date (or the data changed): build one from the date.
      puzzle = gen.generate(mulberry32(hashString(`redbird-${date}`)), { weight: familyWeight });
    }
    title = `${stored?.n ? `#${stored.n} · ` : ""}${prettyDate(date)}`;
    puzzle = puzzle && { ...puzzle, date };
  }
}
loadPuzzle();

// ---------- state ----------
const fresh = () => ({ guesses: 9, cells: Array(9).fill(null), wrong: 0, done: false });
let state = store.get(`rg-${key}`, null) || fresh();
const save = () => store.set(`rg-${key}`, state);
const usedIds = () => new Set(state.cells.filter(Boolean));
let revealMode = state.done;

// ---------- render ----------
function header(cat, cls) {
  const d = document.createElement("div");
  d.className = `head ${cls}`;
  d.innerHTML = `<span class="fam">${FAMILY_LABELS[cat.family] || ""}</span><span></span>`;
  d.lastChild.textContent = cat.label;
  return d;
}

function render() {
  const grid = $("grid");
  grid.innerHTML = "";
  $("puzzleTitle").textContent = title;
  if (!puzzle) { grid.textContent = "Couldn't build a grid from this data."; return; }
  const rows = puzzle.rows.map((id) => catById.get(id)), cols = puzzle.cols.map((id) => catById.get(id));

  const corner = document.createElement("div");
  corner.className = "corner";
  corner.innerHTML = state.done
    ? `<span class="num">${state.cells.filter(Boolean).length}/9</span><span class="lbl">score</span>`
    : `<span class="num">${state.guesses}</span><span class="lbl">${state.guesses === 1 ? "guess" : "guesses"} left</span>`;
  grid.append(corner);
  cols.forEach((c) => grid.append(header(c, "col")));

  rows.forEach((r, ri) => {
    grid.append(header(r, "row"));
    cols.forEach((c, ci) => {
      const k = ri * 3 + ci;
      const b = document.createElement("button");
      b.className = "cell";
      b.dataset.k = k;
      const pid = state.cells[k];
      const total = gen.answers(r.id, c.id).length;
      if (pid) {
        const p = players[idxById.get(pid)];
        b.classList.add("filled");
        b.innerHTML = `<div class="pname"></div><div class="pmeta"></div><div class="rarity"></div>`;
        b.querySelector(".pname").textContent = p.name;
        b.querySelector(".pmeta").textContent = metaLine(p);
        b.querySelector(".rarity").textContent = `${total} possible`;
        b.setAttribute("aria-label", `${r.label} and ${c.label}: ${p.name}`);
      } else {
        b.setAttribute("aria-label", `${r.label} and ${c.label}: empty`);
      }
      if (state.done) { b.classList.add("locked", "reveal"); b.onclick = () => showAnswers(ri, ci); }
      else if (!pid) b.onclick = () => openSearch(ri, ci);
      grid.append(b);
    });
  });

  $("btnGiveUp").classList.toggle("hidden", state.done);
  $("btnResults").classList.toggle("hidden", !state.done);
  $("btnPractice").textContent = mode === "practice" ? "New practice grid" : "Practice grid";
  $("btnDaily").classList.toggle("hidden", mode !== "practice");

  const i = dailyDates.indexOf(puzzle.date);
  $("prevDay").disabled = mode !== "daily" || i <= 0;
  $("nextDay").disabled = mode !== "daily" || i < 0 || i >= dailyDates.length - 1;
  $("prevDay").style.visibility = $("nextDay").style.visibility = mode === "daily" ? "visible" : "hidden";
}

// ---------- search ----------
let active = null; // {ri, ci}
let sel = 0;
function promptHTML(ri, ci) {
  const r = catById.get(puzzle.rows[ri]), c = catById.get(puzzle.cols[ci]);
  const span = (t) => { const s = document.createElement("span"); s.textContent = t; return s.outerHTML; };
  return `${span(r.label)}<span class="and">+</span>${span(c.label)}`;
}
function openSearch(ri, ci) {
  active = { ri, ci };
  $("searchPrompt").innerHTML = promptHTML(ri, ci);
  $("searchInput").value = "";
  renderResults();
  $("searchDlg").showModal();
  $("searchInput").focus();
}
function renderResults() {
  const q = norm($("searchInput").value.trim());
  const ul = $("searchResults");
  ul.innerHTML = "";
  if (q.length < 2) { ul.innerHTML = `<li class="empty">Type at least 2 letters…</li>`; return; }
  const terms = q.split(/\s+/);
  const used = usedIds();
  const hits = searchIndex.filter((s) => terms.every((t) => s.key.includes(t)))
    .sort((a, b) => (a.key.startsWith(q) ? 0 : 1) - (b.key.startsWith(q) ? 0 : 1) || a.key.localeCompare(b.key))
    .slice(0, 15);
  if (!hits.length) { ul.innerHTML = `<li class="empty">No prospect matches that name.</li>`; return; }
  sel = Math.min(sel, hits.length - 1);
  hits.forEach((h, n) => {
    const p = players[h.i];
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<span class="nm"></span><span class="meta"></span>`;
    b.querySelector(".nm").textContent = p.name;
    b.querySelector(".meta").textContent = used.has(p.id) ? "already used" : metaLine(p);
    b.disabled = used.has(p.id);
    if (n === sel) b.classList.add("active");
    b.onclick = () => guess(h.i);
    li.append(b);
    ul.append(li);
  });
}
$("searchInput").addEventListener("input", () => { sel = 0; renderResults(); });
$("searchInput").addEventListener("keydown", (e) => {
  const btns = [...$("searchResults").querySelectorAll("button:not(:disabled)")];
  if (e.key === "ArrowDown") { sel = Math.min(sel + 1, btns.length - 1); renderResults(); e.preventDefault(); }
  if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); renderResults(); e.preventDefault(); }
  if (e.key === "Enter") { const b = $("searchResults").querySelector("button.active:not(:disabled)") || btns[0]; if (b) b.click(); e.preventDefault(); }
});

function guess(i) {
  const { ri, ci } = active;
  const p = players[i];
  const r = catById.get(puzzle.rows[ri]), c = catById.get(puzzle.cols[ci]);
  $("searchDlg").close();
  state.guesses--;
  const k = ri * 3 + ci;
  if (r.memberSet.has(i) && c.memberSet.has(i)) {
    state.cells[k] = p.id;
    toast(`✓ ${p.name}`);
  } else {
    state.wrong++;
    toast(`✗ ${p.name} doesn't fit`);
    setTimeout(() => {
      const el = document.querySelector(`.cell[data-k="${k}"]`);
      if (el) { el.classList.add("shake"); setTimeout(() => el.classList.remove("shake"), 400); }
    }, 0);
  }
  if (state.guesses <= 0 || state.cells.every(Boolean)) finish();
  save();
  render();
}

function finish() {
  state.done = true;
  save();
  if (mode === "daily") {
    const hist = store.get("rg-history", {});
    hist[puzzle.date] = state.cells.filter(Boolean).length;
    store.set("rg-history", hist);
  }
  setTimeout(showResults, 450);
}

// ---------- results & answers ----------
function emoji() {
  return [0, 1, 2].map((r) => [0, 1, 2].map((c) => (state.cells[r * 3 + c] ? "🟥" : "⬜")).join("")).join("\n");
}
function streak() {
  const hist = store.get("rg-history", {});
  let s = 0;
  for (let i = dailyDates.length - 1; i >= 0 && hist[dailyDates[i]] !== undefined; i--) s++;
  return s;
}
function showResults() {
  const score = state.cells.filter(Boolean).length;
  const extra = mode === "daily" ? `${streak()}-day streak` : "Practice";
  $("scoreBig").innerHTML = `${score}/9<small>${state.guesses} ${state.guesses === 1 ? "guess" : "guesses"} left · ${extra}</small>`;
  $("emojiGrid").textContent = emoji();
  $("resultsDlg").showModal();
}
$("btnShare").onclick = async () => {
  const score = state.cells.filter(Boolean).length;
  const head = mode === "daily" ? `Redbird Farmhands Grid ${title}` : "Redbird Farmhands Grid (practice)";
  const text = `${head}\n${score}/9\n${emoji()}\n@RedbirdFarmhand ${location.origin}${location.pathname}`;
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); toast("Copied to clipboard"); }
  } catch { /* cancelled */ }
};
$("btnAnswers").onclick = () => { $("resultsDlg").close(); toast("Tap a square to see its answers"); };
$("btnResults").onclick = showResults;

function showAnswers(ri, ci) {
  const r = puzzle.rows[ri], c = puzzle.cols[ci];
  $("answersPrompt").innerHTML = promptHTML(ri, ci) + ` <span class="meta">(${gen.answers(r, c).length})</span>`;
  const mine = state.cells[ri * 3 + ci];
  const ul = $("answersList");
  ul.innerHTML = "";
  gen.answers(r, c).map((i) => players[i]).sort((a, b) => a.name.localeCompare(b.name)).forEach((p) => {
    const li = document.createElement("li");
    if (p.id === mine) li.className = "mine";
    li.innerHTML = `<span></span><span class="meta"></span>`;
    li.firstChild.textContent = p.name;
    li.lastChild.textContent = metaLine(p);
    ul.append(li);
  });
  $("answersDlg").showModal();
}

$("btnGiveUp").onclick = () => {
  if (confirmGiveUp()) { state.guesses = 0; finish(); render(); }
};
function confirmGiveUp() {
  // Two taps instead of a blocking confirm() dialog.
  const b = $("btnGiveUp");
  if (b.dataset.armed) return true;
  b.dataset.armed = "1";
  b.textContent = "Tap again to give up";
  setTimeout(() => { delete b.dataset.armed; b.textContent = "Give up"; }, 2500);
  return false;
}

// ---------- nav ----------
function go(q) { location.search = q; }
$("btnPractice").onclick = () => go(`?practice=${Math.random().toString(36).slice(2, 8)}`);
$("btnDaily").onclick = () => go("");
$("prevDay").onclick = () => { const i = dailyDates.indexOf(puzzle.date); if (i > 0) go(`?date=${dailyDates[i - 1]}`); };
$("nextDay").onclick = () => {
  const i = dailyDates.indexOf(puzzle.date);
  if (i >= 0 && i < dailyDates.length - 1) go(dailyDates[i + 1] === todayISO() ? "" : `?date=${dailyDates[i + 1]}`);
};
$("btnHelp").onclick = () => $("helpDlg").showModal();
for (const d of document.querySelectorAll("dialog")) {
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // click backdrop to close
}

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
}

render();
if (!store.get("rg-seen-help", false)) { store.set("rg-seen-help", true); $("helpDlg").showModal(); }
