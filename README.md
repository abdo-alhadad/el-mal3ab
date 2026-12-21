**Live:** https://el-mal3ab.maracana-coffee.workers.dev/

# الملعب · El Mal3ab — league table demo

A small football league board. You record a result, and the standings table is computed in SQL on
the server: played, won, drawn, lost, goals for and against, goal difference and points. Reload the
page and every result is still there.

**This is a demo.** The eight clubs are invented, there is no login, and nothing personal is
collected or stored — no players, no phone numbers, no emails.

- Live demo: https://el-mal3ab.maracana-coffee.workers.dev/
- Repo: https://github.com/abdo-alhadad/el-mal3ab
- Demo video: [demo.mp4](demo.mp4)

![El Mal3ab standings](screenshot.png)

## What it does

- Standings table ordered by points, then goal difference, then goals scored.
- Record a result: pick two different clubs and their goals; the API validates it and rejects a
  team playing itself or a score outside 0-99 with `400`.
- Latest results list, with a delete button that removes a result and recomputes the table.
- Arabic right-to-left interface, with a fixed "ديمو · بيانات وهمية" tag in the corner.

## API

| Method | Path | What it does |
| --- | --- | --- |
| `GET` | `/api/teams` | All clubs |
| `GET` | `/api/standings` | The computed table |
| `GET` | `/api/matches` | Last 8 results and the total count |
| `POST` | `/api/matches` | Record a result: `{ home_id, away_id, home_goals, away_goals }` |
| `DELETE` | `/api/matches/:id` | Remove a result |

## How it is built

- **One Cloudflare Worker module** (`worker.js`) serves the JSON API and the HTML page. No build
  step, no bundler.
- The page is plain **HTML + CSS + JavaScript** — no framework, no dependencies.
- **Cloudflare D1** (SQLite) stores clubs and results. The standings are a single `WITH` query
  (`UNION ALL` of home and away rows, then grouped per club), not computed in the browser.

```
teams                       matches
  id    integer pk            id          integer pk
  name  text unique           home_id     integer -> teams.id
                              away_id     integer -> teams.id
                              home_goals  integer
                              away_goals  integer
                              played_on   text default date('now')
```

## Run it locally

```bash
npm install
npx wrangler d1 execute el-mal3ab --local --file=schema.sql
npx wrangler dev
```

`schema.sql` also seeds eight fictional clubs.

## Deploy it

```bash
npx wrangler d1 create el-mal3ab       # put the returned id in wrangler.toml
npx wrangler d1 execute el-mal3ab --remote --file=schema.sql
npx wrangler deploy
```

The Worker is connected to this repository, so a push to `main` deploys through Cloudflare's build
pipeline.

## Notes

- Personal side project, built to try D1 and Workers as a full back end without a server to manage.
  No client or company work is involved.
