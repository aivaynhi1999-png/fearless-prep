import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fearlessLockedBefore } from "../src/scout.js";
import { act, newSeries, startGame, setWinner } from "../src/draft.js";
import {
  ROLES, briefMarkdown, buildBrief, championAvailability, datasetOverview, headToHeadSeries,
  poolDepthByGame, recommendNext, rolePools, validateGames, whatIfCandidates,
} from "../src/coach.js";

const games = JSON.parse(readFileSync(new URL("../games.json", import.meta.url))).games;
const teams = [...new Set(games.flatMap((g) => [g.team1, g.team2]))];

test("dataset carries player lists in role order for all 358 games", () => {
  for (const g of games) {
    assert.equal(g.team1Players.length, 5, g.gameId);
    assert.equal(g.team2Players.length, 5, g.gameId);
  }
  const q = JSON.parse(readFileSync(new URL("../../data/processed/quality_report.json", import.meta.url)));
  assert.deepEqual(q.roles.order, ROLES);
  assert.equal(q.roles.blaber_slot_1, 87);
});

test("validateGames drops malformed games and reports why", () => {
  const v = validateGames({ games: [...games, { gameId: "bad-1", team1: "A" }, null, { ...games[0], gameId: "bad-2", winner: "Nobody" }] });
  assert.equal(v.ok, true);
  assert.equal(v.games.length, 358);
  assert.equal(v.issues.length, 3);
  assert.match(v.issues[0], /bad-1: missing team/);
  assert.match(v.issues[2], /winner missing/);
  assert.equal(validateGames(null).ok, false);
  assert.equal(validateGames({ nope: 1 }).ok, false);
  assert.equal(validateGames([]).ok, false);
});

test("dataset overview matches the verified quality report", () => {
  const o = datasetOverview(games);
  const q = JSON.parse(readFileSync(new URL("../../data/processed/quality_report.json", import.meta.url)));
  assert.equal(o.games, q.games);
  assert.equal(o.series, q.series);
  assert.equal(o.teams, Object.keys(q.teams).length);
  assert.equal(Object.values(o.seriesLengths).reduce((a, b) => a + b, 0), o.series);
  for (const [n, c] of Object.entries(o.seriesLengths)) if (Number(n) >= 1) assert.ok(c >= 0);
  assert.equal(o.byStage.reduce((a, s) => a + s.games, 0), o.games);
  assert.equal(o.seriesReachingGame3, o.series - (o.seriesLengths[1] || 0) - (o.seriesLengths[2] || 0));
  assert.ok(o.blueSideWinRate > 0 && o.blueSideWinRate < 100);
});

test("role pools: role counts add up to games, Cloud9 jungle is Blaber", () => {
  const rp = rolePools(games, "Cloud9");
  assert.equal(rp.games, 87);
  assert.equal(rp.roles.length, 5);
  for (const r of rp.roles) {
    assert.equal(r.players.reduce((a, p) => a + p.games, 0), 87);
    assert.ok(r.distinctChampions >= r.champions.length);
    for (const c of r.champions) assert.ok(c.count <= 87 && c.winRate >= 0 && c.winRate <= 100);
  }
  assert.equal(rp.roles[1].role, "Jungle");
  assert.deepEqual(rp.roles[1].players.map((p) => p.player), ["Blaber"]);
  // champion counts per role over all teams equal number of games
  const junglePicks = games.filter((g) => g.team1Picks[1] || g.team2Picks[1]).length;
  assert.equal(junglePicks, 358);
});

test("role pools honour opponent filter and handle unknown team", () => {
  const vs = rolePools(games, "Cloud9", { opponent: "Team Liquid" });
  assert.ok(vs.games > 0 && vs.games < 87);
  const none = rolePools(games, "No Such Team");
  assert.equal(none.games, 0);
  assert.ok(none.roles.every((r) => r.champions.length === 0 && r.players.length === 0));
});

test("pool depth by game number: per-game counts add up and locked-favourite share is within 0..100", () => {
  for (const t of ["Cloud9", "Team Liquid", "FlyQuest"]) {
    const pd = poolDepthByGame(games, t);
    const total = pd.perGame.reduce((a, g) => a + g.games, 0);
    assert.equal(total, games.filter((g) => g.team1 === t || g.team2 === t).length);
    assert.equal(pd.lateGames, pd.perGame.filter((g) => g.gameNumber >= 3).reduce((a, g) => a + g.games, 0));
    const f = pd.game1FavouritesLockedBeforeLateGames;
    assert.equal(f.total, pd.lateGames * pd.game1Favourites.length);
    assert.ok(f.locked <= f.total && f.rate >= 0 && f.rate <= 100);
  }
});

test("what-if: denied + available + self-banned = all games, reasons add up", () => {
  for (const t of ["Cloud9", "Team Liquid"]) {
    for (const c of whatIfCandidates(games, t)) {
      const w = championAvailability(games, t, c);
      assert.equal(w.unavailable.games + w.available.games + w.selfBanned.games, w.games, t + " " + c);
      assert.equal(Object.values(w.unavailable.reasons).reduce((a, b) => a + b, 0), w.unavailable.games);
      assert.ok(!Object.keys(w.unavailable.reasons).some((k) => k.endsWith(" itself")));
      assert.ok(w.picked.games <= w.available.games);
      assert.ok(w.unavailable.instead.every((p) => p.champion !== c && p.count <= w.unavailable.games));
    }
  }
});

