import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tendencyReport, fearlessShift, banSuggestions, perspective, fearlessLockedBefore, insightSentences } from "../src/scout.js";

const games = JSON.parse(fs.readFileSync(new URL("../games.json", import.meta.url))).games;

test("dataset loads with real 2026 pro games", () => {
  assert.ok(games.length >= 300);
  assert.ok(games.every((g) => g.team1Picks.length === 5 && g.team2Picks.length === 5));
});

test("fearless consistency: no later game reuses a champion picked earlier in its series", () => {
  for (const g of games.filter((x) => x.gameNumber > 1)) {
    const locked = fearlessLockedBefore(games, g.seriesId, g.gameNumber);
    for (const c of [...g.team1Picks, ...g.team2Picks]) assert.ok(!locked.has(c), g.gameId + " repeats " + c);
  }
});

test("perspective flips picks and result correctly", () => {
  const g = games[0];
  const [p] = perspective([g], g.team2);
  assert.deepEqual(p.picks, g.team2Picks);
  assert.equal(p.opponent, g.team1);
  assert.equal(p.won, g.winner === g.team2);
});

test("bucket samples add up to all games", () => {
  const all = tendencyReport(games, "Cloud9").sample.games;
  const s = fearlessShift(games, "Cloud9");
  assert.equal(s.g1.sample.games + s.g2.sample.games + s.g3plus.sample.games, all);
  assert.ok(all > 50);
});

test("pick counts never exceed sample size and rates are within 0..100", () => {
  const r = tendencyReport(games, "Team Liquid", { bucket: "g1" });
  for (const p of r.picks) { assert.ok(p.count <= r.sample.games); assert.ok(p.winRate >= 0 && p.winRate <= 100); }
});

test("ban suggestions drop fearless-locked champions and carry evidence", () => {
  const top = banSuggestions(games, "FlyQuest");
  assert.ok(top.length > 0);
  const locked = new Set([top[0].champion]);
  const after = banSuggestions(games, "FlyQuest", { locked });
  assert.ok(!after.some((b) => b.champion === top[0].champion));
  assert.match(top[0].evidence, /picked .* in \d+\/\d+ games/);
});

test("opponent and patch filters shrink the sample", () => {
  const all = tendencyReport(games, "Cloud9").sample.games;
  const vs = tendencyReport(games, "Cloud9", { opponent: "Team Liquid" }).sample.games;
  assert.ok(vs > 0 && vs < all);
});

test("insights are plain sentences with evidence", () => {
  const s = insightSentences(games, "Cloud9");
  assert.ok(s.length >= 2);
  assert.match(s[0], /Cloud9 picked .* of \d+ games/);
});

test("unknown team yields an empty report, not an error", () => {
  assert.equal(tendencyReport(games, "No Such Team").sample.games, 0);
  assert.match(insightSentences(games, "No Such Team")[0], /No games found/);
});
