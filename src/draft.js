// Fearless Draft engine: pure functions, no DOM. Tournament draft order + fearless locks.
export const DRAFT_ORDER = [
  // Ban phase 1
  { side: "blue", kind: "ban" }, { side: "red", kind: "ban" }, { side: "blue", kind: "ban" },
  { side: "red", kind: "ban" }, { side: "blue", kind: "ban" }, { side: "red", kind: "ban" },
  // Pick phase 1: B1, R1 R2, B2 B3, R3
  { side: "blue", kind: "pick" }, { side: "red", kind: "pick" }, { side: "red", kind: "pick" },
  { side: "blue", kind: "pick" }, { side: "blue", kind: "pick" }, { side: "red", kind: "pick" },
  // Ban phase 2: R4 B4 R5 B5
  { side: "red", kind: "ban" }, { side: "blue", kind: "ban" }, { side: "red", kind: "ban" }, { side: "blue", kind: "ban" },
  // Pick phase 2: R4, B4 B5, R5
  { side: "red", kind: "pick" }, { side: "blue", kind: "pick" }, { side: "blue", kind: "pick" }, { side: "red", kind: "pick" },
];

export const MODES = { hard: "Hard fearless: a champion picked by either team in an earlier game is locked for both teams.", soft: "Soft fearless: a champion is locked only for the team that picked it.", off: "Standard: no carry-over locks." };

export function newSeries({ teamA = "Team A", teamB = "Team B", bestOf = 3, mode = "hard" } = {}) {
  if (![1, 3, 5].includes(bestOf)) throw new Error("bestOf must be 1, 3 or 5");
  if (!MODES[mode]) throw new Error("unknown mode");
  return { teamA, teamB, bestOf, mode, games: [], plans: { [teamA]: [], [teamB]: [] } };
}

/** Start the next game. blueTeam is the team name on blue side. */
export function startGame(series, blueTeam) {
  if (seriesWinner(series)) return { ok: false, reason: "The series is already decided." };
  const current = currentGame(series);
  if (current && !current.winner) return { ok: false, reason: "Finish the current game first." };
  if (![series.teamA, series.teamB].includes(blueTeam)) return { ok: false, reason: "Blue side must be one of the two teams." };
  const redTeam = blueTeam === series.teamA ? series.teamB : series.teamA;
  series.games.push({ number: series.games.length + 1, blue: blueTeam, red: redTeam, actions: [], winner: null });
  return { ok: true, game: currentGame(series) };
}

export function currentGame(series) {
  return series.games[series.games.length - 1] || null;
}

/** The next slot to fill in the current game, or null when the draft is complete. */
export function nextSlot(game) {
  if (!game || game.actions.length >= DRAFT_ORDER.length) return null;
  const slot = DRAFT_ORDER[game.actions.length];
  return { ...slot, index: game.actions.length, team: slot.side === "blue" ? game.blue : game.red };
}

const norm = (name) => String(name).trim().toLowerCase();

/** Champions locked for a team by earlier, finished-or-drafted games under the series mode. */
export function lockedFor(series, team, uptoGame = series.games.length - 1) {
  const locked = new Map();
  if (series.mode === "off") return locked;
  for (const g of series.games.slice(0, uptoGame)) {
    for (const a of g.actions) {
      if (a.kind !== "pick" || !a.champion) continue;
      if (series.mode === "hard" || a.team === team) locked.set(norm(a.champion), { champion: a.champion, game: g.number, by: a.team });
    }
  }
  return locked;
}

/** Why a champion cannot fill the next slot, or null when it can. */
export function illegalReason(series, champion) {
  const game = currentGame(series);
  const slot = nextSlot(game);
  if (!slot) return "The draft for this game is complete.";
  if (champion === null) return slot.kind === "ban" ? null : "A pick cannot be skipped.";
  const key = norm(champion);
  if (!key) return "Choose a champion.";
  const used = game.actions.find((a) => a.champion && norm(a.champion) === key);
  if (used) return used.champion + " is already " + (used.kind === "ban" ? "banned" : "picked") + " in this game.";
  if (slot.kind === "pick") {
    const lock = lockedFor(series, slot.team).get(key);
    if (lock) return lock.champion + " is locked for " + slot.team + " (picked by " + lock.by + " in game " + lock.game + ").";
  }
  return null;
}

/** Fill the next slot. champion null = skipped ban (allowed by tournament rules). */
export function act(series, champion) {
  const reason = illegalReason(series, champion);
  if (reason) return { ok: false, reason };
  const game = currentGame(series);
  const slot = nextSlot(game);
  game.actions.push({ side: slot.side, kind: slot.kind, team: slot.team, champion: champion === null ? null : String(champion).trim() });
  return { ok: true, next: nextSlot(game) };
}

export function undo(series) {
  const game = currentGame(series);
  if (!game || game.actions.length === 0 || game.winner) return { ok: false, reason: "Nothing to undo." };
  game.actions.pop();
  return { ok: true };
}

export function setWinner(series, team) {
  const game = currentGame(series);
  if (!game) return { ok: false, reason: "No game started." };
  if (nextSlot(game)) return { ok: false, reason: "Finish the draft before recording a winner." };
  if (![game.blue, game.red].includes(team)) return { ok: false, reason: "Unknown team." };
  game.winner = team;
  return { ok: true, seriesWinner: seriesWinner(series) };
}

export function wins(series, team) {
  return series.games.filter((g) => g.winner === team).length;
}

export function seriesWinner(series) {
  const need = Math.floor(series.bestOf / 2) + 1;
  for (const t of [series.teamA, series.teamB]) if (wins(series, t) >= need) return t;
  return null;
}

export function picks(game, team) {
  return game.actions.filter((a) => a.kind === "pick" && a.team === team).map((a) => a.champion);
}

/** Planning: which of a team's priority champions are still pickable next game, for them and the opponent. */
export function planStatus(series, team) {
  const opponent = team === series.teamA ? series.teamB : series.teamA;
  const nextIndex = series.games.length; // locks from every game so far
  const mine = lockedFor(series, team, nextIndex);
  const theirs = lockedFor(series, opponent, nextIndex);
  return (series.plans[team] || []).map((c) => ({
    champion: c,
    availableForUs: !mine.has(norm(c)),
    availableForThem: !theirs.has(norm(c)),
    lockedBy: mine.get(norm(c))?.by || null,
  }));
}

/** Markdown summary of the series for coaches. */
export function seriesMarkdown(series) {
  const lines = ["# " + series.teamA + " vs " + series.teamB + " (Bo" + series.bestOf + ", " + series.mode + " fearless)", ""];
  for (const g of series.games) {
    lines.push("## Game " + g.number + " — Blue: " + g.blue + " · Red: " + g.red + (g.winner ? " · Winner: " + g.winner : ""));
    for (const team of [g.blue, g.red]) {
      const bans = g.actions.filter((a) => a.kind === "ban" && a.team === team).map((a) => a.champion || "(skipped)");
      lines.push("- " + team + " picks: " + (picks(g, team).join(", ") || "—") + " | bans: " + (bans.join(", ") || "—"));
    }
    lines.push("");
  }
  const locked = [...lockedFor(series, series.teamA, series.games.length).values()].map((l) => l.champion);
  lines.push("**Locked for next game (" + series.teamA + "):** " + (locked.join(", ") || "none"));
  return lines.join("\n");
}
