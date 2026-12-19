#!/usr/bin/env python3
"""Read-only local Streamable HTTP MCP server for Velora knowledge and PMI page locator."""
from __future__ import annotations

import argparse
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
CLI_SCRIPT = ROOT / "scripts" / "knowledge" / "cli.py"
PMI_PAGES_SCRIPT = ROOT / "scripts" / "knowledge" / "pmi_pages.py"

PROTOCOL_VERSION = "2025-06-18"
SERVER_INFO = {"name": "velora-knowledge-mcp", "version": "0.1.0"}
MAX_REQUEST_BYTES = 128 * 1024
MAX_QUERY_CHARS = 2000
MAX_TIMEOUT_SECONDS = 90

TOOLS: list[dict[str, Any]] = [
    {
        "name": "velora_knowledge_status",
        "description": "Return freshness, mode (hybrid/lexical), embedding model, and indexing job status for the Velora knowledge index.",
        "inputSchema": {
            "type": "object",
            "additionalProperties": False,
            "properties": {},
        },
    },
    {
        "name": "velora_knowledge_context",
        "description": "Retrieve grounded project context bundle (stakeholder docs, specs, PMI notes, and code references) from the Velora knowledge index.",
        "inputSchema": {
            "type": "object",
            "additionalProperties": False,
            "required": ["query"],
            "properties": {
                "query": {"type": "string", "minLength": 1, "maxLength": MAX_QUERY_CHARS},
                "limit": {"type": "integer", "minimum": 1, "maximum": 20},
                "max_chars": {"type": "integer", "minimum": 500, "maximum": 40000},
                "lexical": {"type": "boolean"},
                "allow_stale": {"type": "boolean"},
            },
        },
    },
    {
        "name": "velora_knowledge_query",
        "description": "Run a targeted hybrid or lexical search over the Velora knowledge index (including knowledge/pmi/*.md notes).",
        "inputSchema": {
            "type": "object",
            "additionalProperties": False,
            "required": ["query"],
            "properties": {
                "query": {"type": "string", "minLength": 1, "maxLength": MAX_QUERY_CHARS},
                "limit": {"type": "integer", "minimum": 1, "maximum": 20},
                "max_chars": {"type": "integer", "minimum": 500, "maximum": 40000},
                "lexical": {"type": "boolean"},
                "allow_stale": {"type": "boolean"},
            },
        },
    },
    {
        "name": "pmi_page_search",
        "description": "Search the private local PMI PDF page locator index and return only source titles, file paths, physical PDF page numbers, and rank scores (never copyrighted body text).",
        "inputSchema": {
            "type": "object",
            "additionalProperties": False,
            "required": ["query"],
            "properties": {
                "query": {"type": "string", "minLength": 1, "maxLength": MAX_QUERY_CHARS},
                "limit": {"type": "integer", "minimum": 1, "maximum": 20},
            },
        },
    },
]


def _local_no_proxy_env() -> dict[str, str]:
    env = dict(os.environ)
    raw = (env.get("no_proxy") or env.get("NO_PROXY") or "").strip()
    if raw == "*":
        merged = "*"
    else:
        hosts = [h.strip() for h in raw.split(",") if h.strip()]
        for required in ("127.0.0.1", "localhost", "::1"):
            if required not in hosts:
                hosts.append(required)
        merged = ",".join(hosts)
    env["NO_PROXY"] = merged
    env["no_proxy"] = merged
    return env


def _require_query(args: dict[str, Any]) -> str:
    raw = args.get("query")
    if not isinstance(raw, str):
        raise ValueError("query must be a non-empty string.")
    if "\x00" in raw:
        raise ValueError("query must not contain NUL bytes.")
    query = raw.strip()
    if not query:
        raise ValueError("query must be a non-empty string.")
    if len(query) > MAX_QUERY_CHARS:
        raise ValueError(f"query exceeds {MAX_QUERY_CHARS} characters.")
    return query


