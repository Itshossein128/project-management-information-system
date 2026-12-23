from __future__ import annotations

import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mcp_server  # noqa: E402


class McpServerTests(unittest.TestCase):
    def test_initialize_and_notification(self) -> None:
        resp, headers = mcp_server.dispatch_rpc(
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}}
        )
        assert resp is not None
        self.assertEqual(resp["id"], 1)
        self.assertEqual(resp["result"]["protocolVersion"], mcp_server.PROTOCOL_VERSION)
        self.assertIn("Mcp-Session-Id", headers)

        notif, notif_headers = mcp_server.dispatch_rpc(
            {"jsonrpc": "2.0", "method": "notifications/initialized"}
        )
        self.assertIsNone(notif)
        self.assertEqual(notif_headers, {})

    def test_tools_list_read_only_tools(self) -> None:
        resp, _ = mcp_server.dispatch_rpc({"jsonrpc": "2.0", "id": "t1", "method": "tools/list"})
        assert resp is not None
        names = [t["name"] for t in resp["result"]["tools"]]
        self.assertEqual(
            names,
            [
                "velora_knowledge_status",
                "velora_knowledge_context",
                "velora_knowledge_query",
                "pmi_page_search",
                "velora_knowledge_reindex",
                "velora_knowledge_rag_bundle",
            ],
        )

    def test_rag_bundle_separates_client_docs_and_book_guidance(self) -> None:
        fake_ctx = {
            "retrieval_mode": "hybrid",
            "freshness": {"fresh": True},
            "retrieval_assessment": {"status": "supported_context"},
            "concept_candidates": [],
            "clarifying_questions": [],
            "evidence": [
                {"path": "docs/req.md", "kind": "project_document", "authority_tier": "client_docs", "text": "Client req"},
                {"path": "knowledge/pmi/wbs.md", "kind": "external_standard_interpretation", "authority_tier": "book_guidance", "text": "PMI advice"},
                {"path": "apps/api/core/a.py", "kind": "implementation", "authority_tier": "project_context", "text": "code"},
            ],
        }
        fake_pmi = [{"title": "WBS Standard", "source": "/x.pdf", "physical_pdf_page": 10, "rank_score": -1.2}]
        with patch.object(mcp_server, "_run_python_json", side_effect=[fake_ctx, fake_pmi]):
            resp, _ = mcp_server.dispatch_rpc(
                {
                    "jsonrpc": "2.0",
                    "id": 7,
                    "method": "tools/call",
                    "params": {"name": "velora_knowledge_rag_bundle", "arguments": {"input": "WBS schedule"}},
                }
            )
        assert resp is not None
        self.assertFalse(resp["result"]["isError"])
        sc = resp["result"]["structuredContent"]
        self.assertEqual(len(sc["client_docs_evidence"]), 1)
        self.assertEqual(sc["client_docs_evidence"][0]["path"], "docs/req.md")
        self.assertEqual(len(sc["project_context_evidence"]), 1)
        self.assertTrue(sc["book_guidance"]["advisory_only"])
        self.assertEqual(len(sc["book_guidance"]["pmi_notes"]), 1)
        self.assertEqual(len(sc["book_guidance"]["pmi_pdf_pages"]), 1)

    def test_unknown_tool_returns_rpc_error(self) -> None:
        resp, _ = mcp_server.dispatch_rpc(
            {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "delete_everything", "arguments": {}}}
        )
        assert resp is not None
        self.assertIn("error", resp)
        self.assertEqual(resp["error"]["code"], -32602)

    def test_validation_rejects_bad_arguments(self) -> None:
        resp, _ = mcp_server.dispatch_rpc(
            {
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {"name": "velora_knowledge_query", "arguments": {"query": "   "}},
            }
        )
        assert resp is not None
        self.assertTrue(resp["result"]["isError"])

        resp_extra, _ = mcp_server.dispatch_rpc(
            {
                "jsonrpc": "2.0",
                "id": 4,
                "method": "tools/call",
                "params": {"name": "pmi_page_search", "arguments": {"query": "wbs", "shell": "id"}},
            }
        )
        assert resp_extra is not None
        self.assertTrue(resp_extra["result"]["isError"])

        resp_bool_limit, _ = mcp_server.dispatch_rpc(
            {
                "jsonrpc": "2.0",
                "id": 5,
                "method": "tools/call",
                "params": {"name": "pmi_page_search", "arguments": {"query": "wbs", "limit": True}},
            }
        )
        assert resp_bool_limit is not None
        self.assertTrue(resp_bool_limit["result"]["isError"])

    def test_pmi_page_search_wraps_list_as_structured_object(self) -> None:
        fake_rows = [{"title": "WBS Standard", "source": "/x.pdf", "physical_pdf_page": 12, "rank_score": -1.5}]
        with patch.object(mcp_server, "_run_python_json", return_value=fake_rows) as mocked:
            resp, _ = mcp_server.dispatch_rpc(
                {
                    "jsonrpc": "2.0",
                    "id": 6,
                    "method": "tools/call",
                    "params": {"name": "pmi_page_search", "arguments": {"query": "work package", "limit": 3}},
                }
            )
        assert resp is not None
        self.assertFalse(resp["result"]["isError"])
        self.assertEqual(resp["result"]["structuredContent"], {"results": fake_rows})
        self.assertEqual(json.loads(resp["result"]["content"][0]["text"]), {"results": fake_rows})
        called_args = mocked.call_args[0][1]
        self.assertEqual(called_args, ["search", "work package", "--limit", "3"])

    def test_no_proxy_includes_loopback_hosts(self) -> None:
        with patch.dict("os.environ", {"NO_PROXY": "internal.local", "no_proxy": ""}, clear=False):
            env = mcp_server._local_no_proxy_env()
        hosts = env["NO_PROXY"].split(",")
        self.assertIn("internal.local", hosts)
        self.assertIn("127.0.0.1", hosts)
        self.assertIn("localhost", hosts)
        self.assertIn("::1", hosts)


if __name__ == "__main__":
    unittest.main()
