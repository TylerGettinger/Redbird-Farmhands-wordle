// Category engine — shared by the browser game and the Node build scripts.
//
// Every category is a yes/no test on a player. Any category can go on either
// axis. Categories are generated from the data itself (teams, countries,
// colleges, draft years...), then filtered so each one has enough players.
//
// Player shape (see scripts/fetch-players.mjs):
// {
//   id, name, first, last, pos, bats, throws,
//   birthDate: "2003-05-12", birthCountry, birthState,
//   heightIn, weight, mlbDebut: "2025-06-01" | null,
//   draft: { year, round, roundNum, pick, school, schoolType: "HS"|"4YR"|"JC", byOrg: true|false } | null,
//   acquired: "draft" | "intl" | "undrafted" | "other-org",
//   seasons: [{ season, level: "ROK"|"A"|"A+"|"AA"|"AAA"|"MLB", team, org: "STL"|"OTHER",
//               hit: {g,pa,ab,h,d,t,hr,sb,bb,so,avg,obp,ops} | undefined,
//               pit: {g,gs,ip,w,sv,so,era,cg} | undefined }],
//   top30: number | null
// }

export const LEVELS = ["ROK", "A", "A+", "AA", "AAA", "MLB"];
export const LEVEL_NAMES = {
  ROK: "Rookie/Complex", A: "Single-A", "A+": "High-A", AA: "Double-A", AAA: "Triple-A", MLB: "MLB",
};

// Families where a player can match at most one category. Such a family may
// not appear on both axes (every crossing cell would be empty).
export const EXCLUSIVE_FAMILIES = new Set([
  "pos", "bats", "throws", "country", "origin", "state", "birthMonth", "birthYear",
  "firstLetter", "lastLetter", "acquired", "draftRound", "draftYear", "college",
  "schoolType", "peak", "proDebut",
]);

export const FAMILY_LABELS = {
  team: "Teams", level: "Levels", peak: "Highest level", pos: "Position", posGroup: "Position group",
  bats: "Bats", throws: "Throws", hand: "Handedness", origin: "Born in / outside U.S.",
  country: "Birth country", state: "Birth state", birthMonth: "Birth month", birthYear: "Birth year",
  body: "Height & weight", acquired: "How acquired", draftRound: "Draft round", draftPick: "Draft pick",
  draftYear: "Draft year", schoolType: "Drafted from", college: "College", hitSeason: "Hitting — single season",
  hitCareer: "Hitting — career (MiLB)", pitSeason: "Pitching — single season", pitCareer: "Pitching — career (MiLB)",
  mlb: "MLB", age: "Age", fastTrack: "Fast track", career: "Career path", proDebut: "Pro debut year",
  firstLetter: "First name", lastLetter: "Last name", name: "Name", rank: "Prospect rank",
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];
const POS_NAMES = {
  C: "Catcher", "1B": "First baseman", "2B": "Second baseman", "3B": "Third baseman", SS: "Shortstop",
  LF: "Left fielder", CF: "Center fielder", RF: "Right fielder", OF: "Outfielder", DH: "Designated hitter",
  P: "Pitcher", TWP: "Two-way player",
};
const US = "USA";

