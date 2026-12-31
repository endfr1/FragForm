"""Read downloaded CS2 demos locally. No access to the running game is needed."""

from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import multiprocessing
import os
from pathlib import Path
import re
import threading
import time


_lock = threading.Lock()
_limit = 768 * 1024 * 1024
_timeout = 40
_max_new = 8


def home():
    return Path(os.getenv("LOCALAPPDATA") or Path.home() / ".local/share") / "FragForm"


def folders():
    yield home() / "replays"
    roots = set()
    if os.name == "nt":
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
                roots.add(Path(winreg.QueryValueEx(key, "SteamPath")[0]))
        except OSError:
            pass
        for var in ("ProgramFiles(x86)", "ProgramFiles"):
            if os.getenv(var):
                roots.add(Path(os.environ[var]) / "Steam")
    else:
        roots.add(Path.home() / ".local/share/Steam")
    for root in tuple(roots):
        try:
            with (root / "steamapps/libraryfolders.vdf").open(encoding="utf-8-sig") as f:
                libraries = re.findall(r'"path"\s+"([^"]+)"', f.read(1_000_000))
            roots.update(Path(s.replace("\\\\", "\\")) for s in libraries
                         if Path(s).is_absolute() and not s.startswith("\\\\"))
        except (OSError, UnicodeError):
            pass
    for root in roots:
        yield root / "steamapps/common/Counter-Strike Global Offensive/game/csgo/replays"


def _varint(stream):
    value = 0
    for shift in range(0, 64, 7):
        data = stream.read(1)
        if not data:
            break
        value |= (data[0] & 127) << shift
        if data[0] < 128:
            return value
    raise ValueError("Invalid demo metadata")


def _metadata(path):
    # Valve CDataGCCStrike15_v2_MatchInfo: fields 1 and 2 are matchid and matchtime.
    try:
        with Path(str(path) + ".info").open("rb") as f:
            if _varint(f) == 8:
                mid = _varint(f)
                if _varint(f) == 16:
                    stamp = _varint(f)
                    if mid and 1695772800 <= stamp <= time.time() + 86400:
                        return str(mid), stamp
    except (OSError, ValueError):
        pass
    return None, None


def _fingerprint(path):
    stat = path.stat()
    if not 16 <= stat.st_size <= _limit or path.is_symlink() or not path.is_file():
        return None
    with path.open("rb") as f:
        buf = f.read(16384)
        if not buf.startswith(b"PBDEMS2\x00"):
            return None
        f.seek(max(stat.st_size - 16384, 0))
        tag = hashlib.sha256(buf + f.read(16384)).hexdigest()[:32]
    mid, stamp = _metadata(path)
    return (mid or tag, stamp or int(stat.st_mtime), bool(mid), tag)


def _num(value):
    try:
        return int(value)
    except (ValueError, TypeError, OverflowError):
        return None


def _summary(sid, meta, map_name, final, deaths, ranks):
    # Source 2 resolves team_rounds_total through THIS player's actual team at
    # the match-end tick. Never assume the player finishes on their first side.
    rounds = _num(final.get("total_rounds_played"))
    wins = _num(final.get("team_rounds_total"))
    if not rounds or rounds < 1 or final.get("is_warmup_period"):
        return None
    result = "?"
    if wins is not None and 0 <= wins <= rounds and final.get("team_num") in (2, 3):
        result = "W" if wins * 2 > rounds else "L" if wins * 2 < rounds else "D"
    weapons = Counter()
    for event in deaths:
        if (str(event.get("attacker_steamid")) == sid and not event.get("is_warmup_period")
                and event.get("attacker_team_num") in (2, 3)
                and event.get("user_team_num") in (2, 3)
                and event["user_team_num"] != event["attacker_team_num"]):
            weapons[str(event.get("weapon") or "other")[:64]] += 1
    rank = next((r for r in reversed(ranks) if str(r.get("user_steamid")) == sid), {})
    kind, value = _num(rank.get("rank_type_id")), _num(rank.get("rank_new"))
    mid, stamp, precise, _ = meta
    row = {
        "id": "demo:" + mid, "timestamp": stamp,
        "date": datetime.fromtimestamp(stamp, timezone.utc).date().isoformat(),
        "dateSource": "match" if precise else "file",
        "map": re.sub(r"^(de|cs)_", "", map_name).replace("_", " ").title()[:50],
        "rounds": rounds, "result": result, "weapons": dict(weapons),
        "mode": {7: "Wingman", 11: "Premier", 12: "Competitive"}.get(kind, "CS2"),
        "rating": value if kind == 11 and value and value > 0 else None,
        "mapRank": value if kind == 12 and value and 1 <= value <= 18 else None,
    }
    for key, prop in {"kills": "kills", "deaths": "deaths", "assists": "assists",
                      "hs": "headshot_kills", "damage": "damage"}.items():
        row[key] = _num(final.get(prop + "_total"))
    if row["kills"] is None or row["deaths"] is None:
        return None
    if result != "?":
        row["score"] = f"{wins}:{rounds-wins}"
    return row


