# Build checklist — Fearless Prep (deadline 13/01/2027 02:00 ICT)

## Done (19/12/2026)
- [x] Rules, categories, criteria, deliverables read and summarized (`docs/RULES_SUMMARY.md`).
- [x] Real dataset downloaded and checked (358 games / 141 series; fearless-consistent).
- [x] Scouting analytics + live fearless board running locally; 17/17 tests pass.

## Build (server, no external action)
- [ ] Draft-state win probability on the live board (transparent, small-sample shrinkage, evidence shown).
- [ ] "How to win" counter-lines for Game 3+ (conditional pick frequencies after a ban).
- [ ] Side split (blue/red), first pick / first ban tendencies; role view from player lists.
- [ ] Self-scouting panel for Cloud9 + export report to Markdown.
- [ ] Polish UI: champion icons are NOT allowed from Riot assets unless permitted — keep names/colors only; responsive layout for coach laptop.
- [ ] Optional: add more leagues (LCK, LEC, LPL 2026) with `fetch_leaguepedia.py --where ...` to grow samples.
- [ ] Optional: GRID adapter if participant access is granted.

## JetBrains requirement (must be real)
- [ ] Register on cloud9.devpost.com to receive JetBrains trial codes (creates/uses a Devpost account → needs Li's OK; registration itself is an external action).
- [ ] Do real development in WebStorm (or PyCharm) and/or Junie / JetBrains Air; commit `.idea` / `.junie` / `.air` as evidence.
- [ ] Write the tooling explanation truthfully: which JetBrains tool did what. Never claim a tool that was not used.
- [ ] Optional bonus: short case study of the AI workflow (only true facts).

## Submission pack (prepare, do not submit)
- [ ] README with run steps; LICENSE at repo root (MIT already added).
- [ ] Public repo + GitHub Pages demo — public posting, needs Li's OK.
- [ ] Methodology write-up + text description.
- [ ] Demo video ≤ 3 min, English, public YouTube — needs Li's OK.
- [ ] Devpost submit — needs Li's OK.

## Stage 3 (19/12/2026)
- [x] Role view from player lists.
- [x] "How to win" what-if lines (what the opponent picked when a champion was denied).
- [x] Next-slot ban/pick recommendation on the live board.
- [x] One-page pre-match brief (Markdown / JSON / print).
- [x] UI polish: tabs, overview charts, responsive layout, print stylesheet.
- [x] 41/41 tests pass; local server smoke checks return HTTP 200.
- [x] README rewritten; \`DEVPOST_SUBMISSION_DRAFT.md\` with silent captioned storyboard.
- [ ] JetBrains trial code, real work in WebStorm, commit \`.idea\`.
- [ ] Public repo + Pages demo, captioned video, Devpost submit — each needs Li's OK.
