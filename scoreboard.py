"""Read scoreboards only for matches in the active account's archive."""
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import re
import time
import history
import faceit
import leetify
import replays

IDENTIFIER = re.compile(r'[a-zA-Z0-9_-]{1,100}')


@lru_cache(maxsize=1024)
def _elo(player, period):
    if not isinstance(player, str) or not IDENTIFIER.fullmatch(player):
        return None
    try:
        profile = faceit._get('/players/' + player, faceit._key())
        return faceit._int(profile['games']['cs2']['faceit_elo'])
    except (OSError, ValueError, TypeError, KeyError):
        return None


@lru_cache(maxsize=128)
def _rounds(mid):
    return faceit._get('/matches/' + mid + '/stats', faceit._key())['rounds']


def _faceit(mid, arena):
    url = 'https://www.faceit.com/en/cs2/room/' + mid
    game = next((r for r in _rounds(mid) if
                 faceit.arena_name(r['round_stats']['Map']) == faceit.arena_name(arena)), None)
    if not game:
        return dict(players=[], url=url)
    players, ids = [], []
    for n, team in enumerate(game['teams'][:2],1):
        for player in team['players'][:12]:
            stats=player['player_stats']
            try:
                adr=float(stats['ADR'])
            except (ValueError, KeyError, TypeError):
                adr=None
            players.append(dict(name=str(player.get('nickname') or '—')[:80], team=n,
                kills=faceit._int(stats.get('Kills')), deaths=faceit._int(stats.get('Deaths')),
                assists=faceit._int(stats.get('Assists')), hsPercent=faceit._int(stats.get('Headshots %')),
                adr=adr if adr is not None and 0<=adr<=1000 else None,
                ratingLabel='FACEIT Elo'))
            ids.append(player.get('player_id'))
    with ThreadPoolExecutor(max_workers=5) as pool:
        period=int(time.time()//900)
        for p, rating in zip(players, pool.map(lambda i:_elo(i,period),ids)):
            p['rating']=rating
    return dict(players=players,url=url)


@lru_cache(maxsize=128)
def _leet_board(mid):
    match=leetify._get('match',mid,leetify._key())
    if match.get('id')!=mid:
        raise ValueError('Unknown match')
    return leetify._players(match['stats'])


def _leetify(row, fallback=None):
    try:
        players=_leet_board(row['id'])
    except (ValueError,TypeError,AttributeError,KeyError,OSError):
        players=row.get('players',[])
    if len(fallback or [])>len(players):
        players=fallback
    return dict(players=players,url='https://leetify.com/app/match-details/'+row['id']+'/overview')


def _same_game(row, other):
    # Never pair two matches on date alone. Steam times can precede match end.
    return (row['mode']==other['mode'] and faceit.arena_name(row['map'])==faceit.arena_name(other['map'])
            and abs(row['timestamp']-other['timestamp'])<5400
            and all(row.get(k)==other.get(k) for k in ('score','kills','deaths','assists')))


def detail(sid, body):
    if not sid or not re.fullmatch('[0-9]{17}',sid) or not isinstance(body,dict):
        raise ValueError('No account')
    mid, origin, arena = body.get('id'), body.get('origin'), body.get('map')
    if origin=='demos' and isinstance(mid,str) and re.fullmatch(r'demo:[0-9a-f]{1,32}',mid):
        match=next((row for row in replays.sync(sid)['rows']
                    if row['id']==mid and row['map']==arena),None)
        if match is None:
            raise ValueError('Unknown demo')
        return dict(players=match.get('players',[]),url=None)
    if not isinstance(mid,str) or not IDENTIFIER.fullmatch(mid) or not isinstance(arena,str):
        raise ValueError('Invalid match')
    if origin not in ('steam','faceit','leetify'):
        raise ValueError('Invalid source')
    feed=history.read(sid+'-'+origin+'.json',[])
    rows=feed if isinstance(feed,list) else feed.get('rows',[])
    row=next((r for r in rows if r['id']==mid and r['map']==arena),None)
    if row is None:
        raise ValueError('Not archived')
    if origin=='faceit':
        return _faceit(mid,arena)
    if origin=='leetify':
        return _leetify(row)
    matches=[m for m in history.read(sid+'-leetify.json',{}).get('rows',[])
             if m.get('players') and _same_game(row,m)]
    if len(matches)==1:
        return _leetify(matches[0],row.get('players'))
    return dict(players=row.get('players',[]),url=None)
