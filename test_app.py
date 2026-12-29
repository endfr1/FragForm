import unittest
from unittest.mock import patch
import app
import tempfile
from pathlib import Path


class ProfileTests(unittest.TestCase):
    def test_local_file_and_override(self):
        with tempfile.TemporaryDirectory() as base, patch.dict(
                app.os.environ, {"LOCALAPPDATA": base, "STEAM_WEB_API_KEY": ""}):
            with self.assertRaises(ValueError):
                app.read_key()
            path = Path(base) / "FragForm" / "steam.key"
            path.parent.mkdir()
            path.write_text("A" * 32 + "\n", encoding="utf-8-sig")
            self.assertEqual(app.read_key(), "A" * 32)
            app.os.environ["STEAM_WEB_API_KEY"] = "B" * 32
            self.assertEqual(app.read_key(), "B" * 32)

    def test_reject_unsafe_key(self):
        with patch.dict(app.os.environ, {"STEAM_WEB_API_KEY": "fake\nheader"}):
            with self.assertRaises(ValueError):
                app.read_key()

    def test_numbers(self):
        sid = "76561198000000000"
        self.assertEqual(app.resolve(sid), sid)
        self.assertEqual(app.resolve(f"https://steamcommunity.com/profiles/{sid}/"), sid)

    def test_bad_host(self):
        with self.assertRaises(ValueError):
            app.resolve("https://steamcommunity.com.example/id/abc")

    @patch("app.steam")
    def test_steam(self, query):
        query.side_effect = [{"response": {"steamid": "76561198000000000"}},
                             {"playerstats": {"stats": [{"name": key, "value": val}
                                for key, val in [("total_kills", 17), ("total_deaths", 11),
                                                 ("total_kills_ak47", 6), ("total_kills_headshot", 4)]]}}]
        result = app.fetch("https://steamcommunity.com/id/demo/")
        self.assertEqual(result["weapons"], {"ak47": 6})
        self.assertEqual(result["hs"], 4)
        self.assertEqual(result["kills"], 17)
        query.assert_called_with("ISteamUserStats/GetUserStatsForGame/v2", steamid="76561198000000000", appid=730)

    @patch("app.steam", return_value={})
    def test_missing(self, _):
        with self.assertRaises(ValueError):
            app.fetch("76561198000000000")
