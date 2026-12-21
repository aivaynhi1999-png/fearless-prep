
// Fearless Prep — stage 2 features: blue/red side split, in-draft win-probability estimate,
// Game 3+ counter-strategy, and one-click report export. Pure functions, no DOM.
import { SMALL_SAMPLE, banSuggestions, fearlessShift, inBucket, insightSentences, perspective, tendencyReport } from "./scout.js";

const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
const r1 = (x) => Math.round(x * 10) / 10;
const clamp = (p, lo = 0.02, hi = 0.98) => Math.min(hi, Math.max(lo, p));
const logit = (p) => Math.log(clamp(p) / (1 - clamp(p)));
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const PRIOR_GAMES = 4; // shrinkage strength: a rate counts as fully reliable only with many games

/** Shrink a win rate toward a prior; small samples move less. Returns a probability 0..1. */
export function shrunkRate(wins, n, prior = 0.5, k = PRIOR_GAMES) {
  return (wins + k * prior) / (n + k);
}

export function confidenceLabel(n) {
  if (n >= 30) return "good";
  if (n >= SMALL_SAMPLE) return "moderate";
  if (n > 0) return "low";
  return "none";
}

// ---------------------------------------------------------------- side split
function topCounts(rows, field, k) {
  const m = new Map();
  for (const row of rows) for (const c of new Set(row[field])) m.set(c, (m.get(c) || 0) + 1);
  return [...m.entries()].map(([champion, count]) => ({ champion, count, rate: pct(count, rows.length) }))
    .sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion)).slice(0, k);
}

function sideSummary(rows, team) {
  const n = rows.length;
  const wins = rows.filter((r) => r.won).length;
  const pickWins = new Map();
  for (const row of rows) for (const c of new Set(row.picks)) {
    if (!pickWins.has(c)) pickWins.set(c, { champion: c, count: 0, wins: 0 });
    const e = pickWins.get(c); e.count += 1; if (row.won) e.wins += 1;
  }
  const picks = [...pickWins.values()].map((e) => ({ ...e, pickRate: pct(e.count, n), winRate: pct(e.wins, e.count) }))
    .sort((a, b) => b.count - a.count || b.wins - a.wins || a.champion.localeCompare(b.champion)).slice(0, 6);
  return {
    team, games: n, wins, winRate: pct(wins, n), smallSample: n < SMALL_SAMPLE,
    picks, bansBy: topCounts(rows, "bans", 5), bansAgainst: topCounts(rows, "oppBans", 5),
  };
}

/** Blue vs red side split for one team, honouring opponent/patch/bucket filters. */
export function sideSplit(games, team, opts = {}) {
  let rows = perspective(games, team).filter((r) => inBucket(r.gameNumber, opts.bucket || "all"));
  if (opts.opponent) rows = rows.filter((r) => r.opponent === opts.opponent);
  if (opts.patch) rows = rows.filter((r) => r.patch === opts.patch);
  const blue = sideSummary(rows.filter((r) => r.side === "blue"), team);
  const red = sideSummary(rows.filter((r) => r.side === "red"), team);
  const notes = [];
  if (blue.games && red.games) {
    const diff = r1(blue.winRate - red.winRate);
    if (blue.smallSample || red.smallSample) notes.push("Small sample on at least one side (blue " + blue.games + ", red " + red.games + " games): side differences are hints only.");
    else if (Math.abs(diff) >= 10) notes.push(team + " wins " + Math.abs(diff) + " percentage points " + (diff > 0 ? "more on blue" : "more on red") + " side (" + blue.winRate + "% blue vs " + red.winRate + "% red).");
    else notes.push(team + " performs similarly on both sides (" + blue.winRate + "% blue vs " + red.winRate + "% red).");
    const bp = new Set(blue.picks.slice(0, 5).map((p) => p.champion));
    const redOnly = red.picks.slice(0, 5).filter((p) => !bp.has(p.champion)).map((p) => p.champion);
    if (redOnly.length) notes.push("Among the top red-side picks but not the top blue-side picks: " + redOnly.join(", ") + ".");
    const rp = new Set(red.picks.slice(0, 5).map((p) => p.champion));
    const blueOnly = blue.picks.slice(0, 5).filter((p) => !rp.has(p.champion)).map((p) => p.champion);
    if (blueOnly.length) notes.push("Among the top blue-side picks but not the top red-side picks: " + blueOnly.join(", ") + ".");
  }
  return { team, blue, red, notes, sideSource: games.some((g) => g.blueTeam) ? "Leaguepedia MatchScheduleGame Blue/Red (exact, joined by GameId)" : "convention Team1 = Blue" };
}

