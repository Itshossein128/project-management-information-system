"""Regression tests for the deployment's server-local docs credentials."""

import importlib.util
import stat
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path


helper = Path(__file__).resolve().parents[2] / "ops/production/prepare-docs-auth.py"
spec = importlib.util.spec_from_file_location("prepare_docs_auth", helper)
prepare_docs_auth = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare_docs_auth)


class PrepareDocsAuthTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.env = Path(directory.name) / ".env"

    def run_helper(self, bootstrap_password="", **env):
        out = StringIO()
        with redirect_stdout(out):
            prepare_docs_auth.prepare_auth(
                {"services": {"docs": {"environment": env}}}, self.env, bootstrap_password
            )
        return out.getvalue()

    def test_missing_password_stops_before_writing(self):
        self.env.write_text("# keep\n")
        with self.assertRaisesRegex(SystemExit, "require DOCS_PASSWORD"):
            self.run_helper(DOCS_PASSWORD_SCRYPT="invalid")
        self.assertEqual(self.env.read_text(), "# keep\n")

    def test_weak_key_is_replaced_once_without_disclosure(self):
        self.env.write_text(
            "# keep\nDOCS_PASSWORD=fixture-only\n"
            "export DOCS_SESSION_SECRET=weak\nDOCS_SESSION_SECRET=weak\n"
        )
        output = self.run_helper(DOCS_PASSWORD="fixture-only", DOCS_SESSION_SECRET="weak")
        saved = self.env.read_text()
        self.assertTrue(saved.startswith("# keep\nDOCS_PASSWORD=fixture-only\n"))
        self.assertEqual(saved.count("DOCS_SESSION_SECRET="), 1)
        key = saved.strip().splitlines()[-1].split("=", 1)[1]
        self.assertRegex(key, r"^[A-Za-z0-9_-]{64}$")
        self.assertNotIn(key, output)
        self.assertNotIn("fixture-only", output)
        self.assertEqual(stat.S_IMODE(self.env.stat().st_mode), 0o600)
        self.run_helper(DOCS_PASSWORD="fixture-only", DOCS_SESSION_SECRET=key)
        self.assertEqual(self.env.read_text(), saved)

    def test_scrypt_configuration_can_provision_a_key(self):
        self.env.write_text("# keep\n")
        self.run_helper(DOCS_PASSWORD_SCRYPT="fixture-salt:" + "ab" * 32)
        self.assertIn("DOCS_SESSION_SECRET=", self.env.read_text())

    def test_bootstrap_persists_literal_password_without_disclosure(self):
        self.env.write_text("# keep\nexport DOCS_PASSWORD=\n")
        fixture = "۱۲۳-test-${UNCHANGED} # literal"
        output = self.run_helper(bootstrap_password=fixture)
        saved = self.env.read_text()
        self.assertIn(f"DOCS_PASSWORD='{fixture}'\n", saved)
        self.assertEqual(saved.count("DOCS_PASSWORD="), 1)
        self.assertIn("DOCS_SESSION_SECRET=", saved)
        self.assertNotIn(fixture, output)
        self.assertEqual(stat.S_IMODE(self.env.stat().st_mode), 0o600)

    def test_bootstrap_does_not_replace_server_password(self):
        self.env.write_text("DOCS_PASSWORD=existing-test-fixture\n")
        self.run_helper(bootstrap_password="different-fixture", DOCS_PASSWORD="existing-test-fixture")
        self.assertIn("DOCS_PASSWORD=existing-test-fixture\n", self.env.read_text())
        self.assertNotIn("different-fixture", self.env.read_text())

    def test_unsafe_bootstrap_format_leaves_file_intact(self):
        self.env.write_text("# keep\n")
        with self.assertRaisesRegex(SystemExit, "supported single-line value"):
            self.run_helper(bootstrap_password="fixture\nOTHER_VAR=bad")
        self.assertEqual(self.env.read_text(), "# keep\n")
