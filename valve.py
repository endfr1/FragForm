"""Follow the signed-in player's forward-only Valve share-code stream."""
import json
import re
import time
from pathlib import Path
from threading import Lock
from urllib.request import Request, HTTPRedirectHandler, build_opener
from urllib.parse import urlencode
from urllib.error import HTTPError

CODE = re.compile(r'CSGO(?:-[A-Za-z0-9]{5}){5}')
AUTH = re.compile(r'[A-Za-z0-9]{3,8}(?:-[A-Za-z0-9]{3,8}){2,5}')
LOCK = Lock()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def advance(key, sid, auth, code):
    query = urlencode(dict(steamid=sid, steamidkey=auth, knowncode=code))
    req = Request('https://api.steampowered.com/ICSGOPlayers_730/GetNextMatchSharingCode/v1/?'+query,
                  headers={'x-webapi-key':key, 'Accept':'application/json'})
    with build_opener(NoRedirect).open(req,timeout=8) as resp:
        if resp.status==202:
            return None
        value = json.loads(resp.read(32768))['result']['nextcode']
        if value == 'n/a':
            return None
        if not isinstance(value,str) or not CODE.fullmatch(value):
            raise ValueError("Unexpected match code")
        return value


def sync(sid, folder, read_key):
    if not re.fullmatch('[0-9]{17}',sid):
        raise ValueError('SteamID')
    secret = folder.parent / (sid+'.auth')
    if not secret.is_file():
        return {'state':'off','message':'Код истории Valve не подключён.'}
    with LOCK:
        try:
            auth, first = secret.read_text(encoding='utf-8-sig').split()
            if not AUTH.fullmatch(auth) or not CODE.fullmatch(first):
                raise ValueError()
            key=read_key()
        except (OSError,ValueError):
            return {'state':'error','message':'Проверьте ключ Steam, код доступа и код матча.'}
        path = folder / (sid+'-matches.json')
        try:
            saved=json.loads(path.read_text(encoding='utf8'))
            if saved['codes'][0]!=first:
                raise ValueError()
            if 0<=time.time()-saved['checked']<900:
                return saved['result']
            codes=saved['codes']
        except (OSError,KeyError,ValueError,IndexError,TypeError):
            codes=[first]
        msg='Новых кодов матчей пока нет.'
        state='ready'
        try:
            before=len(codes)
            for _ in range(5):
                item=advance(key,sid,auth,codes[-1])
                if not item or item in codes:
                    break
                codes.append(item)
                time.sleep(1)
            if len(codes)>before:
                msg=f'Получено новых кодов: {len(codes)-before}.'
        except HTTPError as exc:
            state='error'
            msg={403:'Valve отклонила доступ. Проверьте ключи.',412:'Valve просит свежий код последнего матча.',
                 429:'Достигнут лимит Valve. Повтор через 15 минут.'}.get(exc.code,'Valve не вернула следующий матч.')
        except (OSError,ValueError,KeyError,TypeError):
            state='error'
            msg='Нет ответа от Valve. Локальная история сохранена.'
        result={'state':state,'message':msg,'count':len(codes)-1}
        folder.mkdir(parents=True,exist_ok=True)
        tmp=path.with_suffix('.tmp')
        tmp.write_text(json.dumps(dict(codes=codes,checked=time.time(),result=result)),encoding='utf8')
        tmp.replace(path)
        return result
