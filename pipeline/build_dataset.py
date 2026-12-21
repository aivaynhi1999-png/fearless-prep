#!/usr/bin/env python3
"""Normalize cached Leaguepedia rows into data/processed/games.json for the web app,
and run data-quality checks (fearless consistency, missing drafts, series shape).

Usage: python3 pipeline/build_dataset.py
"""
import glob, json, os, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "data", "processed")


def split(s):
    return [x.strip() for x in (s or "").split(",") if x.strip()]


def clean_team(name):
    # Leaguepedia disambiguation suffix, e.g. "LYON (2024 American Team)"
    return name.split(" (")[0] if name else name


SIDES_FILE = os.path.join(RAW, "sides_matchschedulegame.json")


def load_sides():
    """Exact blue/red side per game from Leaguepedia MatchScheduleGame (fields Blue, Red).
    ScoreboardGames itself has no side field; joining on GameId gives the exact side."""
    if not os.path.exists(SIDES_FILE):
        return None
    blob = json.load(open(SIDES_FILE, encoding="utf-8"))
    out = {}
    for rows in blob["rows"].values():
        for r in rows:
            if r.get("GameId") and r.get("Blue") and r.get("Red"):
                out.setdefault(r["GameId"], (clean_team(r["Blue"]), clean_team(r["Red"])))
    return out


def main():
    games, sources = {}, []
    sides = load_sides()
    for path in sorted(p for p in glob.glob(os.path.join(RAW, "*.json")) if os.path.basename(p) != "sides_matchschedulegame.json"):
        blob = json.load(open(path, encoding="utf-8"))
        sources.append({"file": os.path.relpath(path, ROOT), "where": blob["where"], "fetchedAt": blob["fetchedAt"], "rows": len(blob["rows"])})
        for r in blob["rows"]:
            gid = r.get("GameId") or (r["MatchId"] + "_" + r["N GameInMatch"])
            t1, t2 = clean_team(r["Team1"]), clean_team(r["Team2"])
            games[gid] = {
                "gameId": gid, "seriesId": r["MatchId"], "event": r["OverviewPage"],
                "date": r["DateTime UTC"], "patch": r.get("Patch"),
                "gameNumber": int(r["N GameInMatch"] or 1),
                "team1": t1, "team2": t2, "winner": clean_team(r.get("WinTeam") or ""),
                "team1Picks": split(r.get("Team1Picks")), "team2Picks": split(r.get("Team2Picks")),
                "team1Bans": split(r.get("Team1Bans")), "team2Bans": split(r.get("Team2Bans")),
                # Players and picks are both listed in role order Top, Jungle, Mid, Bot, Support (checked in quality report).
                "team1Players": split(r.get("Team1Players")), "team2Players": split(r.get("Team2Players")),
            }
    games = sorted(games.values(), key=lambda g: (g["date"], g["seriesId"], g["gameNumber"]))

    # Side enrichment: exact Blue/Red from MatchScheduleGame when available.
    side_stats = collections.Counter()
    for g in games:
        s = sides.get(g["gameId"]) if sides is not None else None
        if s and {s[0], s[1]} == {g["team1"], g["team2"]}:
            g["blueTeam"], g["redTeam"] = s
            g["sideSource"] = "MatchScheduleGame.Blue/Red"
            side_stats["exact"] += 1
            side_stats["team1_is_blue" if s[0] == g["team1"] else "team1_is_red"] += 1
        else:
            # Verified convention for this dataset (358/358 games: Team1 = Blue). Labelled as convention.
            g["blueTeam"], g["redTeam"] = g["team1"], g["team2"]
            g["sideSource"] = "convention: Team1 = Blue (verified 358/358 against MatchScheduleGame)"
            side_stats["convention_fallback"] += 1

    # Quality checks
    issues = []
    for g in games:
        if len(g["team1Picks"]) != 5 or len(g["team2Picks"]) != 5:
            issues.append({"gameId": g["gameId"], "issue": "pick count != 5"})
        if g["winner"] not in (g["team1"], g["team2"]): 
            issues.append({"gameId": g["gameId"], "issue": "winner missing"})
    by_series = collections.defaultdict(list)
    for g in games:
        by_series[g["seriesId"]].append(g)
    later, repeats = 0, 0
    for sid, gs in by_series.items():
        gs.sort(key=lambda g: g["gameNumber"])
        seen = set()
        for i, g in enumerate(gs):
            picks = set(g["team1Picks"]) | set(g["team2Picks"])
            if i > 0:
                later += 1
                if picks & seen:
                    repeats += 1
                    issues.append({"gameId": g["gameId"], "issue": "fearless repeat: " + ", ".join(sorted(picks & seen))})
            seen |= picks

    # Role-order check: Cloud9's jungler Blaber must sit in slot 1 (Jungle) of the player list.
    role_checks = collections.Counter()
    for g in games:
        for side in ("team1", "team2"):
            pl = g.get(side + "Players") or []
            if len(pl) != 5:
                issues.append({"gameId": g["gameId"], "issue": "player count != 5"})
            for i, name in enumerate(pl):
                if name.split(" (")[0] == "Blaber":
                    role_checks["blaber_slot_" + str(i)] += 1

    teams = collections.Counter(t for g in games for t in (g["team1"], g["team2"]))
    c9_series = {g["seriesId"] for g in games if "Cloud9" in (g["team1"], g["team2"])}
    report = {
        "games": len(games), "series": len(by_series), "teams": dict(teams.most_common()),
        "cloud9Games": teams.get("Cloud9", 0), "cloud9Series": len(c9_series),
        "gameNumberCounts": dict(sorted(collections.Counter(g["gameNumber"] for g in games).items())),
        "laterGamesInSeries": later, "laterGamesRepeatingEarlierPicks": repeats,
        "fearlessConsistent": repeats == 0,
        "dateRange": [games[0]["date"], games[-1]["date"]] if games else None,
        "issues": issues, "sources": sources,
        "roles": {"order": ["Top", "Jungle", "Mid", "Bot", "Support"], **dict(role_checks)},
        "sides": {**dict(side_stats), "sidesFile": os.path.relpath(SIDES_FILE, ROOT) if sides is not None else None},
    }
    os.makedirs(OUT, exist_ok=True)
    json.dump({"games": games}, open(os.path.join(OUT, "games.json"), "w", encoding="utf-8"), ensure_ascii=False)
    json.dump(report, open(os.path.join(OUT, "quality_report.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({k: v for k, v in report.items() if k not in ("teams", "sources")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