// ---------------------------------------------------------------- win probability
function teamRecord(games, team, filter = () => true) {
  const rows = perspective(games, team).filter(filter);
  return { wins: rows.filter((r) => r.won).length, n: rows.length };
}

/** Win rate of a team when it picked this champion; falls back to the champion across all teams when the team sample is < 3. */
function championEvidence(games, team, champion) {
  const rows = perspective(games, team).filter((r) => r.picks.includes(champion));
  if (rows.length >= 3) return { scope: team, wins: rows.filter((r) => r.won).length, n: rows.length };
  let wins = 0, n = 0;
  for (const g of games) {
    for (const [picks, t] of [[g.team1Picks, g.team1], [g.team2Picks, g.team2]]) {
      if (picks.includes(champion)) { n += 1; if (g.winner === t) wins += 1; }
    }
  }
  return { scope: "all teams" + (rows.length ? " (" + team + " only " + rows.length + ")" : ""), wins, n };
}

export const WEIGHTS = { team: 0.6, bucket: 0.3, headToHead: 0.3, champion: 0.35 };

/**
 * Transparent in-draft win estimate for the current game of the live board.
 * logit(P(blue wins)) = logit(blue-side base rate)
 *   + w_team * (logit(shrunk blue-team win rate) - logit(shrunk red-team win rate))
 *   + w_bucket * same comparison restricted to this series stage (Game 1 / 2 / 3+)
 *   + w_h2h * same comparison restricted to games between these two teams
 *   + w_champ * average over drafted picks of +/- logit(shrunk win rate of the picking team with that champion)
 * :param draft: { blue, red, bluePicks, redPicks, gameNumber }
 */
