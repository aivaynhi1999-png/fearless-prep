# Devpost submission draft — Fearless Prep

Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 · Category 2 (LoL): Macro Scouting & Draft Management System
Deadline: 13/01/2027 02:00 ICT. **Draft only — nothing has been submitted.**

| Field | Value |
|---|---|
| Project name | Fearless Prep |
| Elevator pitch (≤ 200 chars) | One coach screen for Fearless Draft: opponent pick/ban habits by series game, role pools, what-if lines, a live fearless draft board with recommendations, and a one-page pre-match brief. |
| Category | Category 2 (LoL) |
| Code repository | https://github.com/aivaynhi1999-png/fearless-prep |
| Live demo | https://aivaynhi1999-png.github.io/fearless-prep/ |
| Demo video | _[add public YouTube URL, ≤ 3 min, silent with on-screen captions]_ |
| Built with | JavaScript (ES modules), HTML, CSS, Node.js test runner, Python 3 data pipeline, Leaguepedia Cargo API, WebStorm 2026.3.2, Junie (JetBrains AIR, JetBrains AI Ultimate) |

---

## Inspiration
Fearless Draft changed how League of Legends series are prepared. Every champion picked in an earlier game is locked for both teams afterwards, so the champion pool shrinks from Game 1 to Game 3, 4 and 5, and teams have to reach deeper into their champion pools. In the 358 professional games we collected, **70 of 141 series (49.6%) went to Game 3 or later**, and the number of distinct champions picked rose from 98 in Game 1 to 117 in Game 3+.

Coaching staff usually track this in spreadsheets. The hackathon brief names the two questions that matter: *"What pick/ban tendencies repeat most often for this opponent?"* and *"How does the opponent's draft strategy shift in a Fearless Draft Game 3, 4, or 5 scenario?"* We wanted one screen that answers both, shows the evidence behind every number, and stays useful while the draft is actually happening.

## What it does
Fearless Prep is a static web app with five tabs:

1. **Overview** — the problem, key figures of the verified dataset, and charts of champion variety by series stage and series length.
2. **Opponent scout** — an opponent's most repeated picks and bans split by Game 1, Game 2 and Game 3+, blue vs red side tendencies, data-backed ban ideas, and a Game 3+ counter-strategy for our team. Ban ideas for Game 3+ automatically drop champions already locked by fearless on the live board.
3. **Roles & what-if** — each role's champion pool with the players who played it; how often a team's Game 1 favourites were already locked by fearless before its Game 3+ games; **"What if a key champion is denied?"**, which shows what the opponent picked instead when a champion was banned or picked by the other side or locked by fearless, and how often it won; and every past series with game-by-game picks.
4. **Live draft board** — tournament draft order with hard fearless locks and clear refusal reasons. For every ban or pick, it suggests data-backed ideas for the acting team, ranked by pick rate × shrunk win rate, with used and locked champions removed. A transparent win estimate updates after each action and lists the evidence for every factor.
5. **Pre-match brief** — one page for the staff channel combining all of the above, exportable as Markdown or JSON, copyable, or printable / savable as PDF.

Example of a real insight from the data (Cloud9 vs Team Liquid): Team Liquid leaned on Viktor, Naafiri and Rakan in Game 3+ (23 games), which are not among its top Game 1 picks; and before Team Liquid's 23 Game 3+ games, 62 of 115 of its Game 1 favourite slots (53.9%) were already locked by fearless.

