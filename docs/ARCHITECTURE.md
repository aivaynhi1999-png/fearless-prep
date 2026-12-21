# Architecture — Fearless Prep

```
Leaguepedia Cargo API ──> pipeline/fetch_leaguepedia.py ──> data/raw/*.json (cached, offline reuse)
                                   │
                                   v
                     pipeline/build_dataset.py ──> data/processed/games.json + quality_report.json
                                   │                      (fearless consistency, missing drafts)
                                   v
                 app/games.json ──> app/src/scout.js (pure analytics) ──> app/src/app.js (UI)
                                     ^                                      │
                                     │                                      v
                     app/src/draft.js (fearless draft engine) ── live board + current fearless locks
                                     │
                     pipeline/scout_report.py (Node analytics reused from CLI)
```

## Normalized game record
`gameId, seriesId, event, date, patch, gameNumber, team1, team2, winner, team1Picks[5], team2Picks[5], team1Bans[], team2Bans[]`

A GRID adapter only needs to emit this shape; the analytics and UI stay unchanged.

## Analytics definitions
- Bucket: Game 1, Game 2, Game 3+ (3, 4, 5).
- Pick rate = games where the team picked the champion / games in the bucket. Win rate = wins / games where picked.
- Bans against = champions the opponent banned in games against the team.
- Presence = picked by the team or banned by either side.
- Ban idea priority = pick rate × win rate with the champion, excluding champions locked by fearless in the live series.
- Fearless locks before game N = all champions picked by either team in games < N of the same series.

## Planned additions (ranked)
1. Draft-state win probability: transparent model (team strength + champion win rates in bucket, shrunk toward 50% for small samples) updated after every pick/ban on the live board, with the evidence shown.
2. "How to win" counter-lines: e.g. if we ban X, what does the opponent pick next in Game 3+ (conditional frequencies).
3. Side split (blue/red) and first-pick tendencies; pick order per role if player data is added (`Team1Players` is already downloaded in raw).
4. Self-scouting view for Cloud9 (same report on Cloud9 itself — already possible by selecting Cloud9).
5. Export scouting report to Markdown/PDF for the staff channel.
6. Optional GRID adapter.

## Stage 3 additions (19/12/2026)
- Player lists added to the normalized record (\`team1Players\`, \`team2Players\`), role order checked (Blaber in Jungle slot in 87/87 Cloud9 games).
- \`app/src/coach.js\`: dataset validation, overview totals, role pools, pool pressure by game number, what-if lines for denied champions, head-to-head series, next-slot recommendation for the live board, one-page pre-match brief.
- UI redesigned into five tabs (Overview, Opponent scout, Roles & what-if, Live draft board, Pre-match brief), charts, win-estimate bar, responsive and print styles.
- Fix: fearless locks shown on the scout/brief views now count only finished games of the live series.
