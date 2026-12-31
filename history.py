"""Offline CS2 history, isolated per player. Never persist API credentials."""
import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from threading import RLock
from urllib.error import HTTPError

import faceit
import leetify
import replays

LOCK = RLock()
START = 1695859200  # 28 Sep 2023 UTC, conservative cutoff
def folder():
    base = os.environ.get('LOCALAPPDATA') or str(Path.home() / '.local/share')
    return Path(base) / 'FragForm' / 'history-v2'

def read(name, default=None):
    try:
        return json.loads((folder()/name).read_text(encoding='utf8'))
    except (OSError, ValueError):
        return default

def save(name, value):
    with LOCK:
        folder().mkdir(parents=True, exist_ok=True)
        file = folder()/name
        tmp = file.with_suffix('.tmp')
        tmp.write_text(json.dumps(value, ensure_ascii=False), encoding='utf8')
        tmp.replace(file)

def profile():
    sid = read('player.json')
    return sid if isinstance(sid, str) and re.fullmatch('[0-9]{17}', sid) else None

def steam_players(players):
    if not isinstance(players, list) or len(players)>24:
        raise ValueError('Invalid roster')
    result=[]
    for p in players:
        if not isinstance(p,dict) or not isinstance(p.get('name'),str) or not 1<=len(p['name'])<=80:
            raise ValueError('Invalid player')
        if type(p.get('team')) is not int or p['team'] not in (1,2):
            raise ValueError('Invalid team')
        row=dict(name=p['name'],team=p['team'],adr=None,rating=None,ratingLabel=None)
        for stat in ('kills','assists','deaths','hsPercent'):
            v=p.get(stat)
            if v is not None and (type(v) is not int or not 0<=v<=(100 if stat=='hsPercent' else 999)):
                raise ValueError('Invalid stat')
            row[stat]=v
        result.append(row)
    return result

def import_rows(sid, entries):
    if not re.fullmatch('[0-9]{17}', sid) or not isinstance(entries,list) or len(entries)>2000:
        raise ValueError('Неверный формат истории.')
    with LOCK:
        name = sid+'-steam.json'
        rows = {m['id']:m for m in read(name, [])}
        for row in entries:
            if not isinstance(row,list) or len(row) not in (9,10):
                raise ValueError('Invalid scoreboard')
            date,mode,arena,k,a,d,h,x,y = row[:9]
            when = datetime.strptime(date, '%Y-%m-%d %H:%M:%S').replace(tzinfo=timezone.utc)
            t = int(when.timestamp())
            if not START <= t <= time.time()+300:
                continue
            if mode not in ('Premier','Competitive','Wingman') or not isinstance(arena,str) or not 1<=len(arena)<=60:
                raise ValueError('Проверьте карту и режим.')
            if not all(type(n) is int and 0<=n<=999 for n in [k,a,d,x,y]) or (h is not None and (type(h) is not int or not 0<=h<=100)):
                raise ValueError('Проверьте показатели матча.')
            mid = f'valve-{t}'
            players=steam_players(row[9]) if len(row)==10 else []
            players=players or rows.get(mid,{}).get('players',[])
            rows[mid]=dict(id=mid,timestamp=t,date=date[:10],mode=mode,map=arena,kills=k,
                players=players,
                deaths=d,assists=a,hs=None,hsPercent=h,rounds=x+y,damage=None,score=f'{x}:{y}',
                result='W' if x>y else 'L' if x<y else 'D')
        save(name, sorted(rows.values(), key=lambda m:m['timestamp'])[-5000:])
        return len(rows)

def external(module, sid):
    name = module.__name__
    file = sid+'-'+name+'.json'
    old = read(file, {})
    if old and 0<=time.time()-old.get('updated',0)<(120 if name=='faceit' else 900):
        return old
    try:
        feed=module.sync(sid)
    except FileNotFoundError:
        return {'rows':[], 'status':'Ключ не подключён'}
    except (HTTPError, OSError, ValueError, TypeError, KeyError, AttributeError) as err:
        reason = 'Лимит запросов' if getattr(err,'code',0)==429 else 'Нет ответа. Проверьте доступ к профилю и ключ'
        return {**old,'rows':old.get('rows',[]),'status':reason + (' · показан архив' if old else '')}
    combined = {}
    for m in old.get('rows',[])+feed['rows']:
        if START <= m['timestamp'] <= time.time()+300:
            combined[(m['id'],m['map'])]=m
    feed['rows']=sorted(combined.values(),key=lambda m:m['timestamp'])[-5000:]
    feed['updated']=int(time.time())
    save(file,feed)
    return feed

def sync(sid):
    if not re.fullmatch('[0-9]{17}',sid):
        raise ValueError('Неверный SteamID64.')
    with ThreadPoolExecutor(3) as pool:
        a=pool.submit(external,faceit,sid)
        b=pool.submit(external,leetify,sid)
        c=pool.submit(replays.sync,sid)
        try:
            demos=c.result()
        except (RuntimeError, OSError, ValueError):
            demos={'rows':[], 'warning':'Не удалось прочитать папку демозаписей.'}
        feeds={'steam':{'name':'Steam','rows':read(sid+'-steam.json',[])},
               'demos':demos,'faceit':a.result(),'leetify':b.result()}
    for key,feed in feeds.items():
        for m in feed['rows']:
            m.pop('players',None)
            m['origin']=key
    result=dict(id=sid,feeds=feeds)
    # Optional personal note. Never query CSStats or treat a past peak as current.
    note=read(sid+'-premier-note.json', {})
    if (isinstance(note,dict) and type(note.get('best')) is int and 0<note['best']<=99999
            and type(note.get('season')) is int and 0<note['season']<=99
            and isinstance(note.get('asOf'),str) and re.fullmatch(r'20\d\d-\d\d-\d\d',note['asOf'])):
        result['premierNote']={k:note[k] for k in ('best','season','asOf')}
    return result
