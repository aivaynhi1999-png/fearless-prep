#!/usr/bin/env python3
"""Download professional LoL game records (draft picks/bans, series, game number, winner)
from the Leaguepedia (lol.fandom.com) public Cargo API. No key, no login.

Usage:
  python3 pipeline/fetch_leaguepedia.py                 # default: 2026 LCS + 2026 Worlds
  python3 pipeline/fetch_leaguepedia.py --where 'OverviewPage LIKE "LCK/2026%"' --name lck2026

Raw pages are cached in data/raw/<name>.json so later steps run offline.
"""
import argparse, json, os, sys, time, urllib.parse, urllib.request

API = "https://lol.fandom.com/api.php"
FIELDS = ["GameId", "MatchId", "OverviewPage", "Team1", "Team2", "WinTeam",
          "Team1Picks", "Team2Picks", "Team1Bans", "Team2Bans", "Team1Players", "Team2Players",
          "N_GameInMatch", "DateTime_UTC", "Patch", "Gamelength"]
DEFAULTS = [("lcs2026", 'OverviewPage LIKE "LCS/2026%"'),
            ("worlds2026", 'OverviewPage LIKE "2026 Season World Championship%"')]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def fetch_page(where, offset, limit=500):
    params = {"action": "cargoquery", "format": "json", "tables": "ScoreboardGames",
              "fields": ",".join(FIELDS), "where": where, "order_by": "DateTime_UTC",
              "limit": str(limit), "offset": str(offset)}
    url = API + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "fearless-prep-scaffold/0.1 (hackathon research)"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = json.load(r)
            if "error" in data:
                raise RuntimeError(data["error"])
            return [row["title"] for row in data.get("cargoquery", [])]
        except Exception as e:  # rate limits / transient errors
            if attempt == 3:
                raise
            time.sleep(3 * (attempt + 1))


def fetch_all(where):
    rows, offset = [], 0
    while True:
        page = fetch_page(where, offset)
        rows.extend(page)
        if len(page) < 500:
            return rows
        offset += 500
        time.sleep(1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--where")
    ap.add_argument("--name")
    a = ap.parse_args()
    jobs = [(a.name or "custom", a.where)] if a.where else DEFAULTS
    os.makedirs(os.path.join(ROOT, "data", "raw"), exist_ok=True)
    for name, where in jobs:
        rows = fetch_all(where)
        out = os.path.join(ROOT, "data", "raw", name + ".json")
        with open(out, "w", encoding="utf-8") as f:
            json.dump({"source": API, "where": where, "fetchedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
                       "rows": rows}, f, ensure_ascii=False, indent=1)
        print(f"{name}: {len(rows)} games -> {os.path.relpath(out, ROOT)}")


if __name__ == "__main__":
    sys.exit(main())
