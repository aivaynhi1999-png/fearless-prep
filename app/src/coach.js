// Fearless Prep — stage 3 analytics: role pools, champion-pool depth across a fearless series,
// conditional "what if this champion is taken away" lines, head-to-head series, and a next-slot
// recommendation for the live draft board. Pure functions over normalized games, no DOM.
// Every number carries its sample size; nothing here is estimated from outside the dataset.
import { SMALL_SAMPLE, fearlessLockedBefore, inBucket, perspective, tendencyReport } from "./scout.js";
import { nextSlot } from "./draft.js";
import { shrunkRate } from "./prep.js";

export const ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"];
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
const r1 = (x) => Math.round(x * 10) / 10;
const cleanName = (p) => String(p || "").split(" (")[0].trim();

/** Validate the shape of a games list; malformed games are dropped, never guessed. */
export function validateGames(input) {
  const issues = [];
  const list = Array.isArray(input) ? input : input && Array.isArray(input.games) ? input.games : null;
  if (!list) return { ok: false, games: [], issues: ["games.json is not a list of games"] };
  const games = [];
  for (const g of list) {
    const bad = !g || typeof g !== "object" ? "not an object"
      : !g.team1 || !g.team2 ? "missing team"
      : !Array.isArray(g.team1Picks) || g.team1Picks.length !== 5 || !Array.isArray(g.team2Picks) || g.team2Picks.length !== 5 ? "pick count != 5"
      : ![g.team1, g.team2].includes(g.winner) ? "winner missing"
      : !Number.isInteger(g.gameNumber) || g.gameNumber < 1 ? "bad game number" : null;
    if (bad) issues.push((g && g.gameId ? g.gameId : "?") + ": " + bad);
    else games.push(g);
  }
  return { ok: games.length > 0, games, issues };
}

function filteredRows(games, team, opts = {}) {
  let rows = perspective(games, team).filter((r) => inBucket(r.gameNumber, opts.bucket || "all"));
  if (opts.opponent) rows = rows.filter((r) => r.opponent === opts.opponent);
  if (opts.patch) rows = rows.filter((r) => r.patch === opts.patch);
  return rows;
}

// ---------------------------------------------------------------- role pools
/** Champion pool per role for one team; role = position in the pick list (Top, Jungle, Mid, Bot, Support). */
export function rolePools(games, team, opts = {}) {
  const byId = new Map(games.map((g) => [g.gameId, g]));
  const rows = filteredRows(games, team, opts);
  const hasPlayers = rows.some((r) => { const g = byId.get(r.gameId); return g && (g.team1Players || g.team2Players); });
  const roles = ROLES.map((role, i) => {
    const champs = new Map(), players = new Map();
    for (const r of rows) {
      const c = r.picks[i];
      if (c) {
        if (!champs.has(c)) champs.set(c, { champion: c, count: 0, wins: 0 });
        const e = champs.get(c); e.count += 1; if (r.won) e.wins += 1;
      }
      const g = byId.get(r.gameId);
      const list = g ? (g.team1 === team ? g.team1Players : g.team2Players) : null;
      if (list && list[i]) { const p = cleanName(list[i]); players.set(p, (players.get(p) || 0) + 1); }
    }
    const pool = [...champs.values()].map((e) => ({ ...e, pickRate: pct(e.count, rows.length), winRate: pct(e.wins, e.count) }))
      .sort((a, b) => b.count - a.count || b.wins - a.wins || a.champion.localeCompare(b.champion));
    return {
      role, games: rows.length, distinctChampions: pool.length,
      topShare: pool.length ? pct(pool[0].count, rows.length) : 0,
      champions: pool.slice(0, opts.top || 5),
      players: [...players.entries()].map(([player, n]) => ({ player, games: n })).sort((a, b) => b.games - a.games || a.player.localeCompare(b.player)),
    };
  });
  return { team, bucket: opts.bucket || "all", games: rows.length, smallSample: rows.length < SMALL_SAMPLE, hasPlayers, roles,
    source: "Role = position in the Leaguepedia pick list (Top, Jungle, Mid, Bot, Support); player lists use the same order." };
}

