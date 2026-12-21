# Fearless Prep — Cloud9 x JetBrains: Sky's The Limit Hackathon 2026

**Category 2 (LoL): Macro Scouting & Draft Management System.**
Status: working prototype, polished to near-submission quality on 19/12/2026. **Not submitted anywhere.**

Fearless Prep puts an opponent's draft habits, the way those habits change across a Fearless Draft series, and a live fearless draft board on one coach screen. Every number is shown with its evidence (games, counts, win rates) and every small sample is flagged.

## Why it matters
Under **Fearless Draft**, every champion picked in an earlier game of a series is locked for both teams in later games, so the champion pool shrinks from Game 1 to Game 3, 4 and 5. In our verified dataset, **70 of 141 series (49.6%) reached Game 3**, and the number of distinct champions picked rises from 98 in Game 1 to 117 in Game 3+. Coaches need to answer two questions named by the hackathon:

- "What pick/ban tendencies repeat most often for this opponent?"
- "How does the opponent's draft strategy shift in a Fearless Draft Game 3, 4, or 5 scenario?"

## Features (five tabs)
| Tab | What a coach gets |
|---|---|
| **Overview** | Problem statement, dataset key figures (358 games, 141 series, 24 teams, 7 events, 129 champions, 49.6% of series reached Game 3, 55.9% blue-side win rate), charts of champion variety by series stage and series length, and the coach workflow. |
| **Opponent scout** | Filters by team, opponent and patch. Plain-language insights, tendencies split by Game 1 / Game 2 / Game 3+, blue vs red side split, data-backed ban ideas (Game 3+ ideas drop champions locked by fearless on the live board), and a Game 3+ counter-strategy for our team. |
| **Roles & what-if** | Champion pool per role (Top, Jungle, Mid, Bot, Support) with the players who played each role; fearless pool pressure by game number (how often a team's Game 1 favourites were already locked before its Game 3+ games); **"What if a key champion is denied?"** — what the team picked instead when a champion was banned or picked by the opponent or locked by fearless, with win rates; every past series with game-by-game picks and fearless locks. |
| **Live draft board** | Tournament draft order, hard fearless locks with plain-language refusal reasons, undo, series score. **Next-slot recommendation**: ban ideas against the other team or pick ideas for the acting team, ranked by pick rate × shrunk win rate, with champions already used or locked removed; click an idea to fill it in. Transparent in-draft win estimate with a blue/red bar and the evidence behind every factor. |
| **Pre-match brief** | One-page brief for the staff channel: opponent scouting, role pools of both teams, pool pressure, what-if lines, head-to-head record, plus the live series and win estimate when a draft is running. Download Markdown / JSON, download the scouting report, copy, or print / save as PDF. |

Responsive layout for coach laptops and phones, keyboard focus styles, print stylesheet. No Riot artwork is used: champion and player names only.

## Screenshots
| Overview | Opponent scout |
|---|---|
| ![Overview](docs/stage3-overview.png) | ![Opponent scout](docs/stage3-scout.png) |

| Roles & what-if | Live draft board (Game 2) |
|---|---|
| ![Roles and what-if](docs/stage3-roles-whatif.png) | ![Live draft board](docs/stage3-live-board-game2.png) |

| Pre-match brief | Mobile layout |
|---|---|
| ![Pre-match brief](docs/stage3-brief.png) | ![Mobile](docs/stage3-mobile-scout.png) |

## Verified dataset
- Source: Leaguepedia (lol.fandom.com) public Cargo API, tables \`ScoreboardGames\` and \`MatchScheduleGame\` (exact blue/red side), cached in \`data/raw/\`.
- **358 games, 141 series**, LCS 2026 (Lock-In, Spring, Spring Playoffs, Summer, Summer Playoffs) and the 2026 World Championship (Play-In and Main Event), 24/01/2026 → 14/11/2026, patches 26.02–26.20.
- Cloud9: **87 games in 29 series**. Games per series number: Game 1: 141 · Game 2: 120 · Game 3: 70 · Game 4: 21 · Game 5: 6.
- Quality checks (\`data/processed/quality_report.json\`): 217 later games in series, **0** reused a champion picked earlier in the same series → hard fearless holds. 358/358 games have exact sides. 358/358 games have 5 picks and 5 bans per team. Player lists are in role order (Cloud9's jungler Blaber is in slot 2 in 87/87 games). **0 issues.**
- No data is generated or imputed. Unknown teams or empty filters return empty results with a clear message.

## Architecture
\`\`\`
Leaguepedia Cargo API ─> pipeline/fetch_leaguepedia.py ─> data/raw/*.json (cached, offline reuse)
                                   │
                                   v
                     pipeline/build_dataset.py ─> data/processed/games.json + quality_report.json
                                   │                   (fearless consistency, sides, role order, missing drafts)
                                   v
   app/games.json ─> app/src/scout.js ─┬─> app/src/prep.js  ─┬─> app/src/app.js (tabs, charts, brief rendering)
                                      └─> app/src/coach.js ─┘
                     app/src/draft.js (fearless draft engine) ── live board, locks, next-slot recommendation
                     pipeline/scout_report.py (same analytics from the command line; --md / --json / --brief)
\`\`\`
All analytics modules are pure functions with no DOM access, so the same code runs in the browser, in Node tests and in the Python report wrapper.

Normalized game record: \`gameId, seriesId, event, date, patch, gameNumber, team1, team2, winner, team1Picks[5], team2Picks[5], team1Bans[5], team2Bans[5], team1Players[5], team2Players[5], blueTeam, redTeam\`. A GRID adapter only needs to emit this shape.

### Definitions
- Bucket: Game 1, Game 2, Game 3+ (games 3, 4, 5).
- Pick rate = games where the team picked the champion / games in the bucket. Win rate = wins / games where picked.
- Ban idea priority = pick rate × win rate with the champion, excluding champions locked by fearless.
- Role = position in the Leaguepedia pick/player list (Top, Jungle, Mid, Bot, Support).
- Denied (what-if) = banned by the opponent, picked by the opponent, or locked by fearless. Bans by the team itself are reported separately.
- Next-slot recommendation score = pick rate × win rate shrunk toward 50% with 4 prior games; uses the series-stage history, or all games when the stage has fewer than 10 games (labelled).
- Win estimate: log-odds model from blue-side base rate, team strength, series-stage record, head-to-head and drafted champions, all shrunk toward 50%. A coaching aid, not a guarantee.
- Fearless locks on the scout and brief views count only finished games of the live series.

## Run
\`\`\`bash
cd app
npm test                        # 41 tests
python3 -m http.server 8080     # open http://localhost:8080  (tabs: #overview #scout #roles #board #brief)
\`\`\`
Opening \`index.html\` directly from disk will not load \`games.json\` (browser file rules); use the local server or the WebStorm built-in server.

Command-line reports:
\`\`\`bash
python3 pipeline/scout_report.py "Team Liquid" --opponent Cloud9          # text report
python3 pipeline/scout_report.py Cloud9 --opponent "Team Liquid" --brief  # one-page pre-match brief (Markdown)
python3 pipeline/scout_report.py Cloud9 --json                           # JSON
\`\`\`
Refresh data (optional, needs internet): \`cd app && npm run data\`.

## Tests
\`cd app && npm test\` → **41/41 pass** (Node built-in test runner): 8 draft engine + 9 scouting + 9 side split / win estimate / counter-strategy / export + 15 new stage-3 tests (dataset validation, overview totals, role pools, pool pressure, what-if accounting, head-to-head, live recommendation legality and fearless handling, brief sections).

## Data sources and licensing
- Leaguepedia (lol.fandom.com) Cargo API: public, community-maintained match records. Attribute Leaguepedia.
- GRID official data is optional for every category. A GRID adapter would only need to output the same \`games.json\` shape.
- Champion names from Riot Data Dragon (names only). Fan-made; not endorsed by Riot Games or Cloud9.
- MIT License (\`LICENSE\`).

## JetBrains tooling (to be completed truthfully)
The hackathon requires at least one JetBrains tool. The free JetBrains trial codes are still pending by email. Once they arrive, the remaining UI polish, test runs and refactoring will be done in **WebStorm** (and optionally Junie / JetBrains AI Assistant), the project will be committed with its \`.idea\` folder, and the submission text will describe exactly which tool did what. Nothing here claims a JetBrains tool was used before that happens.

## Files
- \`pipeline/\` data download, normalization, command-line reports
- \`data/raw/\` cached API responses; \`data/processed/games.json\`, \`quality_report.json\`
- \`app/\` static web app (\`index.html\`, \`styles.css\`, \`src/\`, \`test/\`, \`games.json\`)
- \`docs/\` architecture, rules summary, build checklist, screenshots, sample reports and brief
- \`DEVPOST_SUBMISSION_DRAFT.md\` ready-to-paste submission text and silent demo storyboard
