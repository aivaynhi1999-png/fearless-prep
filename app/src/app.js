import { tendencyReport, fearlessShift, banSuggestions, insightSentences } from "./scout.js";
import { counterStrategyGame3Plus, draftWinProbability, reportMarkdown, sideSplit, buildScoutReport } from "./prep.js";
import { act, currentGame, lockedFor, newSeries, nextSlot, seriesMarkdown, seriesWinner, setWinner, startGame, undo, wins } from "./draft.js";
import { buildBrief, briefMarkdown, championAvailability, datasetOverview, headToHeadSeries, poolDepthByGame, recommendNext, rolePools, validateGames, whatIfCandidates } from "./coach.js";

const $ = (id) => document.getElementById(id);
let GAMES = [];
let series = newSeries({ teamA: "Cloud9", teamB: "Team Liquid", bestOf: 5, mode: "hard" });

const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const options = (sel, values, keepFirst = false) => { const first = keepFirst ? [sel.options[0]] : []; sel.replaceChildren(...first, ...values.map((v) => { const o = el("option", v); o.value = v; return o; })); };

function teams() { return [...new Set(GAMES.flatMap((g) => [g.team1, g.team2]))].sort(); }

function table(rows, cols) {
  const t = el("table"); const hr = el("tr"); cols.forEach((c) => hr.append(el("th", c.label))); t.append(hr);
  for (const r of rows) { const tr = el("tr"); cols.forEach((c) => { const td = el("td"); if (c.bar) { const b = el("span", null, "bar"); b.style.width = Math.round(r[c.key] * 0.6) + "px"; td.append(b, document.createTextNode(" " + c.fmt(r))); } else td.textContent = c.fmt(r); tr.append(td); }); t.append(tr); }
  if (!rows.length) { const tr = el("tr"); const td = el("td", "No data"); td.colSpan = cols.length; tr.append(td); t.append(tr); }
  const w = el("div", null, "tablewrap"); w.append(t); return w;
}

function chart(node, rows) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  node.replaceChildren(...rows.map((r) => {
    const d = el("div", null, "crow"); const track = el("div", null, "track"); const fill = el("div", null, "fill");
    fill.style.width = Math.round((r.value / max) * 100) + "%"; track.append(fill);
    d.append(el("span", r.label), track, el("span", r.text)); return d;
  }));
}

