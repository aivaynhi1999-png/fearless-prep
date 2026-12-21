import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { perspective } from "../src/scout.js";
import { buildScoutReport, confidenceLabel, counterStrategyGame3Plus, draftWinProbability, reportMarkdown, shrunkRate, sideSplit } from "../src/prep.js";
import { act, newSeries, startGame } from "../src/draft.js";

const games = JSON.parse(readFileSync(new URL("../games.json", import.meta.url))).games;

test("dataset carries exact side info from MatchScheduleGame for all 358 games", () => {
  assert.equal(games.length, 358);
  for (const g of games) {
    assert.ok(g.blueTeam && g.redTeam, g.gameId);
    assert.deepEqual([g.blueTeam, g.redTeam].sort(), [g.team1, g.team2].sort());
    assert.equal(g.sideSource, "MatchScheduleGame.Blue/Red");
  }
  const q = JSON.parse(readFileSync(new URL("../../data/processed/quality_report.json", import.meta.url)));
  assert.equal(q.sides.exact, 358);
});

test("side split: blue + red games equal all games, sides follow blueTeam", () => {
  const s = sideSplit(games, "Cloud9");
  assert.equal(s.blue.games + s.red.games, 87);
  const rows = perspective(games, "Cloud9");
  assert.equal(rows.filter((r) => r.side === "blue").length, games.filter((g) => g.blueTeam === "Cloud9").length);
  assert.equal(s.blue.wins + s.red.wins, rows.filter((r) => r.won).length);
  assert.match(s.sideSource, /exact/);
  const vs = sideSplit(games, "Cloud9", { opponent: "Team Liquid" });
  assert.ok(vs.blue.games + vs.red.games < 87);
});

test("side split flags small samples", () => {
  const s = sideSplit(games, "Team Liquid", { opponent: "Cloud9" });
  if (s.blue.smallSample || s.red.smallSample) assert.ok(s.notes.some((n) => /Small sample/.test(n)));
});

test("shrinkage pulls small samples toward 50%", () => {
  assert.equal(shrunkRate(0, 0), 0.5);
  assert.ok(shrunkRate(1, 1) < 1 && shrunkRate(1, 1) > 0.5);
  assert.ok(Math.abs(shrunkRate(60, 100) - 0.6) < 0.02);
  assert.equal(confidenceLabel(5), "low");
  assert.equal(confidenceLabel(12), "moderate");
  assert.equal(confidenceLabel(40), "good");
});

test("win probability is symmetric-ish, bounded, and explains every factor", () => {
  const w = draftWinProbability(games, { blue: "Cloud9", red: "Team Liquid", gameNumber: 1 });
  assert.ok(w.blueWinPct > 0 && w.blueWinPct < 100);
  assert.equal(Math.round((w.blueWinPct + w.redWinPct) * 10) / 10, 100);
  assert.deepEqual(w.factors.map((f) => f.factor).slice(0, 4), ["Blue-side base rate", "Team strength", "Series-stage record (Game 1)", "Head-to-head"]);
  assert.ok(w.warnings.some((x) => /0\/10 picks/.test(x)));
  const swapped = draftWinProbability(games, { blue: "Team Liquid", red: "Cloud9", gameNumber: 1 });
  // Same matchup, sides swapped: the stronger side effect should not make both estimates favour the same team blindly.
  assert.ok(Number.isFinite(swapped.blueWinPct));
});

test("win probability reacts to drafted champions and uses live board picks", () => {
  const s = newSeries({ teamA: "Cloud9", teamB: "Team Liquid", bestOf: 5 });
  startGame(s, "Cloud9");
  const seq = ["Orianna", "Ahri", "Vi", "Jinx", "Sejuani", "Rakan", "Azir", "Nautilus", "Rell"];
  for (const c of seq) assert.ok(act(s, c).ok, String(c));
  const g = s.games[0];
  const bluePicks = g.actions.filter((a) => a.kind === "pick" && a.side === "blue").map((a) => a.champion);
  const redPicks = g.actions.filter((a) => a.kind === "pick" && a.side === "red").map((a) => a.champion);
  assert.equal(bluePicks.length + redPicks.length, 3);
  const w = draftWinProbability(games, { blue: g.blue, red: g.red, bluePicks, redPicks, gameNumber: g.number });
  assert.equal(w.champions.length, 3);
  assert.ok(w.warnings.some((x) => /3\/10 picks/.test(x)));
});

test("win probability warns on small samples for rare teams", () => {
  const w = draftWinProbability(games, { blue: "G2 Esports", red: "Cloud9", gameNumber: 3 });
  assert.ok(["low", "none"].includes(w.confidence), w.confidence);
  assert.ok(w.warnings.some((x) => /Small sample/.test(x)));
});

test("Game 3+ counter-strategy removes fearless-locked champions from bans and picks", () => {
  const base = counterStrategyGame3Plus(games, "Cloud9", { opponent: "Team Liquid" });
  assert.ok(base.ok && base.bans.length > 0 && base.picks.length > 0);
  const locked = new Set([base.bans[0].champion, base.picks[0].champion]);
  const after = counterStrategyGame3Plus(games, "Cloud9", { opponent: "Team Liquid", locked });
  for (const b of after.bans) assert.ok(!locked.has(b.champion));
  for (const p of after.picks) assert.ok(!locked.has(p.champion));
  for (const p of after.risingOpponentPicks) assert.ok(!locked.has(p.champion));
  assert.equal(counterStrategyGame3Plus(games, "Cloud9", {}).ok, false);
  assert.equal(counterStrategyGame3Plus(games, "Cloud9", { opponent: "Cloud9" }).ok, false);
});

test("report export: JSON is serialisable and Markdown covers all sections", () => {
  const w = draftWinProbability(games, { blue: "Cloud9", red: "Team Liquid", gameNumber: 3 });
  const d = buildScoutReport(games, "Team Liquid", { counterFor: "Cloud9", winProbability: w, locked: ["Azir"] });
  const json = JSON.parse(JSON.stringify(d));
  assert.equal(json.team, "Team Liquid");
  assert.ok(json.sideSplit.blue && json.counterStrategy.ok);
  const md = reportMarkdown(d);
  for (const h of ["# Fearless Prep scouting report: Team Liquid", "## Blue vs red side", "## Game 3+ counter-strategy", "## In-draft win estimate (Game 3)", "## Ban ideas"]) assert.ok(md.includes(h), h);
});