// ---------------------------------------------------------------- pool depth across a series
/** How a team's champion usage spreads as a fearless series goes on. */
export function poolDepthByGame(games, team, opts = {}) {
  const rows = filteredRows(games, team, { ...opts, bucket: "all" });
  const perGame = [];
  for (const n of [1, 2, 3, 4, 5]) {
    const sub = rows.filter((r) => r.gameNumber === n);
    const champs = new Set(sub.flatMap((r) => r.picks));
    const wins = sub.filter((r) => r.won).length;
    perGame.push({ gameNumber: n, games: sub.length, wins, winRate: pct(wins, sub.length),
      distinctChampions: champs.size, distinctPerGame: sub.length ? r1(champs.size / sub.length) : 0, smallSample: sub.length < SMALL_SAMPLE });
  }
  const g1Fav = tendencyReport(games, team, { ...opts, bucket: "g1", top: 5 }).picks.map((p) => p.champion);
  let late = 0, favLocked = 0, favTotal = 0;
  for (const r of rows.filter((x) => x.gameNumber >= 3)) {
    late += 1;
    const locked = fearlessLockedBefore(games, r.seriesId, r.gameNumber);
    for (const c of g1Fav) { favTotal += 1; if (locked.has(c)) favLocked += 1; }
  }
  return { team, perGame, lateGames: late, game1Favourites: g1Fav,
    game1FavouritesLockedBeforeLateGames: { locked: favLocked, total: favTotal, rate: pct(favLocked, favTotal) } };
}

// ---------------------------------------------------------------- conditional "what if" lines
/**
 * When champion X is taken away from `team` (banned by either side, picked by the opponent, or locked by fearless),
 * what does the team pick instead, compared with games where X was available?
 */
export function championAvailability(games, team, champion, opts = {}) {
  const rows = filteredRows(games, team, opts);
  // "Denied" = taken away by the other side or by fearless. A ban by the team itself is its own choice,
  // so those games are kept apart and never counted as the opponent denying the champion.
  const unavailable = [], available = [], selfBanned = [];
  for (const r of rows) {
    const locked = r.gameNumber > 1 ? fearlessLockedBefore(games, r.seriesId, r.gameNumber) : new Set();
    const reason = r.picks.includes(champion) ? null
      : r.oppBans.includes(champion) ? "banned by the opponent"
      : r.oppPicks.includes(champion) ? "picked by the opponent"
      : locked.has(champion) ? "locked by fearless"
      : r.bans.includes(champion) ? "banned by " + team + " itself" : null;
    if (reason && reason.endsWith(" itself")) selfBanned.push({ r, reason });
    else if (reason) unavailable.push({ r, reason });
    else available.push({ r, picked: r.picks.includes(champion) });
  }
  const tally = (list) => {
    const m = new Map();
    for (const { r } of list) for (const c of new Set(r.picks)) {
      if (c === champion) continue;
      if (!m.has(c)) m.set(c, { champion: c, count: 0, wins: 0 });
      const e = m.get(c); e.count += 1; if (r.won) e.wins += 1;
    }
    return [...m.values()].map((e) => ({ ...e, rate: pct(e.count, list.length), winRate: pct(e.wins, e.count) }))
      .sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion));
  };
  const reasons = {};
  for (const u of unavailable) reasons[u.reason] = (reasons[u.reason] || 0) + 1;
  const uWins = unavailable.filter((u) => u.r.won).length, aWins = available.filter((a) => a.r.won).length;
  const pickedGames = available.filter((a) => a.picked).length;
  const sWins = selfBanned.filter((u) => u.r.won).length;
  const instead = tally(unavailable).slice(0, 5);
  const lines = [];
  if (!rows.length) lines.push("No games found for " + team + " with these filters.");
  else if (!unavailable.length) lines.push(champion + " was never denied to " + team + " by the opponent or by fearless in these " + rows.length + " games.");
  else {
    lines.push(champion + " was denied to " + team + " by the opponent or by fearless in " + unavailable.length + "/" + rows.length + " games (" + Object.entries(reasons).map(([k, v]) => k + " " + v).join(", ") + ").");
    if (instead.length) lines.push("When " + champion + " was gone, " + team + " picked instead: " + instead.map((p) => p.champion + " " + p.count + "/" + unavailable.length).join(", ") + ".");
    lines.push(team + " won " + uWins + "/" + unavailable.length + " (" + pct(uWins, unavailable.length) + "%) when " + champion + " was denied, vs " + aWins + "/" + available.length + " (" + pct(aWins, available.length) + "%) when it was available (picked in " + pickedGames + " of them).");
  }
  if (selfBanned.length) lines.push(team + " banned " + champion + " itself in " + selfBanned.length + " games (won " + sWins + "); those games are not counted as denied.");
  const warnings = [];
  if (unavailable.length && unavailable.length < SMALL_SAMPLE) warnings.push("Small sample: only " + unavailable.length + " games without " + champion + " available.");
  if (available.length && available.length < SMALL_SAMPLE) warnings.push("Small sample: only " + available.length + " games with " + champion + " available.");
  return {
    team, champion, games: rows.length,
    picked: { games: pickedGames, rate: pct(pickedGames, rows.length) },
    unavailable: { games: unavailable.length, wins: uWins, winRate: pct(uWins, unavailable.length), reasons, instead },
    available: { games: available.length, wins: aWins, winRate: pct(aWins, available.length) },
    selfBanned: { games: selfBanned.length, wins: sWins },
    lines, warnings,
  };
}