// ---------- helpers ----------
function ageOn(birthDate, isoDate) {
  if (!birthDate) return null;
  const b = new Date(birthDate + "T00:00:00Z"), d = new Date(isoDate + "T00:00:00Z");
  let a = d.getUTCFullYear() - b.getUTCFullYear();
  if (d.getUTCMonth() < b.getUTCMonth() ||
     (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) a--;
  return a;
}
// Baseball "season age" = age on June 30 of that season.
const seasonAge = (p, season) => ageOn(p.birthDate, `${season}-06-30`);
const minors = (p) => (p.seasons || []).filter((s) => s.level !== "MLB");
const hitSeasons = (p) => minors(p).filter((s) => s.hit);
const pitSeasons = (p) => minors(p).filter((s) => s.pit);
const sum = (arr, f) => arr.reduce((t, x) => t + (f(x) || 0), 0);

// Combine a player's stints in one season (promotions) into season totals.
function seasonTotals(p, group) {
  const by = new Map();
  for (const s of minors(p)) {
    const st = s[group];
    if (!st) continue;
    const t = by.get(s.season) || {};
    for (const [k, v] of Object.entries(st)) {
      if (["avg", "obp", "ops", "era"].includes(k)) continue;
      t[k] = (t[k] || 0) + (v || 0);
    }
    t._parts = (t._parts || []).concat([st]);
    by.set(s.season, t);
  }
  for (const t of by.values()) {
    if (group === "hit") {
      const ab = t.ab || 0, pa = t.pa || 0;
      t.avg = ab ? (t.h || 0) / ab : 0;
      // OBP/OPS: PA-weighted average of the stints' values.
      t.obp = pa ? t._parts.reduce((x, s) => x + (s.obp || 0) * (s.pa || 0), 0) / pa : 0;
      t.ops = pa ? t._parts.reduce((x, s) => x + (s.ops || 0) * (s.pa || 0), 0) / pa : 0;
    } else {
      const ip = t.ip || 0;
      t.era = ip ? t._parts.reduce((x, s) => x + (s.era || 0) * (s.ip || 0), 0) / ip : 99;
    }
  }
  return [...by.values()];
}
const anySeason = (p, group, f) => seasonTotals(p, group).some(f);
const levelsPlayed = (p) => new Set((p.seasons || []).map((s) => s.level));
const peakLevel = (p) => {
  const lv = levelsPlayed(p);
  for (let i = LEVELS.length - 1; i >= 0; i--) if (lv.has(LEVELS[i])) return LEVELS[i];
  return null;
};
const orgTeams = (p) => new Set((p.seasons || []).filter((s) => s.org === "STL").map((s) => s.team));
const firstReached = (p, level) => {
  const ss = (p.seasons || []).filter((s) => s.level === level).map((s) => s.season);
  return ss.length ? Math.min(...ss) : null;
};
const letters = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z]/g, "");
const initial = (s) => letters(s).charAt(0).toUpperCase();
const isPitcher = (p) => p.pos === "P" || p.pos === "TWP";
const isHitter = (p) => !isPitcher(p) || p.pos === "TWP";
const fmtHeight = (inch) => `${Math.floor(inch / 12)}'${inch % 12}"`;

function distinct(players, f) {
  const set = new Set();
  for (const p of players) { const v = f(p); if (v !== null && v !== undefined && v !== "") set.add(v); }
  return [...set].sort();
}