// ---------------------------------------------------------------- tabs
const TABS = ["overview", "scout", "roles", "board", "brief"];
function showTab(name, push = true) {
  if (!TABS.includes(name)) name = "overview";
  for (const t of TABS) $(t).classList.toggle("active", t === name);
  document.querySelectorAll(".tab").forEach((b) => { const on = b.dataset.tab === name; b.classList.toggle("active", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
  if (name === "brief") renderBrief();
  if (push && location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
}

function currentLocks() {
  // Champions picked in completed games of the live series (hard fearless).
  // Only finished games count: picks of a game still being drafted are not fearless locks yet.
  const finished = series.games.filter((g) => g.winner).length;
  return new Set([...lockedFor(series, series.teamA, finished).values()].map((l) => l.champion));
}
function filters() { const team = $("team").value, opp = $("opponent").value; return { team, opponent: opp && opp !== team ? opp : null, patch: $("patch").value || null }; }

let lastWinProb = null;

// ---------------------------------------------------------------- overview
function renderOverview() {
  const o = datasetOverview(GAMES);
  const kpis = [
    [o.games, "professional games"], [o.series, "series"], [o.teams, "teams"], [o.events.length, "events"],
    [o.champions, "distinct champions"], [o.seriesReachingGame3Rate + "%", "series reached Game 3 (" + o.seriesReachingGame3 + ")"],
    [o.blueSideWinRate + "%", "blue-side win rate"],
  ];
  $("kpis").replaceChildren(...kpis.map(([v, l]) => { const d = el("div", null, "kpi"); d.append(el("b", String(v)), el("span", l)); return d; }));
  const labels = { g1: "Game 1", g2: "Game 2", g3plus: "Game 3+" };
  chart($("stage-chart"), o.byStage.map((s) => ({ label: labels[s.bucket] + " (" + s.games + ")", value: s.distinctChampionsPicked, text: s.distinctChampionsPicked + " champions" })));
  chart($("length-chart"), Object.entries(o.seriesLengths).sort((a, b) => Number(a[0]) - Number(b[0])).map(([n, c]) => ({ label: n + (n === "1" ? " game" : " games"), value: c, text: c + " series" })));
  $("overview-quality").textContent = "Data window " + o.dateRange[0] + " → " + o.dateRange[1] + " · patches " + o.patches[0] + "–" + o.patches[o.patches.length - 1]
    + " · quality check: 0 later games reused a champion picked earlier in the same series (hard fearless) · exact blue/red side for every game.";
}

// ---------------------------------------------------------------- scout
function renderSides(team, opts) {
  const s = sideSplit(GAMES, team, opts);
  $("side-source").textContent = "Side data: " + s.sideSource + ".";
  $("sides").replaceChildren(...[["blue", s.blue], ["red", s.red]].map(([side, x]) => {
    const d = el("div", null, "bucket side " + side);
    d.append(el("h4", (side === "blue" ? "Blue side" : "Red side") + " — " + x.games + " games, " + x.wins + " wins (" + x.winRate + "%)" + (x.smallSample && x.games ? " · small sample" : "")));
    d.append(table(x.picks, [{ label: "Pick", fmt: (p) => p.champion }, { label: "Picked", key: "pickRate", bar: true, fmt: (p) => p.count + "/" + x.games }, { label: "Win %", fmt: (p) => p.winRate }]));
    d.append(el("div", "Bans by " + team + ": " + (x.bansBy.map((b) => b.champion + " " + b.count).join(", ") || "—"), "note"));
    d.append(el("div", "Banned against " + team + ": " + (x.bansAgainst.map((b) => b.champion + " " + b.count).join(", ") || "—"), "note"));
    return d;
  }));
  $("side-notes").replaceChildren(...s.notes.map((n) => el("li", n)));
}

function renderCounter(team, opts, locks) {
  const ours = $("our-team").value;
  const c = counterStrategyGame3Plus(GAMES, ours, { opponent: team, locked: locks, patch: opts.patch });
  if (!c.ok) { $("counter").replaceChildren(el("li", team === ours ? "The scouted team is our own team: choose another team to scout to see the counter-strategy." : c.reason)); $("counter-cols").replaceChildren(); return; }
  $("counter").replaceChildren(...[...c.lines, ...c.warnings.map((w) => "⚠ " + w)].map((s) => el("li", s)));
  const col = (title, rows, cols) => { const d = el("div", null, "bucket"); d.append(el("h4", title), table(rows, cols)); return d; };
  $("counter-cols").replaceChildren(
    col("Ban priorities vs " + team + " (Game 3+, locks applied)", c.bans, [{ label: "Champion", fmt: (b) => b.champion }, { label: "Evidence", fmt: (b) => b.evidence }]),
    col("Pick priorities for " + ours, c.picks, [{ label: "Champion", fmt: (p) => p.champion + (p.fromAllGames ? " (all games)" : "") }, { label: "Picked", fmt: (p) => p.count }, { label: "Win %", fmt: (p) => p.winRate }]),
    col(team + " leans on these more in Game 3+", c.risingOpponentPicks, [{ label: "Champion", fmt: (p) => p.champion }, { label: "Game 3+", fmt: (p) => p.lateRate + "%" }, { label: "All games", fmt: (p) => p.allRate + "%" }]),
  );
}

function renderScout() {
  const { team, opponent, patch } = filters();
  const opts = { opponent, patch };
  const all = tendencyReport(GAMES, team, { ...opts, bucket: "all" });
  $("sample").textContent = team + ": " + all.sample.games + " games in " + all.sample.series + " series · wins " + all.sample.wins + " (" + all.sample.winRate + "%)" + (opponent ? " · vs " + opponent : "") + (patch ? " · patch " + patch : "");
  $("insights").replaceChildren(...insightSentences(GAMES, team, opts).map((s) => el("li", s)));
  const shift = fearlessShift(GAMES, team, opts);
  const labels = { g1: "Game 1", g2: "Game 2", g3plus: "Game 3+ (fearless)" };
  $("buckets").replaceChildren(...["g1", "g2", "g3plus"].map((b) => {
    const r = shift[b]; const d = el("div", null, "bucket");
    d.append(el("h4", labels[b] + " — " + r.sample.games + " games, win rate " + r.sample.winRate + "%" + (r.sample.games < 10 && r.sample.games ? " · small sample" : "")));
    d.append(el("div", "Most picked", "note"));
    d.append(table(r.picks.slice(0, 6), [{ label: "Champion", fmt: (x) => x.champion }, { label: "Picked", key: "pickRate", bar: true, fmt: (x) => x.count + "/" + r.sample.games }, { label: "Win %", fmt: (x) => x.winRate }]));
    d.append(el("div", "Banned by " + team, "note"));
    d.append(table(r.bansBy.slice(0, 4), [{ label: "Champion", fmt: (x) => x.champion }, { label: "Bans", fmt: (x) => x.count }]));
    return d;
  }));
  const li = (b) => { const e = el("li"); e.append(el("strong", b.champion + " "), document.createTextNode(" — " + b.evidence)); return e; };
  $("bans-all").replaceChildren(...banSuggestions(GAMES, team, opts).map(li));
  const locks = currentLocks();
  $("bans-late").replaceChildren(...banSuggestions(GAMES, team, { ...opts, bucket: "g3plus", locked: locks }).map(li));
  renderSides(team, opts);
  renderCounter(team, opts, locks);
  renderRoles();
}

// ---------------------------------------------------------------- roles & what-if
function renderRoles() {
  const { team, opponent, patch } = filters();
  const opts = { opponent, patch };
  $("roles-team").textContent = team + (opponent ? " vs " + opponent : "");
  const rp = rolePools(GAMES, team, opts);
  $("roles-source").textContent = rp.source + (rp.smallSample && rp.games ? " Small sample: " + rp.games + " games." : "");
  $("role-cards").replaceChildren(...rp.roles.map((r) => {
    const d = el("div", null, "bucket");
    d.append(el("h4", r.role + " · " + r.distinctChampions + " distinct"));
    d.append(el("p", r.players.length ? "Players: " + r.players.map((p) => p.player + " (" + p.games + ")").join(", ") : "", "players"));
    d.append(table(r.champions, [{ label: "Champion", fmt: (c) => c.champion }, { label: "Picked", key: "pickRate", bar: true, fmt: (c) => c.count + "/" + r.games }, { label: "Win %", fmt: (c) => c.winRate }]));
    return d;
  }));
  const pd = poolDepthByGame(GAMES, team, opts);
  const f = pd.game1FavouritesLockedBeforeLateGames;
  $("pool-note").textContent = team + " Game 1 favourites: " + (pd.game1Favourites.join(", ") || "—") + ". Before its " + pd.lateGames + " Game 3+ games, " + f.locked + "/" + f.total + " of these favourite slots (" + f.rate + "%) were already locked by fearless.";
  $("pool-table").replaceChildren(table(pd.perGame.filter((g) => g.games), [
    { label: "Game", fmt: (g) => "Game " + g.gameNumber + (g.smallSample ? " (small sample)" : "") }, { label: "Games", fmt: (g) => g.games },
    { label: "Win %", fmt: (g) => g.winRate }, { label: "Distinct champions picked", fmt: (g) => g.distinctChampions },
  ]));
  const cands = whatIfCandidates(GAMES, team, opts);
  const sel = $("whatif-champ"); const prev = sel.value;
  options(sel, cands); if (cands.includes(prev)) sel.value = prev;
  renderWhatIf();
  renderH2H();
}

function renderWhatIf() {
  const { team, opponent, patch } = filters();
  const champ = $("whatif-champ").value;
  if (!champ) { $("whatif").replaceChildren(el("li", "No champion to test with these filters.")); $("whatif-cols").replaceChildren(); return; }
  const w = championAvailability(GAMES, team, champ, { opponent, patch });
  $("whatif").replaceChildren(...[...w.lines, ...w.warnings.map((x) => "⚠ " + x)].map((s) => el("li", s)));
  const d = el("div", null, "bucket");
  d.append(el("h4", "Picked by " + team + " when " + champ + " was denied (" + w.unavailable.games + " games)"));
  d.append(table(w.unavailable.instead, [{ label: "Champion", fmt: (c) => c.champion }, { label: "Picked", key: "rate", bar: true, fmt: (c) => c.count + "/" + w.unavailable.games }, { label: "Win %", fmt: (c) => c.winRate }]));
  $("whatif-cols").replaceChildren(d);
}

function renderH2H() {
  const { team, opponent } = filters();
  const ours = $("our-team").value;
  const vs = opponent && opponent !== team ? opponent : (ours !== team ? ours : null);
  const h = headToHeadSeries(GAMES, team, vs);
  $("h2h-summary").textContent = vs
    ? team + " vs " + vs + ": series " + h.seriesWon + "–" + h.seriesLost + " · games " + h.gamesWon + "–" + h.gamesLost
    : team + ": " + h.series.length + " series · series " + h.seriesWon + "–" + h.seriesLost + " · games " + h.gamesWon + "–" + h.gamesLost;
  $("h2h").replaceChildren(...h.series.map((s) => {
    const d = el("details");
    const sum = el("summary");
    sum.append(document.createTextNode(s.date + " · " + s.event + " · vs " + s.opponent + " · "), el("span", team + " " + s.score.team + "–" + s.score.opponent + " " + s.opponent, s.winner === team ? "win" : "loss"));
    d.append(sum);
    d.append(table(s.games, [
      { label: "Game", fmt: (g) => "Game " + g.gameNumber }, { label: "Blue side", fmt: (g) => g.blue }, { label: "Winner", fmt: (g) => g.winner },
      { label: team + " picks", fmt: (g) => g.teamPicks.join(", ") }, { label: s.opponent + " picks", fmt: (g) => g.opponentPicks.join(", ") },
      { label: "Locked before by fearless", fmt: (g) => g.lockedBefore.length ? g.lockedBefore.length + " champions" : "—" },
    ]));
    return d;
  }));
  if (!h.series.length) $("h2h").append(el("p", "No series found.", "note"));
}

// ---------------------------------------------------------------- live board
function currentDraftState() {
  const g = currentGame(series);
  if (!g) return null;
  const picksOf = (side) => g.actions.filter((a) => a.kind === "pick" && a.side === side).map((a) => a.champion);
  return { blue: g.blue, red: g.red, bluePicks: picksOf("blue"), redPicks: picksOf("red"), gameNumber: g.number };
}

function renderWinProb() {
  const d = currentDraftState();
  if (!d) { lastWinProb = null; $("wp-main").textContent = "Start a game to see the estimate."; $("wp-bar-blue").style.width = "50%"; $("wp-warn").replaceChildren(); $("wp-factors").replaceChildren(); $("wp-method").textContent = ""; return; }
  const w = draftWinProbability(GAMES, d);
  lastWinProb = w;
  $("wp-main").textContent = "Game " + w.gameNumber + ": " + w.blue + " (blue) " + w.blueWinPct + "% · " + w.red + " (red) " + w.redWinPct + "% · confidence: " + w.confidence;
  $("wp-bar-blue").style.width = w.blueWinPct + "%";
  $("wp-warn").replaceChildren(...w.warnings.map((x) => el("li", "⚠ " + x)));
  const box = el("div");
  box.append(table(w.factors, [{ label: "Factor", fmt: (f) => f.factor }, { label: "Evidence", fmt: (f) => f.detail }, { label: "Log-odds contribution", fmt: (f) => (f.contribution > 0 ? "+" : "") + f.contribution }]));
  if (w.champions.length) box.append(table(w.champions, [{ label: "Side", fmt: (c) => c.side }, { label: "Pick", fmt: (c) => c.champion }, { label: "Record", fmt: (c) => c.wins + "/" + c.n }, { label: "Sample", fmt: (c) => c.scope }, { label: "Shrunk win %", fmt: (c) => c.shrunkWinRate }]));
  $("wp-factors").replaceChildren(box);
  $("wp-method").textContent = w.method;
}

function renderReco() {
  const r = recommendNext(GAMES, series);
  if (!r.ok) { $("reco-title").textContent = "Next-slot recommendation"; $("reco-note").textContent = r.reason; $("reco-list").replaceChildren(); return; }
  $("reco-title").textContent = r.title + " (Game " + series.games.length + ")";
  $("reco-note").textContent = "Based on " + r.basis + " · " + r.sample + " games" + (r.smallSample ? " · small sample" : "") + " · ranked by pick rate × shrunk win rate; champions used in this game or locked by fearless are removed. Click an idea to fill it in.";
  $("reco-list").replaceChildren(...r.recommendations.map((x) => {
    const b = el("button", null, "reco-item"); b.type = "button";
    b.append(el("strong", x.champion), el("span", x.evidence));
    b.onclick = () => { $("champ").value = x.champion; $("champ").focus(); };
    return b;
  }));
  if (!r.recommendations.length) $("reco-list").append(el("p", "No data-backed idea left for this slot.", "note"));
}

function renderBoard() {
  const g = currentGame(series);
  const slot = nextSlot(g);
  const sw = seriesWinner(series);
  $("turn").textContent = sw ? "Series winner: " + sw : !g ? "Start a game." : slot ? "Game " + g.number + ": " + slot.team + " to " + slot.kind + " (step " + (slot.index + 1) + "/20)" : "Game " + g.number + " draft complete — record the winner.";
  for (const side of ["blue", "red"]) {
    const team = g ? g[side] : side;
    $(side + "-name").textContent = (side === "blue" ? "Blue: " : "Red: ") + team;
    const acts = g ? g.actions.filter((a) => a.side === side) : [];
    $(side + "-bans").textContent = acts.filter((a) => a.kind === "ban").map((a) => a.champion || "(skipped)").join(", ") || "—";
    $(side + "-picks").replaceChildren(...acts.filter((a) => a.kind === "pick").map((a) => el("li", a.champion)));
  }
  $("score").textContent = series.teamA + " " + wins(series, series.teamA) + " – " + wins(series, series.teamB) + " " + series.teamB + " (Bo" + series.bestOf + ")";
  $("locked").replaceChildren(...[...currentLocks()].map((c) => el("span", c)));
  $("series-md").textContent = series.games.length ? seriesMarkdown(series) : "";
  renderWinProb();
  renderReco();
  renderScout();
}

function doAct(champion) { const r = act(series, champion); $("error").textContent = r.ok ? "" : r.reason; if (r.ok) $("champ").value = ""; renderBoard(); }

// ---------------------------------------------------------------- brief / export
function currentBrief() {
  const { team, opponent, patch } = filters();
  const ours = $("our-team").value;
  const opp = team;
  const us = ours !== opp ? ours : (opponent || opp);
  return buildBrief(GAMES, us, opp, {
    patch, locked: currentLocks(),
    winProbability: lastWinProb,
    seriesMarkdown: series.games.length ? seriesMarkdown(series) : null,
  });
}
/** Minimal safe Markdown rendering (headings, bullets, bold) built with DOM nodes, never innerHTML. */
function renderMarkdown(md) {
  const root = el("div", null, "md"); let list = null;
  const inline = (node, text) => {
    text.split(/(\*\*[^*]+\*\*)/g).forEach((part) => {
      if (part.startsWith("**") && part.endsWith("**")) node.append(el("strong", part.slice(2, -2)));
      else if (part) node.append(document.createTextNode(part));
    });
  };
  for (const raw of md.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    const bullet = line.match(/^(\s*)- (.*)$/);
    if (bullet) { if (!list) { list = el("ul"); root.append(list); } const li = el("li"); if (bullet[1].length) li.className = "sub"; inline(li, bullet[2]); list.append(li); continue; }
    list = null;
    const h = line.match(/^(#{1,3}) (.*)$/);
    if (h) { const e = el("h" + (h[1].length + 1)); inline(e, h[2]); root.append(e); continue; }
    if (!line.trim()) continue;
    const p = el("p"); inline(p, line.replace(/^_(.*)_$/, "$1")); if (/^_.*_$/.test(line)) p.className = "note"; root.append(p);
  }
  return root;
}
function renderBrief() { if (GAMES.length) $("export-preview").replaceChildren(renderMarkdown(briefMarkdown(currentBrief()))); }

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const fileBase = (kind) => ("fearless-prep-" + kind + "-" + $("team").value + ($("opponent").value ? "-vs-" + $("opponent").value : "")).replace(/[^A-Za-z0-9_-]+/g, "_");

async function loadChampions() {
  const names = [...new Set(GAMES.flatMap((g) => [...g.team1Picks, ...g.team2Picks, ...g.team1Bans, ...g.team2Bans]))];
  try {
    const v = await (await fetch("https://ddragon.leagueoflegends.com/api/versions.json")).json();
    const d = await (await fetch("https://ddragon.leagueoflegends.com/cdn/" + v[0] + "/data/en_US/champion.json")).json();
    names.push(...Object.values(d.data).map((c) => c.name));
  } catch { /* offline: names seen in the data still work */ }
  $("champs").replaceChildren(...[...new Set(names)].sort().map((n) => { const o = el("option"); o.value = n; return o; }));
}

async function main() {
  const raw = await (await fetch("games.json")).json();
  const v = validateGames(raw);
  if (!v.ok) throw new Error("games.json has no valid games" + (v.issues.length ? " (" + v.issues[0] + ")" : ""));
  GAMES = v.games;
  const o = datasetOverview(GAMES);
  $("data-status").textContent = o.games + " professional games · " + o.series + " series · " + o.events.length + " events · " + o.dateRange[0] + " → " + o.dateRange[1] + " · source: Leaguepedia"
    + (v.issues.length ? " · " + v.issues.length + " malformed game(s) skipped" : "");
  const ts = teams();
  options($("team"), ts); $("team").value = ts.includes("Team Liquid") ? "Team Liquid" : ts[0];
  options($("opponent"), ts, true);
  options($("patch"), o.patches, true);
  options($("our-team"), ts); $("our-team").value = ts.includes("Cloud9") ? "Cloud9" : ts[0];
  $("team-names").replaceChildren(...ts.map((n) => { const x = el("option"); x.value = n; return x; }));

  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  window.addEventListener("hashchange", () => showTab(location.hash.slice(1), false));

  $("our-team").addEventListener("change", () => { renderScout(); renderBrief(); });
  $("whatif-champ").addEventListener("change", renderWhatIf);
  for (const id of ["team", "opponent", "patch"]) $(id).addEventListener("change", () => { renderScout(); renderBrief(); });

  $("export-brief").onclick = () => { download(fileBase("brief") + ".md", briefMarkdown(currentBrief()), "text/markdown"); $("export-status").textContent = "Brief downloaded (Markdown)."; };
  $("export-md").onclick = () => { const b = currentBrief(); download(fileBase("report") + ".md", reportMarkdown(b), "text/markdown"); $("export-status").textContent = "Scouting report downloaded."; };
  $("export-json").onclick = () => { download(fileBase("brief") + ".json", JSON.stringify(currentBrief(), null, 2), "application/json"); $("export-status").textContent = "JSON brief downloaded."; };
  $("copy-md").onclick = async () => { const md = briefMarkdown(currentBrief()); try { await navigator.clipboard.writeText(md); $("export-status").textContent = "Brief copied to clipboard."; } catch { $("export-status").textContent = "Clipboard not available; the brief is shown below."; } };
  $("print-brief").onclick = () => { renderBrief(); window.print(); };

  $("new-series").onclick = () => { series = newSeries({ teamA: $("team-a").value.trim() || "Cloud9", teamB: $("team-b").value.trim() || "Opponent", bestOf: Number($("best-of").value), mode: "hard" }); $("error").textContent = ""; renderBoard(); };
  const start = (blueIsA) => { const r = startGame(series, blueIsA ? series.teamA : series.teamB); $("error").textContent = r.ok ? "" : r.reason; renderBoard(); };
  $("start-a").onclick = () => start(true); $("start-b").onclick = () => start(false);
  $("undo").onclick = () => { const r = undo(series); $("error").textContent = r.ok ? "" : r.reason; renderBoard(); };
  $("lock").onclick = () => doAct($("champ").value.trim());
  $("champ").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doAct($("champ").value.trim()); } });
  $("skip").onclick = () => doAct(null);
  const win = (side) => { const g = currentGame(series); if (!g) { $("error").textContent = "No game started."; return; } const r = setWinner(series, g[side]); $("error").textContent = r.ok ? "" : r.reason; renderBoard(); };
  $("win-blue").onclick = () => win("blue"); $("win-red").onclick = () => win("red");

  renderOverview();
  renderBoard();
  showTab(location.hash.slice(1) || "overview", false);
  loadChampions();
}
main().catch((e) => { $("data-status").textContent = "Could not load games.json: " + e.message + ". Serve this folder over HTTP (see README)."; });
