import os
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import faceit

SID = "7" * 17
PROFILE = {"player_id": "player", "games": {
    "cs2": {"faceit_elo": 1385, "skill_level": 6, "game_player_id": SID},
    "csgo": {"faceit_elo": 800},
}}


def fixture(i, **fields):
    return {"stats": {"Match Id": f"m{i}", "Match Finished At": str(1710000000000 - i * 1000),
                      "Map": "de_mirage", "Result": "1", "Kills": "15", "Deaths": "11",
                      "Headshots": "6", "Assists": "3", "Rounds": "20", "ADR": "74.5", **fields}}


@patch.dict(os.environ, {"FACEIT_API_KEY": "fixture"}, clear=True)
class FaceitTest(unittest.TestCase):
    def test_series_maps(self):
        page = {"items": [fixture(2, Map="de_dust2"), fixture(2, Map="Dust II"),
                          fixture(2, Map="de_ancient"), fixture(1, Map="cs_office")]}
        with patch.object(faceit, "_get", side_effect=[PROFILE, page]):
            matches = faceit.sync(SID)["rows"]
        self.assertEqual([m["map"] for m in matches], ["Dust II", "Ancient", "Office"])

    def test_no_key_no_calls(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(faceit, "_get") as get:
            with self.assertRaises(FileNotFoundError):
                faceit.sync(SID)
            get.assert_not_called()

    def test_pagination(self):
        pages = [{"items": [fixture(i) for i in range(n, n+100)]} for n in (0, 100, 200)]
        with patch.object(faceit, "_get", side_effect=[
            PROFILE, *pages, {"items": [fixture(299), fixture(300)]}]) as get:
            data = faceit.sync(SID)
        self.assertEqual((data["name"], data["rating"], data["level"]), ("FACEIT", 1385, 6))
        self.assertEqual(len(data["rows"]), 301)
        self.assertEqual(data["rows"][0]["id"], "m300")
        self.assertEqual(data["rows"][-1]["timestamp"], 1710000000)
        self.assertEqual(data["rows"][-1]["date"], "2024-03-09")
        self.assertEqual(get.call_args_list[0].kwargs, {"game": "cs2", "game_player_id": SID})
        self.assertEqual(get.call_args_list[1].args[0], "/players/player/games/cs2/stats")
        self.assertEqual([c.kwargs["offset"] for c in get.call_args_list[1:]], [0, 100, 200, 0])
        self.assertEqual(get.call_args.kwargs["to"], 1710000000000 - 299000 - 1)

    def test_unavailable_data(self):
        items = [fixture(1, Game="csgo"), fixture(2, Kills=""), None,
                 fixture(3, **{"Result": "0", "Rounds": None, "Final Score": "12 / 12",
                               "Damage": "1800", "ADR": None, "Headshots": None})]
        with patch.object(faceit, "_get", side_effect=[PROFILE, {"items": items}]):
            row, = faceit.sync(SID)["rows"]
        self.assertEqual((row["rounds"], row["result"], row["adr"], row["map"]), (24, "D", 75, "Mirage"))
        self.assertIsNone(row["hs"])

    def test_repeated_page(self):
        page = {"items": [fixture(i) for i in range(100)]}
        with patch.object(faceit, "_get", side_effect=[PROFILE, page, page]):
            self.assertEqual(len(faceit.sync(SID)["rows"]), 100)

    def test_no_csgo_fallback(self):
        with patch.object(faceit, "_get", return_value={"player_id": "player", "games": {"csgo": {}}}):
            with self.assertRaises(ValueError):
                faceit.sync(SID)

    def test_no_rate_limit_retry(self):
        with patch.object(faceit, "_get", side_effect=HTTPError("", 429, "", {}, None)) as get:
            with self.assertRaises(HTTPError):
                faceit.sync(SID)
            self.assertEqual(get.call_count, 1)
