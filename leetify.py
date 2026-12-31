"""Leetify Public CS API v3. See https://api-public-docs.cs-prod.leetify.com/."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def _key():
    key = os.getenv("LEETIFY_API_KEY", "").strip()
    base = os.getenv("LOCALAPPDATA")
    if not key and base:
        path = Path(base) / "FragForm" / "leetify.key"
        if path.is_file() and path.stat().st_size <= 4096:
            key = path.read_text(encoding="utf-8-sig").strip()
    if not key:
        raise FileNotFoundError("Leetify API key missing")
    if not re.fullmatch(r"[!-~]{1,4096}", key):
        raise ValueError("Проверьте формат ключа Leetify.")
    return key


def _get(endpoint, sid, key):
    if endpoint=='match':
        if not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}', sid):
            raise ValueError('Invalid match ID')
        path='v2/matches/'+sid
    else:
        path='v3/'+endpoint+'?steam64_id='+sid
    req = Request("https://api-public.cs-prod.leetify.com/" + path,
                  headers={"Authorization": "Bearer " + key, "Accept": "application/json"})
    try:
        with build_opener(_NoRedirect).open(req, timeout=12) as response:
            payload = response.read(16_000_001)
            if len(payload) > 16_000_000:
                raise ValueError("Ответ Leetify слишком большой.")
            return json.loads(payload)
    except HTTPError as exc:
        if exc.code == 429:
            raise ValueError("Достигнут лимит запросов Leetify. Повторите позже.") from None
        if exc.code in (401, 403):
            raise ValueError("Проверьте ключ Leetify и доступ к профилю.") from None
        if exc.code == 404:
            raise ValueError("Leetify не нашёл профиль или его историю игр.") from None
        raise ValueError("Leetify временно недоступен.") from None


def _count(value):
    if type(value) in (int, float) and 0 <= value <= 10_000_000 and int(value) == value:
        return int(value)


def _players(stats):
    result=[]
    for p in stats[:24]:
        if not isinstance(p,dict):
            continue
        kills, hs = _count(p.get('total_kills')), _count(p.get('total_hs_kills'))
        rank=p.get('leetify_rating')
        adr=p.get('dpr')
        rounds, damage=_count(p.get('rounds_count')), _count(p.get('total_damage'))
        if rounds and damage is not None:
            adr=damage/rounds
        result.append(dict(name=str(p.get('name') or '—')[:80],team=_count(p.get('initial_team_number')),
            kills=kills,deaths=_count(p.get('total_deaths')),assists=_count(p.get('total_assists')),
            hsPercent=round(hs*100/kills) if kills and hs is not None else None,
            adr=round(adr,2) if type(adr) in (float,int) and 0<=adr<=1000 else None,
            rating=round(rank*100,2) if type(rank) in (float,int) and -1<=rank<=1 else None,
            ratingLabel='Leetify'))
    return result


def _row(match, sid, recent):
    if not isinstance(match, dict) or str(match.get("data_source")).lower() not in (
            "matchmaking","matchmaking_competitive","matchmaking_wingman","matchmaking_premier"):
        return None
    # MatchDetails has no game version. Exclude the CS:GO/CS2 transition day too.
    try:
        when = datetime.fromisoformat(match["finished_at"].replace("Z", "+00:00"))
        if not when.tzinfo:
            return None
        when = when.astimezone(timezone.utc)
    except (KeyError, AttributeError, ValueError, OverflowError):
        return None
    if when < datetime(2023, 9, 28, tzinfo=timezone.utc):
        return None
    mid, arena = match.get("id"), match.get("map_name")
    if not isinstance(mid, str) or not mid or not isinstance(arena, str) or not arena.strip():
        return None
    player = next((p for p in match.get("stats") or []
                   if isinstance(p, dict) and p.get("steam64_id") == sid), None)
    if not player:
        return None
    kills = _count(player.get("total_kills"))
    deaths = _count(player.get("total_deaths"))
    if kills is None or deaths is None:
        return None
    scores = {team.get("team_number"): _count(team.get("score"))
              for team in match.get("team_scores") or [] if isinstance(team, dict)}
    own = player.get("initial_team_number")
    if own in scores and len(scores) == 2 and None not in scores.values():
        wins = scores.pop(own)
        losses = next(iter(scores.values()))
    else:
        wins, losses = (_count(player.get(f"rounds_{key}")) for key in ("won", "lost"))
    if wins is None or losses is None or not (wins + losses):
        return None
    rounds = _count(player.get("rounds_count")) or wins + losses
    damage = _count(player.get("total_damage"))
    adr = round(damage / rounds, 2) if damage is not None else None
    if adr is None and type(player.get("dpr")) in (float, int) and 0 <= player["dpr"] < 1000:
        adr = round(player["dpr"], 2)
    details = recent.get(mid, {})
    rank_type = str(details.get("rank_type")).lower()
    mode = {"premier": "Premier", "competitive": "Competitive", "wingman": "Wingman",
            "7":"Wingman", "11":"Premier", "12":"Competitive"}.get(
        rank_type, {"matchmaking_competitive":"Competitive","matchmaking_wingman":"Wingman",
                    "matchmaking_premier":"Premier"}.get(match.get('data_source'),"Matchmaking"))
    rating = _count(details.get("rank")) if mode == "Premier" else None
    return {
        "id": mid, "date": when.date().isoformat(), "timestamp": int(when.timestamp()),
        "map": arena.removeprefix("de_").removeprefix("cs_").capitalize(),
        "kills": kills, "deaths": deaths, "hs": _count(player.get("total_hs_kills")),
        "rounds": rounds, "damage": damage, "assists": _count(player.get("total_assists")),
        "adr": adr, "mode": mode, "rating": rating or None,
        "players": _players(match["stats"]), "score": f"{wins}:{losses}",
        "result": "W" if wins > losses else "L" if wins < losses else "D",
    }


def sync(sid):
    """Two bounded requests; the match list already includes per-player statistics."""
    if not isinstance(sid, str) or not re.fullmatch("[0-9]{17}", sid):
        raise ValueError("Проверьте SteamID64.")
    key = _key()
    profile = _get("profile", sid, key)
    if not isinstance(profile, dict) or profile.get("steam64_id") != sid:
        raise ValueError("Leetify не подтвердил профиль Steam.")
    matches = _get("profile/matches", sid, key)
    if not isinstance(matches, list):
        raise ValueError("Не удалось прочитать историю Leetify.")
    recent = {r["id"]: r for r in profile.get("recent_matches") or []
              if isinstance(r, dict) and isinstance(r.get("id"), str)}
    rows = {}
    for match in matches:
        row = _row(match, sid, recent)
        if row:
            rows[row["id"]] = row
    return {"name": "Leetify", "profile_url": f"https://leetify.com/public/profile/{sid}",
            "rating": _count((profile.get("ranks") or {}).get("premier")) or None,
            "ranks": profile.get("ranks") or {},
            "rows": sorted(rows.values(), key=lambda row: row["timestamp"])}