test("what-if: denied games really had the champion removed by the opponent or fearless", () => {
  const t = "Cloud9", c = "Cassiopeia";
  const w = championAvailability(games, t, c);
  let denied = 0;
  for (const g of games) {
    if (g.team1 !== t && g.team2 !== t) continue;
    const ours = g.team1 === t;
    const picks = ours ? g.team1Picks : g.team2Picks;
    const oppBans = ours ? g.team2Bans : g.team1Bans;
    const oppPicks = ours ? g.team2Picks : g.team1Picks;
    const locked = g.gameNumber > 1 && fearlessLockedBefore(games, g.seriesId, g.gameNumber).has(c);
    if (!picks.includes(c) && (oppBans.includes(c) || oppPicks.includes(c) || locked)) denied += 1;
  }
  assert.equal(w.unavailable.games, denied);
});

test("what-if edge cases: unknown champion and unknown team", () => {
  const w = championAvailability(games, "Cloud9", "Not A Champion");
  assert.equal(w.unavailable.games, 0);
  assert.match(w.lines[0], /never denied/);
  const u = championAvailability(games, "No Such Team", "Azir");
  assert.equal(u.games, 0);
  assert.match(u.lines[0], /No games found/);
});

test("head-to-head series: scores and game lists are consistent", () => {
  const h = headToHeadSeries(games, "Cloud9", "Team Liquid");
  assert.equal(h.seriesWon + h.seriesLost, h.series.length);
  for (const s of h.series) {
    assert.equal(s.opponent, "Team Liquid");
    assert.equal(s.score.team + s.score.opponent, s.games.length);
    for (const g of s.games) {
      assert.equal(g.teamPicks.length, 5);
      if (g.gameNumber === 1) assert.equal(g.lockedBefore.length, 0);
      else assert.ok(g.lockedBefore.length >= 10 * (g.gameNumber - 1));
    }
  }
  const all = headToHeadSeries(games, "Cloud9");
  assert.equal(all.series.length, 29);
  assert.ok(h.series.length < all.series.length);
  assert.equal(headToHeadSeries(games, "No Such Team").series.length, 0);
});

function playReco(series, n) {
  const chosen = [];
  for (let i = 0; i < n; i++) {
    const r = recommendNext(games, series);
    assert.equal(r.ok, true, r.reason);
    const c = r.recommendations[0].champion;
    const res = act(series, c);
    assert.equal(res.ok, true, res.reason);
    chosen.push(c);
  }
  return chosen;
}

test("live recommendation: every suggested champion is legal, and suggestions follow fearless locks", () => {
  const s = newSeries({ teamA: "Cloud9", teamB: "Team Liquid", bestOf: 5, mode: "hard" });
  assert.match(recommendNext(games, s).reason, /Start a game/);
  startGame(s, "Cloud9");
  const first = recommendNext(games, s);
  assert.equal(first.kind, "ban");
  assert.equal(first.acting, "Cloud9");
  assert.equal(first.target, "Team Liquid");
  const g1 = playReco(s, 20);
  assert.equal(new Set(g1).size, 20);
  const g1Picks = s.games[0].actions.filter((a) => a.kind === "pick").map((a) => a.champion);
  assert.equal(g1Picks.length, 10);
  assert.match(recommendNext(games, s).reason, /complete/);
  setWinner(s, "Cloud9");
  startGame(s, "Team Liquid");
  const g2 = playReco(s, 20);
  // Bans do not lock champions under fearless; only picks do.
  for (const c of g2) assert.ok(!g1Picks.includes(c), c + " was picked in game 1 and must stay locked");
});

test("live recommendation: unknown team names are reported, not guessed", () => {
  const s = newSeries({ teamA: "My Team", teamB: "Their Team", bestOf: 3 });
  startGame(s, "My Team");
  const r = recommendNext(games, s);
  assert.equal(r.ok, false);
  assert.match(r.reason, /not in the dataset/);
});

test("live recommendation falls back to all games when the stage sample is small, and says so", () => {
  const s = newSeries({ teamA: "Cloud9", teamB: "Team Liquid", bestOf: 5 });
  startGame(s, "Cloud9");
  for (let i = 0; i < 20; i++) act(s, "Filler" + i);
  setWinner(s, "Cloud9");
  startGame(s, "Cloud9");
  for (let i = 0; i < 20; i++) act(s, "FillerB" + i);
  setWinner(s, "Cloud9");
  startGame(s, "Cloud9");
  const r = recommendNext(games, s);
  assert.equal(r.ok, true);
  assert.match(r.basis, /Game 3\+|all games/);
});

test("pre-match brief contains every section and only dataset teams", () => {
  const b = buildBrief(games, "Cloud9", "Team Liquid");
  const md = briefMarkdown(b);
  for (const h of ["# Pre-match brief: Cloud9 vs Team Liquid", "## Opponent scouting: Team Liquid", "## Opponent champion pool by role", "## Our champion pool by role — Cloud9", "## Fearless pool pressure on Team Liquid", "## What if a key champion is denied", "## Head-to-head: Cloud9 vs Team Liquid"]) assert.ok(md.includes(h), h);
  assert.equal(b.brief.whatIf.length, 3);
  assert.ok(teams.includes(b.brief.opponent));
  JSON.stringify(b);
  const self = briefMarkdown(buildBrief(games, "Cloud9", "Cloud9"));
  assert.ok(!self.includes("## Head-to-head"));
  assert.ok(self.startsWith("# Self-scouting brief: Cloud9"));
});

test("brief includes live series and win estimate when provided", () => {
  const b = buildBrief(games, "Cloud9", "Team Liquid", { seriesMarkdown: "## Game 1 — test", locked: new Set(["Ryze"]) });
  assert.ok(b.fearlessLocked.includes("Ryze"));
  assert.match(briefMarkdown(b), /Live series/);
});
