# Redbird Farmhands Grid

By [@RedbirdFarmhand](https://x.com/RedbirdFarmhand).

A daily 3×3 grid game about St. Louis Cardinals prospects, like Immaculate Grid. For each square, name a prospect who fits both the row and the column.

- **150+ categories**, and any of them can go on either axis: teams, levels, positions, handedness, birthplace, draft round/year/school, single-season and career stats, MLB debut, age milestones, names, and prospect rank.
- **A new grid every day**, built ahead of time. Every square has at least 2 correct answers, and the whole grid can be filled with 9 different players.
- **Unlimited practice grids**, older daily puzzles, a share button, a streak counter, and "show all answers" after each game.
- **No dependencies and no build step.** It's plain HTML/CSS/JS served as static files.

## Quick start

```bash
npm run dev          # http://localhost:3000 (uses the bundled sample data)
```

The repo ships with **fictional sample players** so you can play right away. To load the real farm system:

```bash
npm run fetch        # pull Cardinals affiliate players from the MLB Stats API
npm run check        # list every category and its player count (fails if < 150)
npm run puzzles      # build the next 365 daily grids
```

Commit the updated `public/data/` folder and push.

## Deploy: GitHub → Vercel

1. Create a new GitHub repo and push this folder:
   ```bash
   git init && git add . && git commit -m "Redbird Grid"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/redbird-grid.git
   git push -u origin main
   ```
2. On vercel.com, go to **Add New → Project**, import the repo, and click **Deploy**. `vercel.json` already tells Vercel to serve the `public/` folder, so leave the other settings alone.
3. Every push to `main` now redeploys automatically.
4. Optional: add your own domain under **Project → Settings → Domains**.

### Automatic weekly data refresh

`.github/workflows/refresh-data.yml` runs every Monday. It fetches fresh rosters and stats, checks the categories, rebuilds upcoming puzzles, and commits the changes, which makes Vercel redeploy. Past puzzles never change. You can also run it by hand from the repo's **Actions** tab. If it can't push, go to **Settings → Actions → General → Workflow permissions** and choose **Read and write**.

## How it works

| File | What it does |
|---|---|
| `public/js/categories.js` | Every category. Each one is a yes/no test on a player. Lists like teams, countries, states, colleges, and years come from the data. |
| `public/js/generator.js` | Builds grids: every square needs 2+ answers, no redundant pairs (like "10+ HR" with "20+ HR"), and the grid must be fillable with 9 different players. |
| `public/js/app.js` | The game: search, guessing, saving progress, results, sharing. |
| `scripts/fetch-players.mjs` | Pulls players from `statsapi.mlb.com`: rosters, bios, year-by-year MiLB/MLB stats, and the draft. |
| `scripts/build-puzzles.mjs` | Writes `public/data/puzzles.json`, one grid per date. |
| `scripts/config.mjs` | All the settings: which seasons count, minimum players per category, how often each kind of category shows up, and more. |
| `data/overrides.json` | Your manual edits: prospect ranks (Top 10/Top 30 categories), add/remove players, fix fields. |

### Adding a category

Add one line in `buildCategories()` in `public/js/categories.js`:

```js
add("hitSeason", "hr30", "30+ HR season", (p) => anySeason(p, "hit", (t) => t.hr >= 30));
```

Then run `npm run check` to see how many players fit it.

### Prospect rankings

Top-10 and Top-30 categories only appear after you fill in `data/overrides.json`:

```json
{ "top30": { "Player Name": 1, "Another Player": 2 } }
```

Use your own list or one you're allowed to reuse. Don't copy a published ranking word for word.

## Notes

- The MLB Stats API is free and needs no key, but it's unofficial. MLB's terms allow personal, non-commercial use, so keep this a fan project.
- Don't use MLB or Cardinals logos. Pick your own name if you rename it, and stay away from "Immaculate Grid," which belongs to Sports Reference.
- Progress is saved in each player's browser (localStorage). Global stats like "% of players who picked this" would need a small backend, such as a Vercel serverless function plus a database.
