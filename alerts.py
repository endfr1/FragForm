"""Poll the player's FACEIT feed and observe the locally imported Steam archive."""
import time
import history
import faceit


def discover(sid, source, rows, elo=None, now=None):
    """Mark on disk before display, skipping older imports and the initial archive."""
    now = int(time.time()) if now is None else now
    file = f"{sid}-{source}-alerts.json"
    with history.LOCK:
        state = history.read(file)
        first = not isinstance(state, dict) or "start" not in state
        if first:
            state = {"start": now, "seen": []}
        seen = set(state["seen"])
        out = []
        for row in sorted(rows, key=lambda r: r["timestamp"]):
            key = [row["id"], row["map"]]
            tag = "|".join(key)
            if row["timestamp"] < state["start"] or tag in seen:
                continue
            seen.add(tag)
            state["seen"].append(tag)
            if not first:
                out.append((source, row, elo))
        if first or out:
            history.save(file, state)
        return out


def poll(stop, queue):
    next_fetch, previous = 0, None
    while not stop.is_set():
        try:
            sid = history.profile()
            if sid:
                for item in discover(sid, "steam", history.read(sid + "-steam.json", [])):
                    queue.put((sid, *item))
                if sid != previous or time.monotonic() >= next_fetch:
                    previous, next_fetch = sid, time.monotonic() + 125
                    data = history.external(faceit, sid)
                    for item in discover(sid, "faceit", data["rows"], data.get("rating")):
                        queue.put((sid, *item))
        except (OSError, KeyError, TypeError, ValueError):
            # A transient provider or disk error must not end the notification loop.
            pass
        stop.wait(5)


def summary(source, row, elo, english):
    result = {"W": ("Победа", "Win"), "L": ("Поражение", "Loss"),
              "D": ("Ничья", "Draw")}.get(row.get("result"), ("Матч", "Match"))
    title = "FACEIT" if source == "faceit" else "Steam · " + row.get("mode", "CS2")
    line = f"{result[int(english)]}   {row.get('score') or '—'}   ·   {row['map']}"
    stats = "K / D / A    " + " / ".join(
        str(row[k]) if row.get(k) is not None else "—" for k in ("kills", "deaths", "assists"))
    if elo is not None:
        stats += f"     ·     Elo {elo}"
    return title, line, stats
