if __name__ == '__main__':
    import multiprocessing
    multiprocessing.freeze_support()
"""Local, read-only Steam proxy. No dependencies outside Python 3.10+."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, HTTPRedirectHandler, build_opener
from urllib.error import HTTPError
import json
import os
import re
import webbrowser
import history
import pairing
import scoreboard
import valve

ROOT = Path(__file__).resolve().parent
FILES = {"/leetify.png": ("leetify.png", "image/png"), "/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
         "/style.css": ("style.css", "text/css"), "/icon.svg": ("icon.svg", "image/svg+xml"),
         "/preview.png": ("preview.png", "image/png"), "/example.csv": ("example.csv", "text/csv")}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read_key():
    key = os.getenv("STEAM_WEB_API_KEY", "").strip()
    base = os.getenv("LOCALAPPDATA")
    if not key and base:
        try:
            file = Path(base) / "FragForm" / "steam.key"
            if file.stat().st_size <= 1024:
                key = file.read_text(encoding="utf-8-sig").strip()
        except (OSError, UnicodeError):
            pass
    if not key:
        raise ValueError(r"Сохраните ключ Steam в %LOCALAPPDATA%\FragForm\steam.key или задайте STEAM_WEB_API_KEY.")
    if not re.fullmatch(r'[A-Za-z0-9]{16,128}', key):
        raise ValueError("В файле steam.key должен быть только ключ без кавычек или подписи.")
    return key


def steam(endpoint, **params):
    key = read_key()
    req = Request(f"https://api.steampowered.com/{endpoint}/?{urlencode(params)}",
                  headers={"x-webapi-key": key})
    with build_opener(NoRedirect).open(req, timeout=10) as r:
        return json.loads(r.read(2_000_000))


def resolve(value):
    value = value.strip()
    if re.fullmatch(r"[0-9]{17}", value):
        return value
    url = urlsplit(value)
    if url.scheme == "https" and url.netloc == "steamcommunity.com":
        match = re.fullmatch(r"/profiles/([0-9]{17})/?", url.path)
        if match:
            return match[1]
        match = re.fullmatch(r"/id/([A-Za-z0-9_-]{1,64})/?", url.path)
        if match:
            obj = steam("ISteamUser/ResolveVanityURL/v1", vanityurl=match[1])
            sid = obj.get("response", {}).get("steamid", "")
            if re.fullmatch(r"[0-9]{17}", sid):
                return sid
            raise ValueError("Профиль с таким адресом не найден.")
    raise ValueError("Нужны 17 цифр SteamID64 или полная ссылка https://steamcommunity.com/id/… либо /profiles/…")


def fetch(value):
    sid = resolve(value)
    data = steam("ISteamUserStats/GetUserStatsForGame/v2", steamid=sid, appid=730)
    stats = {s["name"]: s["value"] for s in data.get("playerstats", {}).get("stats", [])
             if isinstance(s.get("value"), int) and s["value"] >= 0}
    if not {"total_kills", "total_deaths"} <= stats.keys():
        raise ValueError("Steam не вернул статистику. Проверьте доступ к игровым данным профиля.")
    result = {"id": sid, "kills": stats["total_kills"], "deaths": stats["total_deaths"],
              "hs": stats.get("total_kills_headshot"), "wins": stats.get("total_matches_won"),
              "matches": stats.get("total_matches_played"), "rounds": stats.get("total_rounds_played"),
              "mvp": stats.get("total_mvps"), "damage": stats.get("total_damage_done"),
              "seconds": stats.get("total_time_played"), "shots": stats.get("total_shots_fired"),
              "hits": stats.get("total_shots_hit"), "defuses": stats.get("total_defused_bombs"),
              "plants": stats.get("total_planted_bombs"),
              "weapons": {k[12:]: v for k, v in stats.items() if k.startswith("total_kills_")
                          and k[12:] in "ak47 m4a1 awp usp deagle famas p90 glock aug galilar mac10 ssg08 mp9".split()}}
    return result


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, data, mime="application/json"):
        if not isinstance(data, bytes):
            data = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; object-src 'none'")
        self.end_headers()
        self.wfile.write(data)

    def valid(self):
        host = f"127.0.0.1:{self.server.server_port}"
        return self.headers.get("Host") == host and self.headers.get("Origin", f"http://{host}") == f"http://{host}"

    def do_GET(self):
        if self.valid() and self.path == "/profile":
            return self.reply(200, {"id": history.profile(), "pair": pairing.identity()})
        if not self.valid() or self.path not in FILES:
            return self.reply(404, {})
        file, mime = FILES[self.path]
        self.reply(200, (ROOT / file).read_bytes(), mime)

    def do_POST(self):
        if not self.valid() or self.path not in ("/steam", "/sync", "/history", "/match") or self.headers.get("Content-Type") != "application/json":
            return self.reply(403, {})
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 1 <= length <= (500000 if self.path == "/history" else 1024):
                return self.reply(413, {})
            body = json.loads(self.rfile.read(length))
            if self.path == "/match":
                if self.headers.get("Origin") != f"http://127.0.0.1:{self.server.server_port}":
                    return self.reply(403, {})
                try:
                    return self.reply(200, scoreboard.detail(history.profile(), body))
                except (KeyError, AttributeError, TypeError, ValueError, OSError):
                    return self.reply(400, {"error": "Match unavailable"})
            account = body["profile"]
            if self.path == "/sync":
                sid = resolve(account)
                result = history.sync(sid)
                result['valve'] = valve.sync(sid, history.folder(), read_key)
                history.save("player.json",sid)
                return self.reply(200,result)
            if self.path == "/history":
                if (account != history.profile() or self.headers.get("Origin") != f"http://127.0.0.1:{self.server.server_port}"
                        or resolve(body['owner']) != account):
                    return self.reply(403,{})
                return self.reply(200,{"count":history.import_rows(account,body["entries"])})
            self.reply(200, fetch(account))
        except HTTPError as error:
            msg = "Проверьте ключ Steam и доступ к статистике профиля." if error.code == 403 else "Steam не вернул данные. Проверьте профиль или попробуйте позже."
            self.reply(502, {"error": msg})
        except (OSError, json.JSONDecodeError, KeyError, TypeError, AttributeError):
            self.reply(502, {"error": "Нет ответа от Steam. Проверьте соединение и профиль."})
        except ValueError as exc:
            self.reply(400, {"error": str(exc)})


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(url, flush=True)
        if not os.getenv("NO_BROWSER"):
            webbrowser.open(url)
        server.serve_forever()
