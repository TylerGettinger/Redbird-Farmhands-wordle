// One place for the knobs. build-puzzles copies the category/grid settings
// into public/data/puzzles.json so the browser uses the same values.
export const CONFIG = {
  // Data pull (scripts/fetch-players.mjs)
  orgId: 138,                       // St. Louis Cardinals
  poolSeasons: [2020, 2021, 2022, 2023, 2024, 2025, 2026], // anyone on a Cardinals affiliate roster in these seasons
  maxAge: 99,                       // drop players older than this on refDate (99 = keep everyone)
  excludeGraduated: false,          // true = drop players past MLB rookie limits (130 AB / 50 IP)
  firstDraftYear: 2010,

  // Categories
  categories: {
    minPlayers: 3,                  // a category needs at least this many players
    maxShare: 0.75,                 // ...and can't match more than 75% of all players
  },
  minCategories: 150,               // `npm run check` fails below this

  // Grids
  grid: {
    minAnswers: 2,                  // each cell needs 2+ correct players
    maxPerFamily: 2,                // at most 2 categories of one kind per grid
    familyMax: {                    // ...except these, max 1 per grid
      firstLetter: 1, lastLetter: 1, birthMonth: 1, birthYear: 1, state: 1, college: 1,
      proDebut: 1, draftYear: 1, name: 1, age: 1, body: 1,
    },
  },
  // How often each kind of category shows up (1 = normal). Trivia-style
  // categories are dialed down so grids feel like baseball first.
  familyWeights: {
    firstLetter: 0.25, lastLetter: 0.25, birthMonth: 0.4, birthYear: 0.5, name: 0.5,
    team: 1.6, level: 1.2, hitSeason: 1.3, pitSeason: 1.3, draftRound: 1.2,
  },
  daysAhead: 365,                   // how many daily puzzles to pre-build
  repeatCooldownDays: 10,           // try not to reuse a category within this many days
};
