import assert from "node:assert/strict";
import test from "node:test";
import { DRAFT_ORDER, act, currentGame, illegalReason, lockedFor, newSeries, nextSlot, planStatus, seriesMarkdown, seriesWinner, setWinner, startGame, undo } from "../src/draft.js";

const CH = Array.from({ length: 60 }, (_, i) => "Champ" + String(i).padStart(2, "0"));
function draftGame(s, offset) {
  for (let i = 0; i < DRAFT_ORDER.length; i++) assert.equal(act(s, CH[offset + i]).ok, true, "slot " + i);
}

test("draft order: 10 bans, 10 picks, 5 per side each, tournament sequence", () => {
  assert.equal(DRAFT_ORDER.length, 20);
  for (const side of ["blue", "red"]) for (const kind of ["ban", "pick"]) assert.equal(DRAFT_ORDER.filter((s) => s.side === side && s.kind === kind).length, 5);
  assert.deepEqual(DRAFT_ORDER.slice(6, 12).map((s) => s.side[0]).join(""), "brrbbr");
  assert.deepEqual(DRAFT_ORDER.slice(16).map((s) => s.side[0]).join(""), "rbbr");
});

test("no duplicate champion inside one game; picks cannot be skipped; bans can", () => {
  const s = newSeries({ teamA: "C9", teamB: "TL" });
  startGame(s, "C9");
  assert.equal(act(s, "Ahri").ok, true);
  assert.match(act(s, "ahri ").reason, /already banned/);
  for (let i = 0; i < 5; i++) assert.equal(act(s, null).ok, true); // skipped bans
  assert.equal(nextSlot(currentGame(s)).kind, "pick");
  assert.match(act(s, null).reason, /cannot be skipped/);
});

test("hard fearless locks earlier picks for both teams, bans reset", () => {
  const s = newSeries({ teamA: "C9", teamB: "TL", bestOf: 3, mode: "hard" });
  startGame(s, "C9"); draftGame(s, 0); setWinner(s, "C9");
  const g1picks = currentGame(s).actions.filter((a) => a.kind === "pick").map((a) => a.champion);
  const g1bans = currentGame(s).actions.filter((a) => a.kind === "ban").map((a) => a.champion);
  assert.equal(startGame(s, "TL").ok, true);
  for (let i = 0; i < 6; i++) act(s, g1bans[i] ? "B" + i : null); // ban phase
  assert.match(illegalReason(s, g1picks[0]), /locked for TL/);
  assert.equal(illegalReason(s, g1bans[0]), null, "game-1 bans are free again");
  assert.equal(lockedFor(s, "TL").size, 10);
});

test("hard fearless rejects reusing a champion picked in an earlier game", () => {
  const s = newSeries({ teamA: "C9", teamB: "TL", bestOf: 3, mode: "hard" });
  startGame(s, "C9"); draftGame(s, 0); setWinner(s, "C9");
  const earlierPick = currentGame(s).actions.find((a) => a.kind === "pick").champion;
  startGame(s, "TL");
  for (let i = 0; i < 6; i++) act(s, null);
  const actionsBefore = currentGame(s).actions.length;
  const rejected = act(s, earlierPick.toLowerCase());
  assert.equal(rejected.ok, false);
  assert.match(rejected.reason, /locked/);
  assert.equal(currentGame(s).actions.length, actionsBefore);
  assert.equal(act(s, "Fresh").ok, true);
});

test("soft fearless locks only the team's own earlier picks", () => {
  const s = newSeries({ teamA: "C9", teamB: "TL", mode: "soft" });
  startGame(s, "C9"); draftGame(s, 0); setWinner(s, "TL");
  const c9Pick = currentGame(s).actions.find((a) => a.kind === "pick" && a.team === "C9").champion;
  startGame(s, "C9");
  for (let i = 0; i < 6; i++) act(s, null);
  assert.match(illegalReason(s, c9Pick), /locked for C9/); // blue (C9) picks first
  act(s, "Fresh1");
  assert.equal(illegalReason(s, c9Pick), null, "TL may pick C9's game-1 champion");
});

test("mode off has no locks", () => {
  const s = newSeries({ mode: "off" });
  startGame(s, "Team A"); draftGame(s, 0); setWinner(s, "Team A");
  assert.equal(lockedFor(s, "Team B", 1).size, 0);
});

test("game flow guards: winner only after full draft, next game only after winner, series ends", () => {
  const s = newSeries({ teamA: "C9", teamB: "TL", bestOf: 3 });
  assert.equal(startGame(s, "G2").ok, false);
  startGame(s, "C9");
  assert.equal(setWinner(s, "C9").ok, false);
  assert.equal(startGame(s, "TL").ok, false);
  draftGame(s, 0); assert.equal(setWinner(s, "C9").ok, true);
  startGame(s, "TL"); draftGame(s, 20); assert.equal(setWinner(s, "C9").seriesWinner, "C9");
  assert.equal(seriesWinner(s), "C9");
  assert.match(startGame(s, "C9").reason, /decided/);
});

test("undo removes the last action but not after the winner is set", () => {
  const s = newSeries();
  startGame(s, "Team A"); act(s, "X"); assert.equal(undo(s).ok, true); assert.equal(currentGame(s).actions.length, 0);
  draftGame(s, 0); setWinner(s, "Team A"); assert.equal(undo(s).ok, false);
});

test("plan status shows which priority champions survive fearless", () => {
  const s = newSeries({ teamA: "C9", teamB: "TL" });
  s.plans.C9 = ["Champ06", "Champ59"];
  startGame(s, "C9"); draftGame(s, 0); setWinner(s, "TL");
  const st = planStatus(s, "C9");
  assert.equal(st[0].availableForUs, false); // Champ06 = first pick of game 1
  assert.equal(st[1].availableForUs, true);
  assert.match(seriesMarkdown(s), /## Game 1 — Blue: C9 · Red: TL · Winner: TL/);
});