export function draftWinProbability(games, draft) {
  const gameNumber = draft.gameNumber || 1;
  const bucket = gameNumber >= 3 ? "g3plus" : gameNumber === 2 ? "g2" : "g1";
  let blueSideWins = 0;
  for (const g of games) if (g.winner === (g.blueTeam || g.team1)) blueSideWins += 1;
  const base = games.length ? blueSideWins / games.length : 0.5;

  const factors = [];
  let x = logit(base);
  factors.push({ factor: "Blue-side base rate", detail: "Blue side won " + blueSideWins + "/" + games.length + " games in the dataset (" + pct(blueSideWins, games.length) + "%).", n: games.length, contribution: 0 });

  const add = (name, blueRec, redRec, w, label) => {
    const pb = shrunkRate(blueRec.wins, blueRec.n), pr = shrunkRate(redRec.wins, redRec.n);
    const c = w * (logit(pb) - logit(pr));
    x += c;
    const n = Math.min(blueRec.n, redRec.n);
    factors.push({ factor: name, n, contribution: Math.round(c * 1000) / 1000,
      detail: draft.blue + " " + label + ": " + blueRec.wins + "/" + blueRec.n + " · " + draft.red + " " + label + ": " + redRec.wins + "/" + redRec.n + (n < SMALL_SAMPLE ? " (small sample)" : "") });
  };
  add("Team strength", teamRecord(games, draft.blue), teamRecord(games, draft.red), WEIGHTS.team, "overall");
  add("Series-stage record (Game " + (bucket === "g3plus" ? "3+" : gameNumber) + ")",
    teamRecord(games, draft.blue, (r) => inBucket(r.gameNumber, bucket)), teamRecord(games, draft.red, (r) => inBucket(r.gameNumber, bucket)), WEIGHTS.bucket, "at this stage");
  add("Head-to-head", teamRecord(games, draft.blue, (r) => r.opponent === draft.red), teamRecord(games, draft.red, (r) => r.opponent === draft.blue), WEIGHTS.headToHead, "vs this opponent");

  const champ = [];
  let sum = 0, cnt = 0, minN = Infinity;
  for (const [side, team, picks] of [["blue", draft.blue, draft.bluePicks || []], ["red", draft.red, draft.redPicks || []]]) {
    for (const c of picks) {
      const e = championEvidence(games, team, c);
      const p = shrunkRate(e.wins, e.n);
      sum += logit(p) * (side === "blue" ? 1 : -1); cnt += 1; minN = Math.min(minN, e.n);
      champ.push({ side, team, champion: c, wins: e.wins, n: e.n, scope: e.scope, shrunkWinRate: r1(p * 100) });
    }
  }
  if (cnt) {
    const c = WEIGHTS.champion * (sum / cnt);
    x += c;
    factors.push({ factor: "Champions drafted so far", n: minN, contribution: Math.round(c * 1000) / 1000,
      detail: cnt + " pick(s) weighed by the shrunk win rate of the team that picked them" + (minN < SMALL_SAMPLE ? " (some picks have small samples)" : "") + "." });
  } else {
    factors.push({ factor: "Champions drafted so far", n: 0, contribution: 0, detail: "No picks yet." });
  }

  const pBlue = sigmoid(x);
  const teamN = Math.min(teamRecord(games, draft.blue).n, teamRecord(games, draft.red).n);
  const bucketN = Math.min(teamRecord(games, draft.blue, (r) => inBucket(r.gameNumber, bucket)).n, teamRecord(games, draft.red, (r) => inBucket(r.gameNumber, bucket)).n);
  const warnings = [];
  if (teamN < SMALL_SAMPLE) warnings.push("Small sample: one of the teams has only " + teamN + " games in the dataset.");
  if (bucketN < SMALL_SAMPLE) warnings.push("Small sample: only " + bucketN + " games for one team at this series stage.");
  if (cnt < 10) warnings.push("Draft not finished: " + cnt + "/10 picks made, so the estimate leans on team history.");
  return {
    blue: draft.blue, red: draft.red, gameNumber,
    blueWinPct: r1(pBlue * 100), redWinPct: r1((1 - pBlue) * 100),
    confidence: confidenceLabel(Math.min(teamN, bucketN)),
    factors, champions: champ, warnings,
    method: "Log-odds model: blue-side base rate + team strength + series-stage record + head-to-head + drafted champions; every rate shrunk toward 50% with " + PRIOR_GAMES + " prior games. Fixed weights " + JSON.stringify(WEIGHTS) + ". A coaching aid, not a guarantee.",
  };
}

// ---------------------------------------------------------------- Game 3+ counter-strategy
/**
 * Recommendations for our team against an opponent in Game 3+, after fearless locks apply.
 * :param opts: { opponent, locked: Set|array, patch }
 */
