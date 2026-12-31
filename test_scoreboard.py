import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import history
import scoreboard


class ScoreboardTests(unittest.TestCase):
    def setUp(self):
        folder=TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        location=patch('history.folder', return_value=Path(folder.name))
        location.start()
        self.addCleanup(location.stop)
        self.sid='76560000000000000'
        self.raw=['2025-02-01 00:00:00','Premier','Ancient',11,5,7,30,13,10]
        self.player=dict(name='Player',team=1,kills=11,deaths=7,assists=5,hsPercent=30)

    def test_steam_upgrade_and_legacy(self):
        history.import_rows(self.sid,[self.raw+[[self.player]], self.raw])
        row=history.read(self.sid+'-steam.json')[0]
        board=scoreboard.detail(self.sid,dict(row,origin='steam'))
        self.assertEqual(board['players'][0]['name'],'Player')
        with self.assertRaises(ValueError):
            history.import_rows(self.sid,[self.raw+[[dict(self.player,hsPercent=101)]]])

    @patch('scoreboard._faceit')
    def test_only_archived(self,get):
        for mid in ('../../abc','missing'):
            with self.assertRaises(ValueError):
                scoreboard.detail(self.sid,dict(id=mid,origin='faceit',map='Mirage'))
        get.assert_not_called()

    @patch('scoreboard._elo',return_value=1600)
    @patch('scoreboard._rounds')
    def test_faceit(self,rounds,elo):
        p=dict(nickname='Test',player_id='ABC',player_stats={'Kills':'15','ADR':'60.4'})
        rounds.return_value=[dict(round_stats={'Map':'de_mirage'},teams=[dict(players=[p])])]
        row=dict(id='1-game',map='Mirage')
        history.save(self.sid+'-faceit.json',dict(rows=[row]))
        player=scoreboard.detail(self.sid,dict(row,origin='faceit'))['players'][0]
        self.assertEqual((player['rating'],player['kills'],player['adr']),(1600,15,60.4))

    @patch('scoreboard._leet_board',side_effect=OSError)
    def test_leetify_failure_preserves_steam(self, get):
        self.assertEqual(scoreboard._leetify(dict(id='abc'),[self.player])['players'],[self.player])

    @patch('scoreboard.replays.sync')
    def test_demo(self,sync):
        tick=dict(name='Test',steamid=self.sid,team_num=3,total_rounds_played=20,
                  kills_total=10,headshot_kills_total=6,damage_total=1500)
        players=scoreboard.replays._scoreboard([tick,dict(tick,team_num=1)],[
            dict(user_steamid=self.sid,rank_type_id=12,rank_new=10)])
        sync.return_value=dict(rows=[dict(id='demo:abc',map='Ancient',players=players)])
        request=dict(origin='demos',id='demo:abc',map='Ancient')
        p,=scoreboard.detail(self.sid,request)['players']
        self.assertEqual((p['team'],p['rating'],p['adr'],p['hsPercent']),(3,10,75,60))
        with self.assertRaises(ValueError):
            scoreboard.detail(self.sid,dict(request,map='Train'))