def _scoreboard(finals, ranks):
    updates={str(r.get('user_steamid')):r for r in ranks}
    result=[]
    for p in finals:
        team=_num(p.get('team_num'))
        if team not in (2,3) or p.get('is_warmup_period'):
            continue
        rounds=_num(p.get('total_rounds_played'))
        kills,hs,damage=(_num(p.get(k+'_total')) for k in ('kills','headshot_kills','damage'))
        rank=updates.get(str(p.get('steamid')),{})
        kind,value=_num(rank.get('rank_type_id')),_num(rank.get('rank_new'))
        label={7:'Wingman',11:'Premier',12:'Competitive'}.get(kind)
        if not label or not value or value<1 or (kind!=11 and value>18):
            value=label=None
        result.append(dict(name=str(p.get('name') or '—')[:80],team=team,
            kills=kills,deaths=_num(p.get('deaths_total')),assists=_num(p.get('assists_total')),
            adr=round(damage/rounds,2) if rounds and damage is not None else None,
            hsPercent=round(100*hs/kills) if kills and hs is not None else None,
            rating=value,ratingLabel=label))
    return result


def _parse(path, sid, meta):
    from demoparser2 import DemoParser
    parser = DemoParser(str(path))
    header = parser.parse_header()
    if header.get("demo_file_stamp", "").rstrip("\x00") != "PBDEMS2":
        return None
    events = dict(parser.parse_events(["cs_win_panel_match", "player_death", "rank_update"],
                                      player=["team_num"], other=["is_warmup_period"]))
    match = events.get("cs_win_panel_match")
    if match is None or match.empty:
        return None
    tick = int(match.tick.max())
    props = ["team_num", "team_rounds_total", "total_rounds_played", "is_warmup_period",
             "kills_total", "deaths_total", "assists_total", "headshot_kills_total", "damage_total"]
    finals = parser.parse_ticks(props, ticks=[tick]).to_dict("records")
    final = next((p for p in finals if str(p["steamid"]) == sid), None)
    if final is None:
        return None
    def rows(name):
        return events[name].to_dict("records") if name in events else []
    ranks=rows("rank_update")
    result=_summary(sid, meta, header.get("map_name") or "Unknown", final,
                    rows("player_death"), ranks)
    if result:
        result['players']=_scoreboard(finals,ranks)
    return result


def _worker(out, path, sid, meta):
    os.environ["RAYON_NUM_THREADS"] = "2"
    os.environ["POLARS_MAX_THREADS"] = "2"
    try:
        out.send(("ok", _parse(path, sid, meta)))
    except ImportError:
        out.send(("dependency", None))
    except BaseException:
        out.send(("unreadable", None))
    finally:
        out.close()


def _isolated(path, sid, meta, timeout):
    ctx = multiprocessing.get_context("spawn")
    reader, writer = ctx.Pipe(duplex=False)
    proc = ctx.Process(target=_worker, args=(writer, path, sid, meta), daemon=True)
    try:
        proc.start()
        writer.close()
        if reader.poll(timeout):
            return reader.recv()
    except (OSError, EOFError, RuntimeError):
        pass
    finally:
        reader.close()
        writer.close()
        if proc.pid:
            proc.join(0.5)
            if proc.is_alive():
                proc.terminate()
                proc.join(2)
        proc.close()
    return "unreadable", None


def sync(sid):
    sid = str(sid)
    if not re.fullmatch(r"[0-9]{17}", sid):
        raise ValueError("Нужен SteamID64.")
    with _lock:
        return _sync(sid)


def _sync(sid):
    cache = home() / "demo-cache-v2" / sid
    found = {}
    for folder in folders():
        try:
            for path in folder.glob("*.dem"):
                try:
                    meta = _fingerprint(path)
                    if meta:
                        found[meta[0]] = path, meta
                except OSError:
                    continue
        except OSError:
            continue
    rows = []
    deadline = time.monotonic() + _timeout
    warnings = set()
    parsed = 0
    for path, meta in sorted(found.values(), key=lambda pair: pair[1][1], reverse=True):
        dest = cache / (meta[-1] + ".json")
        try:
            saved = json.loads(dest.read_text(encoding="utf8"))
            if saved["meta"] != list(meta):
                raise ValueError
            row = saved["row"]
        except (OSError, ValueError, TypeError, KeyError):
            remaining = deadline - time.monotonic()
            if parsed >= _max_new or remaining < 2:
                warnings.add("Остальные демозаписи обработаются при следующем обновлении.")
                continue
            parsed += 1
            status, row = _isolated(path, sid, meta, min(remaining, 25))
            if status == "dependency":
                warnings.add("Для разбора демозаписей нужен demoparser2.")
                break
            if status != "ok":
                warnings.add("Часть демозаписей не удалось прочитать.")
                continue
            try:
                cache.mkdir(parents=True, exist_ok=True)
                tmp = dest.with_suffix(f".{os.getpid()}.tmp")
                tmp.write_text(json.dumps({"row": row, "meta": meta}), encoding="utf8")
                tmp.replace(dest)
            except OSError:
                pass
        if row:
            rows.append(row)
    rows.reverse()
    if any(r["dateSource"] == "file" for r in rows):
        warnings.add("Для части матчей доступна только дата файла.")
    return {"name": "Демозаписи", "rows": rows,
            "rating": next((r["rating"] for r in reversed(rows) if r.get("rating")), None),
            "warning": " ".join(sorted(warnings)), "files": len(found)}
