import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, Mock
import alerts
import history


class AlertTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        p = patch.object(history, 'folder', return_value=Path(folder.name))
        p.start()
        self.addCleanup(p.stop)
        self.sid = "7" * 17
        self.row = dict(id='game', timestamp=101, map='Mirage', result='W',
                        score='13:6', kills=18, deaths=9, assists=0)

    def test_first_run_backfill_and_restart(self):
        old = dict(self.row, id='previous', timestamp=98)
        self.assertEqual([], alerts.discover(self.sid, 'faceit', [old], now=100))
        games = [self.row, dict(old, id='backfill')]
        self.assertEqual([('faceit', self.row, 1456)], alerts.discover(
            self.sid, 'faceit', games, 1456, now=102))
        self.assertEqual([], alerts.discover(self.sid, 'faceit', games, now=105))
        self.assertEqual([], alerts.discover('8'*17, 'faceit', games, now=105))
        self.assertEqual([], alerts.discover(self.sid, 'steam', games, now=105))

    def test_poller(self):
        stop, queue = Mock(), Mock()
        stop.is_set.side_effect = [False, False, False, True]
        with patch.object(history, "profile", return_value=self.sid), patch.object(
            history, "external", return_value={"rows": []}) as fetch, patch.object(
            alerts.time, "monotonic", side_effect=[0, 80, 130, 130]):
            alerts.poll(stop, queue)
            self.assertEqual(fetch.call_count, 2)
            queue.put.assert_not_called()

    def test_text(self):
        t = alerts.summary("faceit", self.row, 1456, True)
        self.assertEqual(t[0], "FACEIT")
        self.assertIn("Win", t[1])
        self.assertIn("18 / 9 / 0", t[2])
        self.assertIn("1456", t[2])
        self.assertIn("Победа", alerts.summary("steam", self.row, None, False)[1])