def _optional_int(args: dict[str, Any], key: str, low: int, high: int) -> int | None:
    if key not in args or args[key] is None:
        return None
    val = args[key]
    if isinstance(val, bool) or not isinstance(val, int):
        raise ValueError(f"{key} must be an integer between {low} and {high}.")
    if val < low or val > high:
        raise ValueError(f"{key} must be between {low} and {high}.")
    return val


def _optional_bool(args: dict[str, Any], key: str) -> bool:
    if key not in args or args[key] is None:
        return False
    val = args[key]
    if not isinstance(val, bool):
        raise ValueError(f"{key} must be a boolean.")
    return val


def _reject_unknown_keys(args: dict[str, Any], allowed: set[str]) -> None:
    extra = sorted(set(args.keys()) - allowed)
    if extra:
        raise ValueError(f"Unsupported argument(s): {', '.join(extra)}")


def _run_python_json(script: Path, cmd_args: list[str], cwd: Path, timeout: int = MAX_TIMEOUT_SECONDS) -> Any:
    proc = subprocess.run(
        [sys.executable, str(script), *cmd_args],
        cwd=str(cwd),
        env=_local_no_proxy_env(),
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or f"exit code {proc.returncode}").strip()
        raise RuntimeError(detail[:1000])
    stdout = proc.stdout.strip()
    if not stdout:
        raise RuntimeError(f"{script.name} returned empty output.")
    return json.loads(stdout)


def run_tool(name: str, arguments: Any, *, root: Path = ROOT) -> dict[str, Any]:
    if arguments is None:
        args: dict[str, Any] = {}
    elif isinstance(arguments, dict):
        args = arguments
    else:
        raise ValueError("arguments must be a JSON object.")

    cli_script = root / "scripts" / "knowledge" / "cli.py"
    pmi_script = root / "scripts" / "knowledge" / "pmi_pages.py"

    if name == "velora_knowledge_status":
        _reject_unknown_keys(args, set())
        payload = _run_python_json(cli_script, ["status"], root)
        return payload if isinstance(payload, dict) else {"result": payload}

    if name in ("velora_knowledge_context", "velora_knowledge_query"):
        _reject_unknown_keys(args, {"query", "limit", "max_chars", "lexical", "allow_stale"})
        query = _require_query(args)
        subcmd = "context" if name == "velora_knowledge_context" else "query"
        cmd_args = [subcmd, query, "--format", "json"]
        limit = _optional_int(args, "limit", 1, 20)
        if limit is not None:
            cmd_args.extend(["--limit", str(limit)])
        max_chars = _optional_int(args, "max_chars", 500, 40000)
        if max_chars is not None:
            cmd_args.extend(["--max-chars", str(max_chars)])
        if _optional_bool(args, "lexical"):
            cmd_args.append("--lexical")
        if _optional_bool(args, "allow_stale"):
            cmd_args.append("--allow-stale")
        payload = _run_python_json(cli_script, cmd_args, root)
        return payload if isinstance(payload, dict) else {"result": payload}

    if name == "pmi_page_search":
        _reject_unknown_keys(args, {"query", "limit"})
        query = _require_query(args)
        limit = _optional_int(args, "limit", 1, 20) or 5
        payload = _run_python_json(pmi_script, ["search", query, "--limit", str(limit)], root)
        return {"results": payload if isinstance(payload, list) else []}

    raise KeyError(f"Unknown tool: {name}")


