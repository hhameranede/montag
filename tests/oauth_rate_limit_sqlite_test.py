import re
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUTH_SOURCE = (ROOT / "server/auth.js").read_text()
WORKER_SOURCE = (ROOT / "worker.js").read_text()
MIGRATION = ROOT / "migrations/0006_oauth_start_rate_limits.sql"


def extract_rate_limit_sql():
    match = re.search(
        r"env\\.DB\\.prepare\\(\\s*`(?P<sql>\\s*INSERT INTO oauth_start_rate_limits.*?RETURNING request_count)`\\s*\\)\\s*\\.bind",
        AUTH_SOURCE,
        re.DOTALL,
    )
    if not match:
        raise AssertionError("Could not locate the production OAuth rate-limit SQL")
    return match.group("sql")


def extract_cleanup_sql():
    match = re.search(
        r'env\\.DB\\.prepare\\("(DELETE FROM oauth_start_rate_limits WHERE window_start <= \\?)"\\)',
        WORKER_SOURCE,
    )
    if not match:
        raise AssertionError("Could not locate the production OAuth rate-limit cleanup SQL")
    return match.group(1)


class OAuthRateLimitSQLiteTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(MIGRATION.read_text())
        self.rate_limit_sql = extract_rate_limit_sql()
        self.cleanup_sql = extract_cleanup_sql()
        self.limit = int(re.search(r"const OAUTH_START_RATE_LIMIT = (\\d+);", AUTH_SOURCE).group(1))
        self.window_ms = int(re.search(r"const OAUTH_START_WINDOW_MS = (\\d+) \\* 60 \\* 1000;", AUTH_SOURCE).group(1))

    def tearDown(self):
        self.db.close()

    def consume(self, ip_hash, now_ms):
        window_start = (now_ms // self.window_ms) * self.window_ms
        return self.db.execute(
            self.rate_limit_sql, (ip_hash, window_start, self.limit)
        ).fetchone()

    def test_twenty_attempts_allowed_and_twenty_first_rejected_without_increment(self):
        now = 1_800_000_000_000
        for expected_count in range(1, self.limit + 1):
            row = self.consume("hashed-ip-a", now)
            self.assertEqual(row[0], expected_count)

        self.assertIsNone(self.consume("hashed-ip-a", now))
        stored_count = self.db.execute(
            "SELECT request_count FROM oauth_start_rate_limits WHERE ip_hash = ?",
            ("hashed-ip-a",),
        ).fetchone()[0]
        self.assertEqual(stored_count, self.limit)

    def test_next_fixed_ten_minute_window_resets_to_one(self):
        now = 1_800_000_000_000
        for _ in range(self.limit):
            self.assertIsNotNone(self.consume("hashed-ip-a", now))

        next_window = now + self.window_ms
        self.assertEqual(self.consume("hashed-ip-a", next_window)[0], 1)
        self.assertEqual(
            self.db.execute(
                "SELECT request_count FROM oauth_start_rate_limits WHERE ip_hash = ?",
                ("hashed-ip-a",),
            ).fetchone()[0],
            1,
        )

    def test_distinct_ip_hashes_have_independent_buckets(self):
        now = 1_800_000_000_000
        for _ in range(self.limit):
            self.assertIsNotNone(self.consume("hashed-ip-a", now))
        self.assertEqual(self.consume("hashed-ip-b", now)[0], 1)

    def test_login_and_connect_share_the_same_rate_limit_helper(self):
        self.assertRegex(AUTH_SOURCE, r"beginGoogleLogin\\(request, env\\).*?beginGoogleOAuth\\(request, env, \"login\"\\)",)
        self.assertRegex(AUTH_SOURCE, r"beginGoogleConnect\\(request, env, session\\).*?beginGoogleOAuth\\(request, env, \"connect\", session\\.user\\.id\\)",)
        self.assertIn("consumeOAuthStartRateLimit(env, request)", AUTH_SOURCE)

    def test_cleanup_deletes_at_24_hour_boundary_and_retains_newer_rows(self):
        now = 2 * 24 * 60 * 60 * 1000
        cutoff = now - 24 * 60 * 60 * 1000
        self.db.executemany(
            "INSERT INTO oauth_start_rate_limits (ip_hash, window_start, request_count) VALUES (?, ?, 1)",
            [("expired-at-boundary", cutoff), ("newer-than-boundary", cutoff + 1)],
        )
        self.db.execute(self.cleanup_sql, (cutoff,))
        remaining = {
            row[0]
            for row in self.db.execute("SELECT ip_hash FROM oauth_start_rate_limits")
        }
        self.assertEqual(remaining, {"newer-than-boundary"})


if __name__ == "__main__":
    unittest.main()
