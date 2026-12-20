"""Validate production docs credentials and provision a server-local session key."""

import json
import re
import secrets
import sys
import tempfile
from pathlib import Path


SESSION_KEY = "DOCS_SESSION_SECRET"
SESSION_ASSIGNMENT = re.compile(r"^\s*(?:export\s+)?DOCS_SESSION_SECRET\s*=")


def prepare_auth(config, path):
    env = config["services"]["docs"]["environment"]
    password = (env.get("DOCS_PASSWORD") or "").strip()
    password_digest = (env.get("DOCS_PASSWORD_SCRYPT") or "").strip()
    salt, separator, digest = password_digest.partition(":")
    if not password and not (
        salt and separator and len(digest) >= 64 and len(digest) % 2 == 0
        and re.fullmatch(r"[0-9a-fA-F]+", digest)
    ):
        raise SystemExit(
            "Production docs require DOCS_PASSWORD or a valid DOCS_PASSWORD_SCRYPT in the server .env."
        )

    current_key = (env.get(SESSION_KEY) or "").strip()
    if len(current_key) >= 32:
        print("Docs credentials checked; existing session key retained.")
        return

    lines = [
        line for line in path.read_text().splitlines()
        if not SESSION_ASSIGNMENT.match(line)
    ]
    lines.append(f"{SESSION_KEY}={secrets.token_urlsafe(48)}")
    # NamedTemporaryFile creates the replacement with private permissions.
    with tempfile.NamedTemporaryFile(
        mode="w", dir=path.parent, encoding="utf-8", delete=False,
    ) as file:
        temporary = Path(file.name)
        try:
            file.write("\n".join(lines) + "\n")
            file.flush()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
    print("Docs credentials checked; a session key was generated on the server.")


if __name__ == "__main__":
    prepare_auth(json.load(sys.stdin), Path(".env"))