## How we built it
- **Data pipeline (Python):** downloads pro drafts from the public Leaguepedia Cargo API (no key), joins exact blue/red sides from \`MatchScheduleGame\`, adds player lists in role order, and runs quality checks: pick counts, winners, exact sides, role order, and fearless consistency.
- **Analytics (JavaScript, ES modules):** pure functions with no DOM access, reused by the browser UI, the Node test suite and a command-line report.
- **Fearless draft engine:** tournament draft order, hard/soft/off fearless modes, undo, series winner, Markdown series summary.
- **Transparent models:** win rates are shrunk toward 50% with 4 prior games; samples under 10 games are flagged; the win estimate shows each factor's contribution.
- **UI:** plain HTML/CSS, responsive, no framework, no build step, no Riot artwork.
- **JetBrains tools:** **WebStorm 2026.3.2** (build \`WS-263.9005.87\`) was used to open the project, and the test suite was run in its built-in terminal. **Junie in JetBrains AIR** (JetBrains AI Ultimate) was asked to inspect the test suite, add a unit test for hard fearless champion locks across games of a series, and run the tests; in 38 seconds it added \`"hard fearless rejects reusing a champion picked in an earlier game"\` to \`app/test/draft.test.mjs\` (+14 lines). Evidence screenshots: \`docs/jetbrains-evidence/\`.

## Challenges we ran into
- **Fearless correctness.** We verified that the data really follows hard fearless: of 217 later games in a series, 0 reused a champion picked earlier in the same series.
- **Exact sides.** \`ScoreboardGames\` has no side field, so we joined \`MatchScheduleGame\` by GameId and confirmed the side for all 358 games.
- **Small samples.** Game 4 and Game 5 are rare (21 and 6 games), and head-to-head samples are small. We group Game 3+, shrink rates, flag small samples, and fall back to all-games history with a label when a stage has too few games.
- **Honest "what-if" lines.** A champion banned by the team itself is the team's own choice, so we keep those games separate instead of counting them as denied by the opponent.
- **Live locks.** Picks in a game still being drafted must not count as fearless locks yet; locks apply only after a game is finished.

## Accomplishments that we're proud of
- Every figure in the app comes from the verified 358-game dataset; nothing is generated or imputed.
- Both blueprint ideas of Category 2 are covered in one tool: automated macro/draft scouting and a modular draft organizer that enforces Fearless Draft rules.
- The live board connects history to the moment of the draft: recommendations and ban ideas react to the fearless locks of the series in progress.
- **42/42 automated tests pass** (0 failed, 0 skipped), including checks that every live recommendation is a legal champion and respects fearless locks.

## What we learned
- Fearless Draft makes "series stage" a first-class dimension: the same opponent drafts differently in Game 1 and Game 3+.
- Showing the sample size next to every rate changes how coaches read a pattern, especially late in a series.
- Keeping analytics as pure functions made it easy to test them and reuse them in the command-line report.

## What's next
- Add more leagues (LCK, LEC, LPL 2026) with the same pipeline to grow samples for international opponents.
- Optional GRID adapter emitting the same \`games.json\` shape, if participant access is granted.
- Player-level champion pools per patch, and pick-order analysis if draft order data becomes available.
- Shareable brief links for staff.

---

## Demo video storyboard — 2 minutes, silent, on-screen captions only
No live voice narration is needed. Record the screen (for example with OBS or the system recorder), then add caption boxes and callouts in any free editor. Optional: royalty-free music only if its licence allows it; otherwise keep it silent. Keep the final length at or under 2:00 (the rules allow up to 3:00). Use English captions.

| Time | Screen action | On-screen caption |
|---|---|---|
| 0:00–0:08 | Title card, then the **Overview** tab | **Fearless Prep** — Fearless Draft scouting & draft management for LoL coaching staff |
| 0:08–0:18 | Overview: highlight the two quoted coach questions | Under Fearless Draft, champions picked earlier in a series are locked. Coaches ask: which tendencies repeat, and how does the opponent change in Game 3+? |
| 0:18–0:28 | Overview key figures and charts | 358 verified pro games · 141 series · 49.6% of series reached Game 3 · champion variety rises from 98 to 117 in Game 3+ |
| 0:28–0:42 | **Opponent scout**: Team Liquid selected; show insights and the Game 1 / Game 2 / Game 3+ columns | Tendencies by series game — every rate shows its sample size. Small samples are flagged. |
| 0:42–0:52 | Scout: blue vs red side, then ban ideas and Game 3+ counter-strategy | Blue vs red side from exact side data · Ban ideas and a Game 3+ counter-strategy for Cloud9 |
| 0:52–1:05 | **Roles & what-if**: role cards, pool pressure table | Role pools with the players who played them · Before Team Liquid's Game 3+ games, 53.9% of its Game 1 favourite slots were already locked |
| 1:05–1:15 | What-if: choose a champion; open one past series | What if a key champion is denied? See what the opponent picked instead — and every past series, game by game |
| 1:15–1:25 | **Live draft board**: Cloud9 vs Team Liquid, start Game 1 (A blue) | Live fearless draft board with tournament draft order |
| 1:25–1:38 | Click recommendation cards to fill bans and picks | Next-slot ideas from the team's own history — used and locked champions are removed |
| 1:38–1:46 | Finish Game 1, record Cloud9 won, start Game 2, try a champion picked in Game 1 | Fearless lock enforced: "… is locked for … (picked by … in game 1)." |
| 1:46–1:54 | Show the win estimate and its factor table | Transparent win estimate: every factor shows its evidence. A coaching aid, not a guarantee. |
| 1:54–2:00 | **Pre-match brief**, click Download brief (Markdown) | One-page pre-match brief: Markdown, JSON or PDF · 42/42 tests pass · Data: Leaguepedia |

Recording tips: 1920×1080 browser window, zoom 100%, hide bookmarks bar; move the mouse slowly; keep each caption on screen at least 3 seconds; captions in a plain sans-serif font on a semi-transparent dark box at the bottom.

---

## Methodology write-up (short)
Fearless Prep turns public pro draft records into coaching answers at the level of the series game. Games are grouped into Game 1, Game 2 and Game 3+, and each opponent is described by pick, ban and presence rates with sample sizes. Fearless locks are reconstructed from earlier games of the same series and removed from ban ideas and recommendations. Role pools use the role order of Leaguepedia pick and player lists. "What-if" lines compare the games where a champion was denied by the other side or by fearless with games where it was available. The live board enforces tournament draft order and hard fearless rules, and the win estimate is a transparent log-odds combination of blue-side base rate, team strength, series-stage record, head-to-head and drafted champions, with every rate shrunk toward 50% for small samples. This replaces spreadsheet tracking with one screen that accelerates pre-match preparation and supports the draft live.

## Text description — JetBrains tools used
We used **WebStorm 2026.3.2** (build WS-263.9005.87) and **Junie**, the JetBrains AI coding agent running in **JetBrains AIR** with JetBrains AI Ultimate. Junie was given the task: inspect the existing test suite, add one concise unit test verifying that Fearless Draft prevents reusing a champion already locked in an earlier game of the same series, and run \`npm test\`. After 38 seconds Junie had added the unit test \`"hard fearless rejects reusing a champion picked in an earlier game"\` to \`app/test/draft.test.mjs\` (+14 lines). It checks that a champion picked in Game 1 is rejected (case-insensitively) when someone tries to pick it in Game 2 of a hard-fearless series, that the draft is left unchanged, and that a fresh champion is still accepted. We then ran \`cd app && npm test\` in the WebStorm built-in terminal: **42/42 tests pass, 0 failed, 0 skipped**. Screenshots of the Junie session and the terminal run are in \`docs/jetbrains-evidence/\` in the repository.

## Remaining before submission
1. ~~JetBrains tools~~ — done 22/12/2026: real work with WebStorm 2026.3.2 and Junie (JetBrains AIR), evidence in \`docs/jetbrains-evidence/\`.
2. ~~Push to a public GitHub repository with \`LICENSE\` at the root~~ — done: https://github.com/aivaynhi1999-png/fearless-prep
3. ~~GitHub Pages live demo~~ — live: https://aivaynhi1999-png.github.io/fearless-prep/
4. Record the silent captioned demo video from the storyboard and upload it publicly to YouTube (needs approval).
5. Paste the text above into Devpost, add repository, demo and video links, choose Category 2, and submit (needs approval).