/** Champions worth testing in the "what if" view: most-picked and most-banned-against champions. */
export function whatIfCandidates(games, team, opts = {}) {
  const rep = tendencyReport(games, team, { ...opts, top: 100 });
  const seen = new Set(); const out = [];
  for (const p of [...rep.picks.slice(0, 8), ...rep.bansAgainst.slice(0, 5)]) {
    if (!seen.has(p.champion)) { seen.add(p.champion); out.push(p.champion); }
  }
  return out;
}

// ---------------------------------------------------------------- head-to-head
/** Series of one team (optionally only against one opponent), newest first, with game-by-game picks and fearless locks. */
export function headToHeadSeries(games, team, opponent = null) {
  const map = new Map();
  for (const g of games) {
    const ts = [g.team1, g.team2];
    if (!ts.includes(team)) continue;
    if (opponent && !ts.includes(opponent)) continue;
    if (!map.has(g.seriesId)) map.set(g.seriesId, []);
    map.get(g.seriesId).push(g);
  }
  const series = [...map.entries()].map(([seriesId, list]) => {
    const gs = [...list].sort((a, b) => a.gameNumber - b.gameNumber);
    const opp = gs[0].team1 === team ? gs[0].team2 : gs[0].team1;
    const score = { team: gs.filter((g) => g.winner === team).length, opponent: gs.filter((g) => g.winner === opp).length };
    return {
      seriesId, event: gs[0].event, date: gs[0].date.slice(0, 10), opponent: opp, score,
      winner: score.team > score.opponent ? team : opp,
      games: gs.map((g) => ({
        gameNumber: g.gameNumber, blue: g.blueTeam || g.team1, winner: g.winner,
        teamPicks: g.team1 === team ? g.team1Picks : g.team2Picks,
        opponentPicks: g.team1 === team ? g.team2Picks : g.team1Picks,
        lockedBefore: [...fearlessLockedBefore(games, seriesId, g.gameNumber)].sort(),
      })),
    };
  }).sort((a, b) => b.date.localeCompare(a.date) || a.seriesId.localeCompare(b.seriesId));
  const won = series.filter((s) => s.winner === team).length;
  return { team, opponent, series, seriesWon: won, seriesLost: series.length - won,
    gamesWon: series.reduce((a, s) => a + s.score.team, 0), gamesLost: series.reduce((a, s) => a + s.score.opponent, 0) };
}

// ---------------------------------------------------------------- live board recommendation
/**
 * Recommendation for the next slot on the live draft board, from the acting team's point of view.
 * Ban slot  -> champions the other team picks often and wins with (pick rate x shrunk win rate), at this series stage.
 * Pick slot -> champions the acting team picks often and wins with at this series stage.
 * Removes champions already used in this game and champions locked by fearless.
 */
