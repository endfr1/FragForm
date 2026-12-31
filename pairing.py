"""Stable per-install identifier for opt-in loopback extension pairing."""
import secrets
from functools import lru_cache
import history

@lru_cache(maxsize=1)
def identity():
    file = history.folder().parent / 'browser-pair.txt'
    file.parent.mkdir(exist_ok=True,parents=True)
    try:
        with file.open('x', encoding='ascii') as out:
            out.write(secrets.token_hex(32))
    except FileExistsError:
        pass
    return file.read_text(encoding='ascii').strip()
