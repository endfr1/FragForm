"""Read CS2 results from https://docs.faceit.com/docs/data-api/data/."""
from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import re
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

BASE = "https://open.faceit.com/data/v4"
PAGE = 100
MAX_PAGES = 10


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def _key():
    token = os.getenv("FACEIT_API_KEY", "").strip()
    local = os.getenv("LOCALAPPDATA")
    if not token and local:
        path = Path(local) / "FragForm" / "faceit.key"
        if path.is_file() and path.stat().st_size <= 1024:
            token = path.read_text(encoding="utf-8-sig").strip()
    if not token:
        raise FileNotFoundError("Укажите ключ FACEIT Data API в faceit.key или FACEIT_API_KEY.")
    if not token.isascii() or not token.isprintable() or " " in token or len(token) > 1024:
        raise ValueError("Проверьте формат ключа FACEIT.")
    return token


def _get(path, token, **params):
    req = Request(BASE + path + "?" + urlencode(params),
                  headers={"Authorization": "Bearer " + token, "Accept": "application/json"})
    with build_opener(_NoRedirect).open(req, timeout=10) as resp:
        data = json.loads(resp.read(4_000_000))
    if not isinstance(data, dict):
        raise ValueError("Не удалось прочитать ответ FACEIT.")
    return data


def _int(value):
    text = str(value).strip()
    return int(text) if re.fullmatch(r"[0-9]{1,15}", text) else None


def _millis(stats):
    stamp = _int(stats.get("Match Finished At"))
    if stamp is not None and 1_000_000_000 <= stamp < 10_000_000_000:
        stamp *= 1000
    return stamp if stamp and 1_000_000_000_000 <= stamp < 10_000_000_000_000 else None


def arena_name(raw):
    name = raw.strip().lower().rsplit("/", 1)[-1].removeprefix("de_").removeprefix("cs_")
    name = name.removesuffix(".vpk").replace("_", " ").strip()
    if name.replace(" ", "") in ("dust2", "dustii"):
        return "Dust II"
    return name.title()


def _row(stats, stamp):
    if not stamp or str(stats.get("Game", "cs2")).lower() != "cs2":
        return None
    match_id, arena = stats.get("Match Id"), stats.get("Map")
    if not isinstance(match_id, str) or not match_id or not isinstance(arena, str) or not arena.strip():
        return None
    kills, deaths = _int(stats.get("Kills")), _int(stats.get("Deaths"))
    result = {"1": "W", "0": "L", "W": "W", "L": "L", "D": "D"}.get(str(stats.get("Result")))
    if kills is None or deaths is None or not result:
        return None
    score = re.fullmatch(r"\s*(\d{1,3})\s*[/:-]\s*(\d{1,3})\s*", str(stats.get("Final Score")))
    rounds = _int(stats.get("Rounds")) or None
    if score:
        a, b = map(int, score.groups())
        rounds = rounds or a + b or None
        if a == b and a:
            result = "D"
    hs = _int(stats.get("Headshots"))
    damage = _int(stats.get("Damage"))
    try:
        adr = float(stats.get("ADR"))
        if not math.isfinite(adr) or adr < 0:
            adr = None
    except (TypeError, ValueError):
        adr = None
    if adr is None and rounds and damage is not None:
        adr = damage / rounds
    return {
        "id": match_id, "timestamp": stamp // 1000,
        "date": datetime.fromtimestamp(stamp // 1000, timezone.utc).date().isoformat(),
        "map": arena_name(arena),
        "score": (f"{max(a,b)}:{min(a,b)}" if result == 'W' else f"{min(a,b)}:{max(a,b)}") if score else None,
        "kills": kills, "deaths": deaths, "assists": _int(stats.get("Assists")),
        "hs": hs if hs is not None and hs <= kills else None,
        "rounds": rounds, "damage": damage, "adr": adr, "result": result, "mode": "FACEIT",
    }


def sync(sid):
    """Return current CS2 Elo and up to 1,000 recent scoreboards, oldest first."""
    if not isinstance(sid, str) or not re.fullmatch(r"[0-9]{17}", sid):
        raise ValueError("Нужен SteamID64.")
    token = _key()
    profile = _get("/players", token, game="cs2", game_player_id=sid)
    game = (profile.get("games") or {}).get("cs2")
    player = profile.get("player_id")
    if not isinstance(game, dict) or not isinstance(player, str) or not re.fullmatch(r"[a-zA-Z0-9_-]+", player):
        raise ValueError("Профиль FACEIT для CS2 не найден.")
    if game.get("game_player_id") and str(game["game_player_id"]) != sid:
        raise ValueError("SteamID не совпадает с профилем FACEIT.")
    rows = {}
    offset, until = 0, None
    # The stats endpoint caps offset at 200 and uses milliseconds for date bounds.
    for _ in range(MAX_PAGES):
        params = {"limit": PAGE, "offset": offset}
        if until is not None:
            params["to"] = until
        items = _get(f"/players/{player}/games/cs2/stats", token, **params).get("items")
        if not isinstance(items, list):
            raise ValueError("FACEIT не вернул список матчей.")
        before, stamps = len(rows), []
        for item in items:
            stats = item.get("stats") if isinstance(item, dict) else None
            if not isinstance(stats, dict):
                continue
            stamp = _millis(stats)
            if stamp:
                stamps.append(stamp)
            row = _row(stats, stamp)
            if row:
                rows.setdefault((row["id"], row["map"]), row)
        if len(items) < PAGE or len(rows) == before or not stamps:
            break
        offset += PAGE
        if offset > 200:
            next_until = min(stamps) - 1
            if until is not None and next_until >= until:
                break
            until, offset = next_until, 0
    return {"name": "FACEIT", "rating": _int(game.get("faceit_elo")),
            "level": _int(game.get("skill_level")),
            "rows": sorted(rows.values(), key=lambda row: row["timestamp"])}
