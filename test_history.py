from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from tempfile import TemporaryDirectory
import history

class History(TestCase):
    def setUp(self):
        temp=TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root=patch('history.folder',return_value=Path(temp.name))
        root.start()
        self.addCleanup(root.stop)
        self.sid='76561198000000000'
        self.row=['2026-01-11 16:45:00','Premier','Ancient',12,4,10,33,13,8]

    def test_history(self):
        self.assertEqual(history.import_rows(self.sid,[self.row]*2),1)
        early=self.row.copy()
        early[0]='2022-01-11 16:45:00'
        self.assertEqual(history.import_rows(self.sid,[early]),1)
        match=history.read(self.sid+'-steam.json')[0]
        self.assertEqual((match['result'],match['hsPercent'],match['assists']),('W',33,4))
        self.assertIsNone(match['damage'])

    def test_broken(self):
        with self.assertRaises(ValueError):history.import_rows('../',[])
        with self.assertRaises(ValueError):history.import_rows(self.sid,[self.row[:-1]+[-1]])

    @patch('history.replays.sync',return_value={'rows':[]})
    @patch('history.leetify.sync',side_effect=FileNotFoundError)
    @patch('history.faceit.sync',side_effect=OSError)
    def test_isolated(self,*args):
        history.import_rows(self.sid,[self.row])
        feeds=history.sync(self.sid)['feeds']
        self.assertEqual(len(feeds['steam']['rows']),1)
        self.assertEqual(len(history.sync('76561198000000001')['feeds']['steam']['rows']),0)
        self.assertTrue(feeds['faceit']['status'])