export function recommendNext(games, series, opts = {}) {
  const g = series.games[series.games.length - 1];
  if (!g) return { ok: false, reason: "Start a game to get recommendations." };
  const slot = nextSlot(g);
  if (!slot) return { ok: false, reason: "The draft for this game is complete." };
  const acting = slot.team;
  const other = acting === g.blue ? g.red : g.blue;
  const target = slot.kind === "ban" ? other : acting;
  const known = new Set(games.flatMap((x) => [x.team1, x.team2]));
  if (!known.has(target)) return { ok: false, reason: target + " is not in the dataset, so there is no history to recommend from.", slot };
  const used = new Set(g.actions.filter((a) => a.champion).map((a) => a.champion.toLowerCase()));
  const locked = new Set();
  if (series.mode !== "off") {
    for (const prev of series.games.slice(0, -1)) for (const a of prev.actions) {
      if (a.kind === "pick" && a.champion && (series.mode === "hard" || slot.kind === "ban" || a.team === acting)) locked.add(a.champion.toLowerCase());
    }
  }
  const bucket = g.number >= 3 ? "g3plus" : g.number === 2 ? "g2" : "g1";
  let rep = tendencyReport(games, target, { bucket, top: 100 });
  let basis = "Game " + (bucket === "g3plus" ? "3+" : g.number) + " history of " + target;
  if (rep.sample.games < SMALL_SAMPLE) { rep = tendencyReport(games, target, { top: 100 }); basis = "all games of " + target + " (few games at this series stage)"; }
  const score = (p) => r1(p.pickRate * shrunkRate(p.wins, p.count));
  const list = rep.picks
    .filter((p) => !used.has(p.champion.toLowerCase()) && !locked.has(p.champion.toLowerCase()))
    .map((p) => ({ champion: p.champion, count: p.count, wins: p.wins, winRate: p.winRate, pickRate: p.pickRate, score: score(p),
      evidence: target + " picked " + p.champion + " in " + p.count + "/" + rep.sample.games + " games (" + p.pickRate + "%); won " + p.wins + "/" + p.count + "." }))
    .sort((a, b) => b.score - a.score || a.champion.localeCompare(b.champion)).slice(0, opts.top || 5);
  return { ok: true, slot, acting, kind: slot.kind, target, basis, sample: rep.sample.games, smallSample: rep.sample.games < SMALL_SAMPLE,
    title: slot.kind === "ban" ? "Ban ideas for " + acting + " against " + other : "Pick ideas for " + acting,
    recommendations: list };
}

// ---------------------------------------------------------------- overview
/** Dataset-wide overview numbers for the landing view (computed from the loaded games). */
export function datasetOverview(games) {
  const series = new Map();
  for (const g of games) { if (!series.has(g.seriesId)) series.set(g.seriesId, []); series.get(g.seriesId).push(g); }
  const lengths = {};
  for (const gs of series.values()) lengths[gs.length] = (lengths[gs.length] || 0) + 1;
  let blueWins = 0;
  for (const g of games) if (g.winner === (g.blueTeam || g.team1)) blueWins += 1;
  const champs = new Set(games.flatMap((g) => [...g.team1Picks, ...g.team2Picks, ...(g.team1Bans || []), ...(g.team2Bans || [])]));
  const dates = games.map((g) => g.date).sort();
  const byStage = ["g1", "g2", "g3plus"].map((b) => {
    const sub = games.filter((g) => inBucket(g.gameNumber, b));
    return { bucket: b, games: sub.length, distinctChampionsPicked: new Set(sub.flatMap((g) => [...g.team1Picks, ...g.team2Picks])).size };
  });
  const wentLate = [...series.values()].filter((gs) => gs.length >= 3).length;
  return {
    games: games.length, series: series.size, teams: new Set(games.flatMap((g) => [g.team1, g.team2])).size,
    events: [...new Set(games.map((g) => g.event))], champions: champs.size,
    patches: [...new Set(games.map((g) => g.patch))].sort(),
    dateRange: dates.length ? [dates[0].slice(0, 10), dates[dates.length - 1].slice(0, 10)] : null,
    seriesLengths: lengths, seriesReachingGame3: wentLate, seriesReachingGame3Rate: pct(wentLate, series.size),
    blueSideWins: blueWins, blueSideWinRate: pct(blueWins, games.length), byStage,
  };
}

