from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import replays


SID = "76561198000000000"
META = ("123", 1735689600, True, "abcd")


def summary(wins=12, rounds=24, side=3, rank_type=12, rank=8):
    final = {"total_rounds_played": rounds, "team_rounds_total": wins, "team_num": side,
             "kills_total": 10, "deaths_total": 9, "damage_total": 1200,
             "assists_total": 2, "headshot_kills_total": 5}
    kill = {"attacker_steamid": SID, "attacker_team_num": 2, "user_team_num": 3,
            "weapon": "ak47"}
    deaths = [kill, dict(kill, is_warmup_period=True), dict(kill, user_team_num=2),
              dict(kill, attacker_steamid="123")]
    ranks = [{"user_steamid": SID, "rank_type_id": rank_type, "rank_new": rank}]
    return replays._summary(SID, META, "de_ancient", final, deaths, ranks)


class ReplayTests(unittest.TestCase):
    def test_final_team_score_after_swaps(self):
        self.assertEqual(summary()["result"], "D")
        self.assertEqual(summary(13, 22, 2)["result"], "W")
        self.assertEqual(summary(16, 29, 3)["result"], "W")
        self.assertEqual(summary(13, 29, 2)["result"], "L")
        self.assertEqual(summary(None)["result"], "?")
        self.assertEqual(summary(side=1)["result"], "?")

    def test_player_and_source(self):
        row = summary()
        self.assertEqual(row["weapons"], {"ak47": 1})
        self.assertEqual(row["map"], "Ancient")
        self.assertEqual(row["mapRank"], 8)
        self.assertIsNone(row["rating"])
        self.assertEqual(summary(rank_type=11, rank=12345)["rating"], 12345)
        self.assertIsNone(summary(rank_type=11, rank=12345)["mapRank"])

    def test_cache_and_game_detection(self):
        with tempfile.TemporaryDirectory() as base, patch.object(replays, "home", return_value=Path(base)), \
                patch.object(replays, "folders", return_value=[Path(base)]), \
                patch.object(replays, "_isolated", return_value=("ok", summary())) as parse:
            (Path(base) / "old.dem").write_bytes(b"HL2DEMO" + bytes(32))
            self.assertEqual(replays.sync(SID)["files"], 0)
            sample = Path(base) / "match.dem"
            sample.write_bytes(b"PBDEMS2\x00" + bytes(32))
            (Path(base) / "copy.dem").write_bytes(sample.read_bytes())
            self.assertEqual(replays.sync(SID)["files"], 1)
            self.assertEqual(len(replays.sync(SID)["rows"]), 1)
            self.assertEqual(parse.call_count, 1)
            parse.return_value = ("ok", None)
            self.assertEqual(replays.sync("76561198000000001")["rows"], [])
            self.assertEqual(parse.call_count, 2)

    def test_match_info(self):
        with tempfile.TemporaryDirectory() as base:
            path = Path(base) / "test.dem"
            sidecar = Path(str(path) + ".info")
            sidecar.write_bytes(bytes.fromhex("087b1080f0d2bb06"))
            self.assertEqual(replays._metadata(path), ("123", 1735702528))
            sidecar.write_bytes(b"\x08\x80")
            self.assertEqual(replays._metadata(path), (None, None))

    def test_id_validation(self):
        with self.assertRaises(ValueError):
            replays.sync("../../")