// ---------- category list ----------
export function buildCategories(players, { refDate } = {}) {
  const cats = [];
  const add = (family, key, label, test) => cats.push({ id: `${family}:${key}`, family, label, test });
  const ref = refDate || new Date().toISOString().slice(0, 10);

  // Teams (Cardinals organization only), built from the data.
  for (const team of distinct(players.flatMap((p) => [...orgTeams(p)]), (t) => t)) {
    add("team", team, `Played for ${team}`, (p) => orgTeams(p).has(team));
  }
  add("career", "3affiliates", "Played for 3+ Cardinals affiliates", (p) => orgTeams(p).size >= 3);
  add("career", "otherOrg", "Played in another organization", (p) => (p.seasons || []).some((s) => s.org === "OTHER"));
  add("career", "midSeason", "Played 2+ levels in one season", (p) => {
    const m = new Map();
    for (const s of p.seasons || []) m.set(s.season, (m.get(s.season) || new Set()).add(s.level));
    return [...m.values()].some((x) => x.size >= 2);
  });
  add("career", "4levels", "Played at 4+ levels", (p) => levelsPlayed(p).size >= 4);
  add("career", "5seasons", "Played 5+ pro seasons", (p) => new Set((p.seasons || []).map((s) => s.season)).size >= 5);
  add("career", "1season", "Only 1 pro season so far", (p) => new Set((p.seasons || []).map((s) => s.season)).size === 1);

  // Levels
  for (const lv of LEVELS) {
    add("level", lv, `Played in ${LEVEL_NAMES[lv]}`, (p) => levelsPlayed(p).has(lv));
    add("peak", lv, `Highest level: ${LEVEL_NAMES[lv]}`, (p) => peakLevel(p) === lv);
  }

  // Pro debut year
  for (const y of distinct(players, (p) => (p.seasons || []).length ? Math.min(...p.seasons.map((s) => s.season)) : null)) {
    add("proDebut", y, `Pro debut in ${y}`, (p) => (p.seasons || []).length && Math.min(...p.seasons.map((s) => s.season)) === y);
  }

  // Positions
  for (const pos of distinct(players, (p) => p.pos)) {
    add("pos", pos, POS_NAMES[pos] || pos, (p) => p.pos === pos);
  }
  const G = (key, label, set) => add("posGroup", key, label, (p) => set.includes(p.pos));
  G("IF", "Infielder", ["1B", "2B", "3B", "SS"]);
  G("MI", "Middle infielder (2B/SS)", ["2B", "SS"]);
  G("CI", "Corner infielder (1B/3B)", ["1B", "3B"]);
  G("OF", "Outfielder", ["LF", "CF", "RF", "OF"]);
  G("POS", "Position player", ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "OF", "DH", "TWP"]);
  G("P", "Pitcher", ["P", "TWP"]);
  add("posGroup", "SP", "Starting pitcher", (p) => {
    const t = sum(pitSeasons(p), (s) => s.pit.g), gs = sum(pitSeasons(p), (s) => s.pit.gs);
    return isPitcher(p) && t > 0 && gs / t >= 0.5;
  });
  add("posGroup", "RP", "Relief pitcher", (p) => {
    const t = sum(pitSeasons(p), (s) => s.pit.g), gs = sum(pitSeasons(p), (s) => s.pit.gs);
    return isPitcher(p) && t > 0 && gs / t < 0.5;
  });

  // Handedness
  add("bats", "L", "Bats left", (p) => p.bats === "L");
  add("bats", "R", "Bats right", (p) => p.bats === "R");
  add("bats", "S", "Switch hitter", (p) => p.bats === "S");
  add("throws", "L", "Throws left", (p) => p.throws === "L");
  add("throws", "R", "Throws right", (p) => p.throws === "R");
  add("hand", "LHP", "Left-handed pitcher", (p) => isPitcher(p) && p.throws === "L");
  add("hand", "RHP", "Right-handed pitcher", (p) => isPitcher(p) && p.throws === "R");
  add("hand", "LHH", "Left-handed position player", (p) => !isPitcher(p) && p.bats === "L");
  add("hand", "BRTL", "Bats right, throws left", (p) => p.bats === "R" && p.throws === "L");
  add("hand", "BLTR", "Bats left, throws right", (p) => p.bats === "L" && p.throws === "R");

  // Birthplace & birthday
  add("origin", "US", "Born in the U.S.", (p) => p.birthCountry === US);
  add("origin", "nonUS", "Born outside the U.S.", (p) => p.birthCountry && p.birthCountry !== US);
  for (const c of distinct(players, (p) => p.birthCountry).filter((c) => c !== US)) {
    add("country", c, `Born in ${c}`, (p) => p.birthCountry === c);
  }
  for (const st of distinct(players, (p) => (p.birthCountry === US ? p.birthState : null))) {
    add("state", st, `Born in ${st}`, (p) => p.birthCountry === US && p.birthState === st);
  }
  MONTHS.forEach((m, i) => add("birthMonth", i + 1, `Born in ${m}`, (p) => p.birthDate && +p.birthDate.slice(5, 7) === i + 1));
  for (const y of distinct(players, (p) => (p.birthDate ? +p.birthDate.slice(0, 4) : null))) {
    add("birthYear", y, `Born in ${y}`, (p) => p.birthDate && +p.birthDate.slice(0, 4) === y);
  }

  // Body
  add("body", "h75", `6'3" or taller`, (p) => p.heightIn >= 75);
  add("body", "h77", `6'5" or taller`, (p) => p.heightIn >= 77);
  add("body", "h71", `5'11" or shorter`, (p) => p.heightIn && p.heightIn <= 71);
  add("body", "h72", `Exactly ${fmtHeight(72)}`, (p) => p.heightIn === 72);
  add("body", "w220", "220+ lbs", (p) => p.weight >= 220);
  add("body", "w200", "200+ lbs", (p) => p.weight >= 200);
  add("body", "w180", "Under 180 lbs", (p) => p.weight && p.weight < 180);

  // Acquisition & draft
  add("acquired", "draft", "Drafted & signed by the Cardinals", (p) => p.acquired === "draft");
  add("acquired", "intl", "International free agent signee", (p) => p.acquired === "intl");
  add("acquired", "undrafted", "Undrafted free agent", (p) => p.acquired === "undrafted");
  add("acquired", "other", "Acquired from another organization", (p) => p.acquired === "other-org");
  const R = (key, label, f) => add("draftRound", key, label, (p) => p.draft && f(p.draft.roundNum));
  R("1", "1st-round pick", (r) => r === 1);
  R("2", "2nd-round pick", (r) => r === 2);
  R("3", "3rd-round pick", (r) => r === 3);
  R("4-5", "4th–5th round pick", (r) => r >= 4 && r <= 5);
  R("6-10", "6th–10th round pick", (r) => r >= 6 && r <= 10);
  R("11+", "11th round or later", (r) => r >= 11);
  add("draftPick", "top50", "Top-50 overall draft pick", (p) => p.draft && p.draft.pick && p.draft.pick <= 50);
  add("draftPick", "top100", "Top-100 overall draft pick", (p) => p.draft && p.draft.pick && p.draft.pick <= 100);
  add("draftPick", "anyDraft", "Was ever drafted (any team)", (p) => !!p.draft);
  add("draftPick", "otherTeam", "Drafted by a team other than STL", (p) => p.draft && p.draft.byOrg === false);
  for (const y of distinct(players, (p) => (p.draft ? p.draft.year : null))) {
    add("draftYear", y, `Drafted in ${y}`, (p) => p.draft && p.draft.year === y);
  }
  add("schoolType", "HS", "Drafted out of high school", (p) => p.draft && p.draft.schoolType === "HS");
  add("schoolType", "4YR", "Drafted out of a 4-year college", (p) => p.draft && p.draft.schoolType === "4YR");
  add("schoolType", "JC", "Drafted out of junior college", (p) => p.draft && p.draft.schoolType === "JC");
  for (const sch of distinct(players, (p) => (p.draft && p.draft.schoolType !== "HS" ? p.draft.school : null))) {
    add("college", sch, `Went to ${sch}`, (p) => p.draft && p.draft.school === sch);
  }

  // Hitting — single season (all MiLB stints that year combined)
  const H = (key, label, f) => add("hitSeason", key, label, (p) => anySeason(p, "hit", f));
  H("hr10", "10+ HR season", (t) => t.hr >= 10);
  H("hr20", "20+ HR season", (t) => t.hr >= 20);
  H("sb20", "20+ SB season", (t) => t.sb >= 20);
  H("sb40", "40+ SB season", (t) => t.sb >= 40);
  H("avg300", ".300+ AVG season (min. 200 PA)", (t) => t.pa >= 200 && t.avg >= 0.3);
  H("obp400", ".400+ OBP season (min. 200 PA)", (t) => t.pa >= 200 && t.obp >= 0.4);
  H("ops900", ".900+ OPS season (min. 200 PA)", (t) => t.pa >= 200 && t.ops >= 0.9);
  H("h100", "100+ hits season", (t) => t.h >= 100);
  H("d25", "25+ doubles season", (t) => t.d >= 25);
  H("t5", "5+ triples season", (t) => t.t >= 5);
  H("bb60", "60+ walks season", (t) => t.bb >= 60);
  H("hr10sb10", "10 HR / 10 SB season", (t) => t.hr >= 10 && t.sb >= 10);
  H("pa500", "500+ PA season", (t) => t.pa >= 500);
  // Hitting — career
  const HC = (key, label, f) => add("hitCareer", key, label, (p) => f({
    hr: sum(hitSeasons(p), (s) => s.hit.hr), sb: sum(hitSeasons(p), (s) => s.hit.sb),
    h: sum(hitSeasons(p), (s) => s.hit.h), bb: sum(hitSeasons(p), (s) => s.hit.bb),
  }));
  HC("hr30", "30+ career MiLB HR", (c) => c.hr >= 30);
  HC("hr50", "50+ career MiLB HR", (c) => c.hr >= 50);
  HC("sb75", "75+ career MiLB SB", (c) => c.sb >= 75);
  HC("h300", "300+ career MiLB hits", (c) => c.h >= 300);
  HC("bb150", "150+ career MiLB walks", (c) => c.bb >= 150);

  // Pitching — single season
  const P = (key, label, f) => add("pitSeason", key, label, (p) => anySeason(p, "pit", f));
  P("k100", "100+ strikeout season", (t) => t.so >= 100);
  P("k140", "140+ strikeout season", (t) => t.so >= 140);
  P("era3", "Sub-3.00 ERA season (min. 60 IP)", (t) => t.ip >= 60 && t.era < 3);
  P("era2", "Sub-2.00 ERA season (min. 30 IP)", (t) => t.ip >= 30 && t.era < 2);
  P("w10", "10+ win season", (t) => t.w >= 10);
  P("sv10", "10+ save season", (t) => t.sv >= 10);
  P("ip100", "100+ IP season", (t) => t.ip >= 100);
  P("gs20", "20+ starts in a season", (t) => t.gs >= 20);
  P("g40", "40+ appearances in a season", (t) => t.g >= 40);
  P("k9", "12+ K/9 season (min. 40 IP)", (t) => t.ip >= 40 && (t.so * 9) / t.ip >= 12);
  // Pitching — career
  const PC = (key, label, f) => add("pitCareer", key, label, (p) => f({
    so: sum(pitSeasons(p), (s) => s.pit.so), sv: sum(pitSeasons(p), (s) => s.pit.sv),
    ip: sum(pitSeasons(p), (s) => s.pit.ip), cg: sum(pitSeasons(p), (s) => s.pit.cg),
    w: sum(pitSeasons(p), (s) => s.pit.w),
  }));
  PC("k250", "250+ career MiLB strikeouts", (c) => c.so >= 250);
  PC("k400", "400+ career MiLB strikeouts", (c) => c.so >= 400);
  PC("sv15", "15+ career MiLB saves", (c) => c.sv >= 15);
  PC("ip300", "300+ career MiLB innings", (c) => c.ip >= 300);
  PC("cg", "Threw a complete game", (c) => c.cg >= 1);
  PC("w20", "20+ career MiLB wins", (c) => c.w >= 20);

  // MLB
  add("mlb", "debut", "Made MLB debut", (p) => !!p.mlbDebut);
  add("mlb", "stl", "Played for the St. Louis Cardinals", (p) => (p.seasons || []).some((s) => s.level === "MLB" && s.org === "STL"));
  add("mlb", "hr", "Hit an MLB home run", (p) => (p.seasons || []).some((s) => s.level === "MLB" && s.hit && s.hit.hr > 0));
  add("mlb", "w", "Earned an MLB win", (p) => (p.seasons || []).some((s) => s.level === "MLB" && s.pit && s.pit.w > 0));
  add("mlb", "none", "Has not reached MLB", (p) => !p.mlbDebut);

  // Age (as of reference date) & fast track
  add("age", "le20", "Age 20 or younger", (p) => ageOn(p.birthDate, ref) <= 20);
  add("age", "le22", "Age 22 or younger", (p) => ageOn(p.birthDate, ref) <= 22);
  add("age", "ge25", "Age 25 or older", (p) => ageOn(p.birthDate, ref) >= 25);
  add("age", "le23", "Age 23 or younger", (p) => ageOn(p.birthDate, ref) <= 23);
  const FT = (key, label, level, maxAge) => add("fastTrack", key, label, (p) => {
    const y = firstReached(p, level);
    return y !== null && seasonAge(p, y) <= maxAge;
  });
  FT("aa21", "Reached Double-A at age 21 or younger", "AA", 21);
  FT("aaa22", "Reached Triple-A at age 22 or younger", "AAA", 22);
  FT("a19", "Played Single-A at age 19 or younger", "A", 19);
  FT("rok17", "Played pro ball at age 17", "ROK", 17);
  FT("mlb23", "Reached MLB at age 23 or younger", "MLB", 23);

  // Names
  for (const L of distinct(players, (p) => initial(p.first))) {
    add("firstLetter", L, `First name starts with ${L}`, (p) => initial(p.first) === L);
  }
  for (const L of distinct(players, (p) => initial(p.last))) {
    add("lastLetter", L, `Last name starts with ${L}`, (p) => initial(p.last) === L);
  }
  add("name", "allit", "Same first & last initial", (p) => initial(p.first) && initial(p.first) === initial(p.last));
  add("name", "long", "Full name has 14+ letters", (p) => letters(p.name).length >= 14);
  add("name", "short", "Full name has 10 or fewer letters", (p) => letters(p.name).length <= 10);
  add("name", "multi", "Two-part or hyphenated last name", (p) => /[\s-]/.test((p.last || "").trim()));

  // Prospect rank (from data/overrides.json — you maintain this list)
  add("rank", "top10", "Top-10 Cardinals prospect", (p) => p.top30 && p.top30 <= 10);
  add("rank", "top30", "Top-30 Cardinals prospect", (p) => p.top30 && p.top30 <= 30);

  return cats;
}

// Evaluate every category against the player list and keep the usable ones.
// minPlayers: a category needs at least this many matches.
// maxShare: drop categories matched by more than this share of all players (too easy).
export function eligibleCategories(players, { minPlayers = 3, maxShare = 0.75, refDate } = {}) {
  const all = buildCategories(players, { refDate });
  const out = [];
  for (const c of all) {
    const members = [];
    players.forEach((p, i) => { try { if (c.test(p)) members.push(i); } catch { /* bad data -> no match */ } });
    if (members.length >= minPlayers && members.length <= players.length * maxShare) {
      out.push({ ...c, members, memberSet: new Set(members) });
    }
  }
  return { all, eligible: out };
}

