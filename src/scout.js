// Fearless Prep scouting analytics. Pure functions over normalized games (data/processed/games.json).
// Every rate is returned with its sample size so coaches can judge how strong a pattern is.

export const SMALL_SAMPLE = 10;
export const BUCKETS = { all: "All games", g1: "Game 1", g2: "Game 2", g3plus: "Game 3+" };

export function inBucket(gameNumber, bucket) {
  if (bucket === "g1") return gameNumber === 1;
  if (bucket === "g2") return gameNumber === 2;
  if (bucket === "g3plus") return gameNumber >= 3;
  return true;
}

const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);

/** One row per game from the point of view of `team`: its picks/bans, opponent picks/bans, result. */
export function perspective(games, team) {
  const out = [];
  for (const g of games) {
    const isT1 = g.team1 === team, isT2 = g.team2 === team;
    if (!isT1 && !isT2) continue;
    out.push({
      gameId: g.gameId, seriesId: g.seriesId, gameNumber: g.gameNumber, patch: g.patch, date: g.date,
      opponent: isT1 ? g.team2 : g.team1,
      picks: isT1 ? g.team1Picks : g.team2Picks,
      bans: isT1 ? g.team1Bans : g.team2Bans,
      oppPicks: isT1 ? g.team2Picks : g.team1Picks,
      oppBans: isT1 ? g.team2Bans : g.team1Bans,
      won: g.winner === team,
      // Exact side from Leaguepedia MatchScheduleGame Blue/Red (joined in build_dataset.py).
      side: g.blueTeam ? ((g.blueTeam === team) ? "blue" : "red") : (isT1 ? "blue" : "red"),
    });
  }
  return out;
}

/** Champions picked in earlier games of the same series (hard fearless locks for both teams). */
export function fearlessLockedBefore(games, seriesId, gameNumber) {
  const locked = new Set();
  for (const g of games) {
    if (g.seriesId === seriesId && g.gameNumber < gameNumber) {
      for (const c of [...g.team1Picks, ...g.team2Picks]) locked.add(c);
    }
  }
  return locked;
}

function tally(rows, field) {
  const m = new Map();
  for (const r of rows) {
    for (const c of new Set(r[field])) {
      if (!m.has(c)) m.set(c, { champion: c, count: 0, wins: 0 });
      const e = m.get(c);
      e.count += 1;
      if (r.won) e.wins += 1;
    }
  }
  return m;
}

/**
 * Tendency report for one team.
 * :param opts: {bucket, opponent, patch, top}
 */
export function tendencyReport(games, team, opts = {}) {
  const bucket = opts.bucket || "all";
  let rows = perspective(games, team).filter((r) => inBucket(r.gameNumber, bucket));
  if (opts.opponent) rows = rows.filter((r) => r.opponent === opts.opponent);
  if (opts.patch) rows = rows.filter((r) => r.patch === opts.patch);
  const n = rows.length;
  const top = opts.top || 10;
  const wins = rows.filter((r) => r.won).length;

  const picks = [...tally(rows, "picks").values()]
    .map((e) => ({ ...e, pickRate: pct(e.count, n), winRate: pct(e.wins, e.count) }))
    .sort((a, b) => b.count - a.count || b.wins - a.wins || a.champion.localeCompare(b.champion)).slice(0, top);
  const bansBy = [...tally(rows, "bans").values()]
    .map((e) => ({ champion: e.champion, count: e.count, banRate: pct(e.count, n) }))
    .sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion)).slice(0, top);
  // Champions the opponent chose to ban against this team = what rivals fear from this team.
  const bansAgainst = [...tally(rows, "oppBans").values()]
    .map((e) => ({ champion: e.champion, count: e.count, banRate: pct(e.count, n) }))
    .sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion)).slice(0, top);

  // Presence = picked by the team or banned by either side (champion removed from the draft around this team).
  const presence = new Map();
  for (const r of rows) {
    for (const c of new Set([...r.picks, ...r.bans, ...r.oppBans])) presence.set(c, (presence.get(c) || 0) + 1);
  }
  const presenceTop = [...presence.entries()].map(([champion, count]) => ({ champion, count, presenceRate: pct(count, n) }))
    .sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion)).slice(0, top);

  return {
    team, bucket, opponent: opts.opponent || null, patch: opts.patch || null,
    sample: { games: n, series: new Set(rows.map((r) => r.seriesId)).size, wins, winRate: pct(wins, n) },
    picks, bansBy, bansAgainst, presence: presenceTop,
  };
}

/** Side-by-side: how a team's most-picked champions change from Game 1 to Game 2 to Game 3+. */
export function fearlessShift(games, team, opts = {}) {
  const out = {};
  for (const b of ["g1", "g2", "g3plus"]) out[b] = tendencyReport(games, team, { ...opts, bucket: b, top: opts.top || 8 });
  const g1 = new Set(out.g1.picks.slice(0, 5).map((p) => p.champion));
  out.lateOnlyPicks = out.g3plus.picks.filter((p) => !g1.has(p.champion)).map((p) => p.champion);
  return out;
}

/**
 * Data-backed ban ideas against `team` for a given game of a fearless series.
 * Score = how often the team picks the champion (pick rate) x its win rate with it,
 * ignoring champions already locked by fearless. Always shows the evidence.
 */
export function banSuggestions(games, team, opts = {}) {
  const locked = opts.locked || new Set();
  const rep = tendencyReport(games, team, { ...opts, top: 100 });
  const n = rep.sample.games;
  return rep.picks
    .filter((p) => !locked.has(p.champion))
    .map((p) => ({
      champion: p.champion,
      priority: Math.round(p.pickRate * (p.winRate / 100) * 10) / 10,
      evidence: team + " picked " + p.champion + " in " + p.count + "/" + n + " games (" + p.pickRate + "%) and won " + p.wins + "/" + p.count + " (" + p.winRate + "%).",
    }))
    .sort((a, b) => b.priority - a.priority || a.champion.localeCompare(b.champion))
    .slice(0, opts.top || 5);
}

/** Plain-language insights a coach can read without technical knowledge. */
export function insightSentences(games, team, opts = {}) {
  const lines = [];
  const all = tendencyReport(games, team, { ...opts, bucket: "all", top: 3 });
  if (!all.sample.games) return ["No games found for " + team + " with these filters."];
  if (all.sample.games < SMALL_SAMPLE) lines.push("Small sample: only " + all.sample.games + " games match these filters. Treat the patterns below as hints, not tendencies.");
  for (const p of all.picks.slice(0, 3)) {
    lines.push(team + " picked " + p.champion + " in " + p.count + " of " + all.sample.games + " games (" + p.pickRate + "%); win rate with it " + p.winRate + "%.");
  }
  const shift = fearlessShift(games, team, opts);
  if (shift.g3plus.sample.games >= SMALL_SAMPLE && shift.g1.sample.games >= SMALL_SAMPLE && shift.lateOnlyPicks.length) {
    lines.push("In Game 3+ (fearless pool shrunk, " + shift.g3plus.sample.games + " games), " + team + " leaned on " + shift.lateOnlyPicks.slice(0, 3).join(", ") + ", which are not among its top Game 1 picks.");
  }
  if (all.bansAgainst[0]) {
    const b = all.bansAgainst[0];
    lines.push("Opponents banned " + b.champion + " against " + team + " in " + b.count + "/" + all.sample.games + " games (" + b.banRate + "%): the champion rivals fear most from them.");
  }
  return lines;
}