def dispatch_rpc(message: Any, *, root: Path = ROOT) -> tuple[dict[str, Any] | None, dict[str, str]]:
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0":
        return (
            {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Invalid Request"}},
            {},
        )
    req_id = message.get("id")
    method = message.get("method")
    params = message.get("params") or {}
    if not isinstance(method, str):
        return (
            {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32600, "message": "Invalid Request"}},
            {},
        )

    # Notifications have no id and produce no JSON-RPC body.
    if method.startswith("notifications/"):
        return (None, {})

    if method == "initialize":
        return (
            {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "protocolVersion": PROTOCOL_VERSION,
                    "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": SERVER_INFO,
                },
            },
            {"Mcp-Session-Id": secrets.token_urlsafe(18)},
        )

    if method == "ping":
        return ({"jsonrpc": "2.0", "id": req_id, "result": {}}, {})

    if method == "tools/list":
        return ({"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}, {})

    if method == "tools/call":
        if not isinstance(params, dict) or not isinstance(params.get("name"), str):
            return (
                {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32602, "message": "Invalid params"}},
                {},
            )
        tool_name = params["name"]
        tool_args = params.get("arguments", {})
        try:
            structured = run_tool(tool_name, tool_args, root=root)
            return (
                {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [{"type": "text", "text": json.dumps(structured, ensure_ascii=False)}],
                        "structuredContent": structured,
                        "isError": False,
                    },
                },
                {},
            )
        except KeyError:
            return (
                {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32602, "message": f"Unknown tool: {tool_name}"}},
                {},
            )
        except (ValueError, RuntimeError, subprocess.TimeoutExpired, json.JSONDecodeError) as exc:
            err_msg = str(exc)[:1000]
            return (
                {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [{"type": "text", "text": err_msg}],
                        "isError": True,
                    },
                },
                {},
            )

    return (
        {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}},
        {},
    )


def make_handler(token: str | None, root: Path = ROOT):
    class McpHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            sys.stderr.write(f"[velora-knowledge-mcp] {self.command} {self.path} {args[1] if len(args) > 1 else ''}\n")

        def _send_json(self, status: int, body: Any, extra_headers: dict[str, str] | None = None) -> None:
            raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            self.wfile.write(raw)

        def _authorized(self) -> bool:
            if not token:
                return True
            header = self.headers.get("Authorization", "")
            prefix = "Bearer "
            if not header.startswith(prefix):
                return False
            return hmac.compare_digest(header[len(prefix):], token)

        def do_GET(self) -> None:  # noqa: N802
            if self.path == "/health":
                self._send_json(200, {"ok": True, "server": SERVER_INFO["name"], "tools": [t["name"] for t in TOOLS]})
                return
            self._send_json(404, {"error": "Not found"})

        def do_POST(self) -> None:  # noqa: N802
            if self.path != "/mcp":
                self._send_json(404, {"error": "Not found"})
                return
            if not self._authorized():
                self._send_json(401, {"error": "Unauthorized"})
                return
            length_raw = self.headers.get("Content-Length")
            try:
                length = int(length_raw or "0")
            except ValueError:
                self._send_json(400, {"error": "Invalid Content-Length"})
                return
            if length < 0 or length > MAX_REQUEST_BYTES:
                self._send_json(413, {"error": "Request body too large"})
                return
            raw_body = self.rfile.read(length)
            try:
                message = json.loads(raw_body.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                self._send_json(
                    400,
                    {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}},
                )
                return
            response, extra_headers = dispatch_rpc(message, root=root)
            if response is None:
                self.send_response(202)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            self._send_json(200, response, extra_headers=extra_headers)

    return McpHandler


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1", help="Loopback bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("VELORA_KNOWLEDGE_MCP_PORT", "8787")))
    parser.add_argument("--require-token", action="store_true", help="Fail closed if VELORA_KNOWLEDGE_MCP_TOKEN is unset")
    args = parser.parse_args(argv)

    if args.host not in ("127.0.0.1", "localhost", "::1"):
        parser.error("Refusing to bind non-loopback host for local knowledge MCP server.")

    token = os.environ.get("VELORA_KNOWLEDGE_MCP_TOKEN") or None
    if args.require_token and not token:
        parser.error("VELORA_KNOWLEDGE_MCP_TOKEN is required when --require-token is set.")

    server = ThreadingHTTPServer((args.host, args.port), make_handler(token, root=ROOT))
    print(json.dumps({"listening": f"http://{args.host}:{args.port}/mcp", "auth": bool(token), "tools": [t["name"] for t in TOOLS]}), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
