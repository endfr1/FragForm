import os
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import leetify


SID = "76560000000000000"
PLAYER = dict(steam64_id=SID, initial_team_number=3, total_kills=18,
              total_deaths=14, total_assists=6, total_hs_kills=9, total_damage=1810)
MATCH = dict(id="a", data_source="matchmaking", finished_at="2025-02-12T20:00:00Z",
             map_name="de_nuke", stats=[{"steam64_id": "other"}, PLAYER],
             team_scores=[{"team_number": 2, "score": 7}, {"team_number": 3, "score": 13}])
PROFILE = dict(steam64_id=SID, ranks={"premier": 14001},
               recent_matches=[dict(id="a", rank_type="premier", rank=12300)])


class LeetifyTests(unittest.TestCase):
    def test_two_requests_only(self):
        matches = [MATCH, MATCH, dict(MATCH, id="b", data_source="faceit"),
                   dict(MATCH, id="c", finished_at="2021-01-12T10:33:22Z"),
                   dict(MATCH, id="d", stats=[])]
        with patch.object(leetify, "_key", return_value="test"), patch.object(
                leetify, "_get", side_effect=[PROFILE, matches]) as get:
            result = leetify.sync(SID)
        self.assertEqual([c.args[0] for c in get.call_args_list], ["profile", "profile/matches"])
        self.assertEqual(result["rating"], 14001)
        self.assertTrue(result["profile_url"].endswith(SID))
        row, = result["rows"]
        self.assertEqual((row["map"], row["result"], row["adr"], row["rating"]),
                         ("Nuke", "W", 90.5, 12300))
        self.assertEqual(row["hs"], 9)

    def test_no_fabricated_rank_or_metrics(self):
        row = leetify._row(dict(MATCH, team_scores=[], stats=[
            dict(PLAYER, rounds_won=12, rounds_lost=12, total_hs_kills=None, total_damage=None)
        ]), SID, {"a": {"rank_type": "competitive", "rank": 15}})
        self.assertEqual(row["result"], "D")
        for key in ("rating", "damage", "hs", "adr"):
            self.assertIsNone(row[key])

    def test_missing_key(self):
        with patch.dict(os.environ, {}, clear=True), self.assertRaises(FileNotFoundError):
            leetify.sync(SID)

    def test_limit(self):
        with patch.object(leetify, "build_opener") as opener:
            opener.return_value.open.side_effect = HTTPError("", 429, "", {}, None)
            with self.assertRaisesRegex(ValueError, "лимит"):
                leetify._get("profile", SID, "test")
            self.assertEqual(opener.return_value.open.call_count, 1)


if __name__ == "__main__":
    unittest.main()