export function counterStrategyGame3Plus(games, team, opts = {}) {
  const opponent = opts.opponent;
  if (!opponent || opponent === team) return { ok: false, reason: "Choose a different opponent to get the Game 3+ counter-strategy." };
  const locked = new Set(opts.locked || []);
  const late = { bucket: "g3plus", patch: opts.patch };
  const oppLate = tendencyReport(games, opponent, { ...late, top: 100 });
  const oppAll = tendencyReport(games, opponent, { patch: opts.patch, top: 100 });
  const ourLate = tendencyReport(games, team, { ...late, top: 100 });

  const bans = banSuggestions(games, opponent, { ...late, locked, top: 5 });
  const lockedOppPicks = oppLate.picks.filter((p) => locked.has(p.champion)).map((p) => ({ champion: p.champion, count: p.count }));

  const allRate = new Map(oppAll.picks.map((p) => [p.champion, p.pickRate]));
  const rising = oppLate.picks.filter((p) => !locked.has(p.champion) && p.count >= 2)
    .map((p) => ({ champion: p.champion, lateRate: p.pickRate, allRate: allRate.get(p.champion) || 0, count: p.count, winRate: p.winRate }))
    .filter((p) => p.lateRate > p.allRate)
    .sort((a, b) => (b.lateRate - b.allRate) - (a.lateRate - a.allRate) || a.champion.localeCompare(b.champion)).slice(0, 5);

  const score = (p) => r1(p.pickRate * shrunkRate(p.wins, p.count));
  let picks = ourLate.picks.filter((p) => !locked.has(p.champion))
    .map((p) => ({ champion: p.champion, count: p.count, wins: p.wins, winRate: p.winRate, score: score(p) }))
    .sort((a, b) => b.score - a.score || a.champion.localeCompare(b.champion)).slice(0, 6);
  let pickBasis = "Game 3+ history of " + team;
  if (picks.length < 3) {
    const ourAll = tendencyReport(games, team, { patch: opts.patch, top: 100 });
    const seen = new Set(picks.map((p) => p.champion));
    picks = [...picks, ...ourAll.picks.filter((p) => !locked.has(p.champion) && !seen.has(p.champion))
      .map((p) => ({ champion: p.champion, count: p.count, wins: p.wins, winRate: p.winRate, score: score(p), fromAllGames: true }))]
      .sort((a, b) => b.score - a.score).slice(0, 6);
    pickBasis += " + all games (few Game 3+ picks left)";
  }
  // Champions rivals ban against us in Game 3+: our threats worth protecting / picking early.
  const protect = ourLate.bansAgainst.filter((b) => !locked.has(b.champion)).slice(0, 3);

  const warnings = [];
  if (oppLate.sample.games < SMALL_SAMPLE) warnings.push("Small sample: " + opponent + " has only " + oppLate.sample.games + " Game 3+ games.");
  if (ourLate.sample.games < SMALL_SAMPLE) warnings.push("Small sample: " + team + " has only " + ourLate.sample.games + " Game 3+ games.");

  const lines = [];
  lines.push("Game 3+ plan: " + team + " vs " + opponent + " · " + locked.size + " champion(s) locked by fearless.");
  if (bans.length) lines.push("Ban priorities vs " + opponent + ": " + bans.map((b) => b.champion).join(", ") + ".");
  if (lockedOppPicks.length) lines.push("Already locked by fearless, so no ban needed: " + lockedOppPicks.map((p) => p.champion + " (" + p.count + " late pick" + (p.count === 1 ? "" : "s") + ")").join(", ") + ".");
  if (rising.length) lines.push(opponent + " picks more often in Game 3+ than overall: " + rising.map((p) => p.champion + " (" + p.lateRate + "% vs " + p.allRate + "%)").join(", ") + ".");
  if (picks.length) lines.push("Pick priorities for " + team + " (" + pickBasis + "): " + picks.map((p) => p.champion).join(", ") + ".");
  if (protect.length) lines.push("Rivals often ban these against " + team + " in Game 3+: " + protect.map((p) => p.champion + " " + p.count).join(", ") + ".");
  return {
    ok: true, team, opponent, locked: [...locked].sort(),
    samples: { opponentLate: oppLate.sample, ourLate: ourLate.sample },
    bans, lockedOpponentPicks: lockedOppPicks, risingOpponentPicks: rising, picks, pickBasis, protect, warnings, lines,
  };
}

// ---------------------------------------------------------------- export
/** Full scouting report as structured data (JSON export); reportMarkdown renders it. */
export function buildScoutReport(games, team, opts = {}) {
  const filters = { opponent: opts.opponent || null, patch: opts.patch || null };
  const locked = new Set(opts.locked || []);
  const data = {
    tool: "Fearless Prep",
    team, filters,
    sample: tendencyReport(games, team, filters).sample,
    insights: insightSentences(games, team, filters),
    buckets: Object.fromEntries(["g1", "g2", "g3plus"].map((b) => { const r = tendencyReport(games, team, { ...filters, bucket: b, top: 6 }); return [b, { sample: r.sample, picks: r.picks, bansBy: r.bansBy }]; })),
    lateOnlyPicks: fearlessShift(games, team, filters).lateOnlyPicks,
    banIdeas: { all: banSuggestions(games, team, filters), game3plus: banSuggestions(games, team, { ...filters, bucket: "g3plus", locked }) },
    sideSplit: sideSplit(games, team, filters),
    fearlessLocked: [...locked].sort(),
    dataset: { games: games.length, series: new Set(games.map((g) => g.seriesId)).size },
  };
  if (opts.counterFor && opts.counterFor !== team) data.counterStrategy = counterStrategyGame3Plus(games, opts.counterFor, { opponent: team, locked, patch: filters.patch });
  if (opts.winProbability) data.winProbability = opts.winProbability;
  if (opts.seriesMarkdown) data.liveSeriesMarkdown = opts.seriesMarkdown;
  return data;
}