// ---------------------------------------------------------------- pre-match brief
import { buildScoutReport, reportMarkdown } from "./prep.js";

/**
 * One-page pre-match coaching brief: our team vs the opponent, with role pools, pool depth,
 * "what if" lines for the opponent's most-contested champions, and the head-to-head record.
 */
export function buildBrief(games, ourTeam, opponent, opts = {}) {
  const locked = new Set(opts.locked || []);
  const base = buildScoutReport(games, opponent, { opponent: opts.onlyHeadToHead ? ourTeam : null, patch: opts.patch || null, locked,
    counterFor: ourTeam !== opponent ? ourTeam : null, seriesMarkdown: opts.seriesMarkdown || null, winProbability: opts.winProbability || null });
  const filter = { opponent: opts.onlyHeadToHead ? ourTeam : null, patch: opts.patch || null };
  const contested = whatIfCandidates(games, opponent, filter).slice(0, 3);
  return {
    ...base,
    brief: {
      ourTeam, opponent,
      opponentRoles: rolePools(games, opponent, filter),
      ourRoles: ourTeam !== opponent ? rolePools(games, ourTeam, { patch: opts.patch || null }) : null,
      opponentPoolDepth: poolDepthByGame(games, opponent, filter),
      whatIf: contested.map((c) => championAvailability(games, opponent, c, filter)),
      headToHead: ourTeam !== opponent ? headToHeadSeries(games, ourTeam, opponent) : null,
    },
  };
}

const fmtRole = (rp) => rp.roles.map((r) => "- **" + r.role + "**" + (r.players.length ? " (" + r.players.map((p) => p.player + " " + p.games).join(", ") + ")" : "")
  + ": " + (r.champions.map((c) => c.champion + " " + c.count + "/" + r.games + " (win " + c.winRate + "%)").join(", ") || "—") + " · " + r.distinctChampions + " distinct champions").join("\n");

export function briefMarkdown(d) {
  const b = d.brief;
  const L = [b.ourTeam === b.opponent ? "# Self-scouting brief: " + b.opponent : "# Pre-match brief: " + b.ourTeam + " vs " + b.opponent, ""];
  L.push(reportMarkdown(d).replace(/^# Fearless Prep scouting report: /, "## Opponent scouting: "), "");
  L.push("## Opponent champion pool by role (" + b.opponentRoles.games + " games)", fmtRole(b.opponentRoles), "");
  if (b.ourRoles) L.push("## Our champion pool by role — " + b.ourTeam + " (" + b.ourRoles.games + " games)", fmtRole(b.ourRoles), "");
  const pd = b.opponentPoolDepth;
  L.push("## Fearless pool pressure on " + b.opponent);
  L.push("- " + b.opponent + " Game 1 favourites: " + (pd.game1Favourites.join(", ") || "—"));
  L.push("- Before its " + pd.lateGames + " Game 3+ games, " + pd.game1FavouritesLockedBeforeLateGames.locked + "/" + pd.game1FavouritesLockedBeforeLateGames.total + " of those favourite slots were already locked by fearless (" + pd.game1FavouritesLockedBeforeLateGames.rate + "%).", "");
  if (b.whatIf.length) {
    L.push("## What if a key champion is denied to " + b.opponent + "?");
    for (const w of b.whatIf) { for (const s of w.lines) L.push("- " + s); for (const s of w.warnings) L.push("  - Warning: " + s); }
    L.push("");
  }
  if (b.headToHead) {
    const h = b.headToHead;
    L.push("## Head-to-head: " + b.ourTeam + " vs " + b.opponent);
    L.push("- Series " + h.seriesWon + "–" + h.seriesLost + " · games " + h.gamesWon + "–" + h.gamesLost);
    for (const s of h.series) L.push("- " + s.date + " · " + s.event + ": " + b.ourTeam + " " + s.score.team + "–" + s.score.opponent + " " + b.opponent + " (" + s.games.length + " games)");
    L.push("");
  }
  return L.join("\n");
}
