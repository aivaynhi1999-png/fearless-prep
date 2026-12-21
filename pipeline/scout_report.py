#!/usr/bin/env python3
"""Print a coach-readable scouting report for one team (same logic as the web app, run in Node).
Usage: python3 pipeline/scout_report.py "Cloud9" [--opponent "Team Liquid"] [--json] [--md] [--brief]
  --brief prints the one-page pre-match brief (our team = first argument, opponent = --opponent).
"""
import json, os, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
team = args[0] if args and not args[0].startswith("--") else "Cloud9"
opp = args[args.index("--opponent") + 1] if "--opponent" in args else None
js = r'''
import fs from "node:fs";
import { tendencyReport, fearlessShift, banSuggestions, insightSentences } from "./app/src/scout.js";
import { sideSplit, counterStrategyGame3Plus, buildScoutReport, reportMarkdown } from "./app/src/prep.js";
import { buildBrief, briefMarkdown } from "./app/src/coach.js";
const games = JSON.parse(fs.readFileSync("./data/processed/games.json")).games;
const [team, opp] = process.argv.slice(1);
const opts = opp ? { opponent: opp } : {};
const out = { insights: insightSentences(games, team, opts), shift: {}, bans: banSuggestions(games, team, opts), bansLate: banSuggestions(games, team, { ...opts, bucket: "g3plus" }) };
const s = fearlessShift(games, team, opts);
for (const b of ["g1", "g2", "g3plus"]) out.shift[b] = { sample: s[b].sample, picks: s[b].picks.slice(0, 5) };
out.sides = sideSplit(games, team, opts);
const us = team === "Cloud9" ? (opp || null) : "Cloud9";
out.counter = opp ? counterStrategyGame3Plus(games, team === "Cloud9" ? opp : "Cloud9", { opponent: team === "Cloud9" ? (opp || "") : team }) : (team !== "Cloud9" ? counterStrategyGame3Plus(games, "Cloud9", { opponent: team }) : null);
const rep = buildScoutReport(games, team, { ...opts, counterFor: team === "Cloud9" ? opp : "Cloud9" });
out.markdown = reportMarkdown(rep);
out.report = rep;
out.brief = briefMarkdown(buildBrief(games, team, opp || "Team Liquid"));
console.log(JSON.stringify(out));
'''
r = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js, team, opp or ""], cwd=ROOT, text=True))
if "--brief" in args:
    print(r["brief"]); sys.exit(0)
if "--json" in args:
    print(json.dumps(r["report"], ensure_ascii=False, indent=2)); sys.exit(0)
if "--md" in args:
    print(r["markdown"]); sys.exit(0)
print(f"== {team}" + (f" vs {opp}" if opp else "") + " ==")
for line in r["insights"]:
    print("-", line)
for b, label in (("g1", "Game 1"), ("g2", "Game 2"), ("g3plus", "Game 3+")):
    s = r["shift"][b]
    print(f"{label}: {s['sample']['games']} games, win rate {s['sample']['winRate']}% | top picks: " + ", ".join(f"{p['champion']} {p['count']}/{s['sample']['games']}" for p in s["picks"]))
print("Ban ideas (all games):")
for x in r["bans"]: print("  -", x["evidence"])
print("Ban ideas (Game 3+):")
for x in r["bansLate"]: print("  -", x["evidence"])
sd = r["sides"]
print("Blue vs red side (" + sd["sideSource"] + "):")
for key, label in (("blue", "Blue"), ("red", "Red")):
    x = sd[key]
    print(f"  {label} side: {x['games']} games, {x['wins']} wins ({x['winRate']}%)" + (" [small sample]" if x["smallSample"] and x["games"] else "") + " | picks: " + ", ".join(f"{p['champion']} {p['count']}" for p in x["picks"][:5]) + " | bans: " + ", ".join(f"{p['champion']} {p['count']}" for p in x["bansBy"][:3]))
for n in sd["notes"]: print("  -", n)
if r["counter"] and r["counter"].get("ok"):
    print("Game 3+ counter-strategy:")
    for line in r["counter"]["lines"]: print("  -", line)