export function reportMarkdown(d) {
  const L = [];
  L.push("# Fearless Prep scouting report: " + d.team + (d.filters.opponent ? " vs " + d.filters.opponent : "") + (d.filters.patch ? " (patch " + d.filters.patch + ")" : ""), "");
  L.push("Sample: " + d.sample.games + " games in " + d.sample.series + " series · wins " + d.sample.wins + " (" + d.sample.winRate + "%)" + (d.sample.games < SMALL_SAMPLE ? " · **small sample (<" + SMALL_SAMPLE + ")**" : ""));
  L.push("Dataset: " + d.dataset.games + " games, " + d.dataset.series + " series (Leaguepedia).", "");
  L.push("## Key insights"); for (const s of d.insights) L.push("- " + s); L.push("");
  for (const [b, label] of [["g1", "Game 1"], ["g2", "Game 2"], ["g3plus", "Game 3+"]]) {
    const r = d.buckets[b];
    L.push("## " + label + " — " + r.sample.games + " games, win rate " + r.sample.winRate + "%");
    L.push("- Most picked: " + (r.picks.map((p) => p.champion + " " + p.count + "/" + r.sample.games + " (win " + p.winRate + "%)").join(", ") || "—"));
    L.push("- Banned by " + d.team + ": " + (r.bansBy.map((p) => p.champion + " " + p.count).join(", ") || "—"), "");
  }
  L.push("## Blue vs red side");
  for (const [k, s] of [["Blue", d.sideSplit.blue], ["Red", d.sideSplit.red]]) {
    L.push("- **" + k + " side:** " + s.games + " games, " + s.wins + " wins (" + s.winRate + "%)" + (s.smallSample ? " · small sample" : "") + " · picks: " + (s.picks.map((p) => p.champion + " " + p.count).join(", ") || "—") + " · bans: " + (s.bansBy.map((p) => p.champion + " " + p.count).join(", ") || "—"));
  }
  for (const n of d.sideSplit.notes) L.push("- " + n);
  L.push("- Side data: " + d.sideSplit.sideSource, "");
  L.push("## Ban ideas");
  L.push("- All games: " + (d.banIdeas.all.map((b) => b.champion).join(", ") || "—"));
  L.push("- Game 3+ (fearless locks applied): " + (d.banIdeas.game3plus.map((b) => b.champion).join(", ") || "—"), "");
  if (d.counterStrategy && d.counterStrategy.ok) { L.push("## Game 3+ counter-strategy"); for (const s of d.counterStrategy.lines) L.push("- " + s); for (const w of d.counterStrategy.warnings) L.push("- Warning: " + w); L.push(""); }
  if (d.winProbability) {
    const w = d.winProbability;
    L.push("## In-draft win estimate (Game " + w.gameNumber + ")");
    L.push("- " + w.blue + " (blue) " + w.blueWinPct + "% · " + w.red + " (red) " + w.redWinPct + "% · confidence: " + w.confidence);
    for (const f of w.factors) L.push("  - " + f.factor + ": " + f.detail + " [contribution " + f.contribution + "]");
    for (const x of w.warnings) L.push("- Warning: " + x);
    L.push("- Method: " + w.method, "");
  }
  if (d.liveSeriesMarkdown) L.push("## Live series", "", d.liveSeriesMarkdown, "");
  L.push("_Generated by Fearless Prep. Draft data: Leaguepedia. Heuristics for coaching discussion, not guarantees._");
  return L.join("\n");
}
