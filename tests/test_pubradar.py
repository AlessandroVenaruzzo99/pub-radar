#!/usr/bin/env python3
"""Zero-dependency automated test suite for PubRadar (Python stdlib unittest only)."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import zipfile
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT / "scripts"
MCP_DIR = ROOT / "mcp"
for extra in (SCRIPTS_DIR, MCP_DIR):
    if str(extra) not in sys.path:
        sys.path.insert(0, str(extra))

import build_claude_mcpb  # noqa: E402
import http_server  # noqa: E402
import matcher_engine  # noqa: E402
import pubradar_cli  # noqa: E402
import setup_antigravity  # noqa: E402
import verify_venues  # noqa: E402


class TestDatasetIntegrity(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.venues_doc = json.loads((ROOT / "data" / "venues.json").read_text(encoding="utf-8"))
        cls.venues = cls.venues_doc["venues"]
        cls.sample_ws = json.loads((ROOT / "data" / "workspace.sample.json").read_text(encoding="utf-8"))

    def test_bundled_catalog_count_and_unique_ids(self) -> None:
        self.assertEqual(len(self.venues), 54)
        ids = [v["id"] for v in self.venues]
        self.assertEqual(len(ids), len(set(ids)))
        for v in self.venues:
            for field in ("id", "short_name", "name", "type", "category", "deadlines", "apc", "rankings", "orientation", "links"):
                self.assertIn(field, v, f"Missing {field} in {v.get('id')}")

    def test_acceptance_rate_invariants(self) -> None:
        exact_count = 0
        for v in self.venues:
            ar = v.get("acceptance_rate") or {}
            summary = matcher_engine.venue_acceptance_summary(v)
            if ar.get("verified") and ar.get("exact"):
                exact_count += 1
                self.assertIsInstance(ar.get("pct"), (int, float))
                self.assertGreater(ar["pct"], 0)
                self.assertLessEqual(ar["pct"], 100)
                self.assertTrue(ar.get("as_of"), f"Missing as_of for exact venue {v['id']}")
                self.assertTrue(ar.get("source_url"), f"Missing source_url for exact venue {v['id']}")
                self.assertTrue(summary["is_exact"])
            else:
                self.assertFalse(summary["is_exact"])
                self.assertEqual(summary["range_high"] - summary["range_low"], 10, f"Non-10% range on {v['id']}")
        self.assertGreaterEqual(exact_count, 16)

        tro = next(v for v in self.venues if v["id"] == "ieee-tro")
        self.assertTrue(tro["acceptance_rate"]["verified"])
        self.assertFalse(tro["acceptance_rate"]["exact"])
        tro_sum = matcher_engine.venue_acceptance_summary(tro)
        self.assertEqual(tro_sum["range_high"] - tro_sum["range_low"], 10)

        waiver_idx = [v for v in self.venues if v["category"] == "apc_waiver_indexed"]
        self.assertGreaterEqual(len(waiver_idx), 1)
        for v in waiver_idx:
            self.assertFalse(v["acceptance_rate"]["verified"])
            s = matcher_engine.venue_acceptance_summary(v)
            self.assertEqual(s["range_high"] - s["range_low"], 10)

    def test_sample_workspace_references_valid_venues(self) -> None:
        profile = self.sample_ws["researcher_profile"]
        self.assertIn("research_domain", profile)
        self.assertIn("use_default_catalog", profile)
        self.assertIn("onboarding_dismissed", profile)
        valid_ids = {v["id"] for v in self.venues}
        for paper in self.sample_ws["papers"]:
            for step in paper.get("cascade", []):
                self.assertIn(step["venue_id"], valid_ids)


class TestMatcherAndIcsEngine(unittest.TestCase):
    def setUp(self) -> None:
        self.venues = json.loads((ROOT / "data" / "venues.json").read_text(encoding="utf-8"))["venues"]

    def test_orientation_cosine_and_bm25_matching(self) -> None:
        same = matcher_engine.orientation_similarity(
            {"theoretical": 50, "applied": 90, "industrial": 40},
            {"theoretical": 50, "applied": 90, "industrial": 40},
        )
        diff = matcher_engine.orientation_similarity(
            {"theoretical": 100, "applied": 10, "industrial": 0},
            {"theoretical": 0, "applied": 30, "industrial": 100},
        )
        self.assertAlmostEqual(same, 100.0, places=1)
        self.assertLess(diff, 50.0)

        res = matcher_engine.match_venues(
            venues=self.venues,
            query="bio-inspired cerebellar impedance control peg-in-hole",
            topics=["manipulation", "peg-in-hole"],
            orientation={"theoretical": 40, "applied": 90, "industrial": 70},
            archived_ids={"birob"},
            top_k=10,
        )
        ids = [r["venue"]["id"] for r in res["results"]]
        self.assertNotIn("birob", ids)
        self.assertGreater(len(ids), 0)

    def test_worst_case_band_never_shifts_upward(self) -> None:
        unpublished = {
            "id": "mock-unpub",
            "selectivity": "high",
            "acceptance_rate": {"pct": None, "verified": False, "exact": False},
        }
        high_fit = matcher_engine.acceptance_band(unpublished, 100.0, 100.0)
        low_fit = matcher_engine.acceptance_band(unpublished, 10.0, 10.0)
        self.assertEqual(high_fit["band"], "15–25%")
        self.assertLessEqual(low_fit["range_high"], high_fit["range_high"])
        self.assertEqual(low_fit["range_high"] - low_fit["range_low"], 10)
        self.assertEqual(high_fit["range_high"] - high_fit["range_low"], 10)

    def test_export_ics_rfc5545_and_archive_exclusion(self) -> None:
        future = (date.today() + timedelta(days=45)).isoformat()
        sample_venues = [
            {
                "id": "active-conf",
                "short_name": "ACT 2027",
                "name": "Active Conference on Very Long Titles and International Scholarly Benchmarks 2027",
                "type": "conference",
                "deadlines": {"paper": future, "is_tbd": False, "deadline_note": "Firm deadline"},
                "rankings": {"community_label": "CORE A*"},
                "apc": {"current_cost_label": "Registration"},
                "links": {"cfp_or_scope": "https://example.org/cfp"},
            },
            {
                "id": "archived-conf",
                "short_name": "ARC 2027",
                "name": "Archived Conference 2027",
                "type": "conference",
                "deadlines": {"paper": future, "is_tbd": False},
                "rankings": {"community_label": "CORE B"},
                "apc": {"current_cost_label": "Registration"},
                "links": {"cfp_or_scope": "https://example.org/arc"},
            },
            {
                "id": "rolling-journal",
                "short_name": "ROL",
                "name": "Rolling Journal",
                "type": "journal",
                "deadlines": {"paper": None, "is_tbd": False},
                "rankings": {"community_label": "Q1"},
                "apc": {"current_cost_label": "Diamond OA"},
                "links": {"cfp_or_scope": "https://example.org/rol"},
            },
        ]
        ics = matcher_engine.export_ics(sample_venues, archived_ids={"archived-conf"})
        self.assertIn("\r\n", ics)
        self.assertIn("active-conf", ics)
        self.assertNotIn("archived-conf", ics)
        self.assertNotIn("rolling-journal", ics)
        for line in ics.split("\r\n"):
            self.assertLessEqual(len(line.encode("utf-8")), 75, f"Line exceeds 75 bytes: {line}")


class TestWorkspaceCliAndMultiDomain(unittest.TestCase):
    def test_workspace_placeholder_ignored(self) -> None:
        old = os.environ.get("PUBRADAR_WORKSPACE_PATH")
        try:
            os.environ["PUBRADAR_WORKSPACE_PATH"] = "${user_config.workspace_path}"
            self.assertEqual(pubradar_cli.get_default_workspace_path(), pubradar_cli.LOCAL_WORKSPACE_PATH)
        finally:
            if old is None:
                os.environ.pop("PUBRADAR_WORKSPACE_PATH", None)
            else:
                os.environ["PUBRADAR_WORKSPACE_PATH"] = old

    def test_domain_custom_venue_archive_paper_lifecycle(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_path = Path(tmp) / "workspace.json"
            cfg = pubradar_cli.configure_workspace_domain_record(
                {"research_domain": "Bioinformatics", "use_default_catalog": False, "clear_papers": True},
                workspace_path=ws_path,
            )
            self.assertEqual(cfg["researcher_profile"]["research_domain"], "Bioinformatics")
            self.assertFalse(cfg["researcher_profile"]["use_default_catalog"])
            self.assertTrue(cfg["researcher_profile"]["onboarding_dismissed"])
            self.assertEqual(cfg["active_venues_count"], 0)
            self.assertEqual(cfg["papers_count"], 0)

            up = pubradar_cli.upsert_custom_venue_record(
                {
                    "short_name": "ISMB 2027",
                    "name": "Intelligent Systems for Molecular Biology 2027",
                    "type": "conference",
                    "paper_deadline": "2027-02-01",
                    "tier": 1,
                    "topics": ["bioinformatics", "genomics"],
                    "aims_scope": "Computational biology, genomics, and protein modeling.",
                },
                workspace_path=ws_path,
            )
            self.assertEqual(up["status"], "created")
            vid = up["venue"]["id"]

            batch = pubradar_cli.batch_upsert_custom_venues_records(
                [
                    {
                        "short_name": "ISMB 2027",
                        "name": "Intelligent Systems for Molecular Biology 2027 (Updated)",
                        "type": "conference",
                        "topics": ["bioinformatics", "proteomics"],
                    },
                    {
                        "short_name": "GigaScience",
                        "name": "GigaScience",
                        "type": "journal",
                        "category": "diamond_oa",
                        "topics": ["open-data", "genomics"],
                    },
                ],
                workspace_path=ws_path,
            )
            self.assertEqual(batch["count"], 2)
            self.assertIn(vid, batch["updated"])
            self.assertEqual(len(batch["created"]), 1)

            arch = pubradar_cli.archive_venue_by_id(vid, reason="Not this year", workspace_path=ws_path)
            self.assertEqual(arch["status"], "archived")
            rest = pubradar_cli.restore_venue_by_id(vid, workspace_path=ws_path)
            self.assertEqual(rest["status"], "restored")

            paper = pubradar_cli.upsert_paper_record(
                {"title": "Graph Protein Folding Benchmark", "topics": ["genomics", "bioinformatics"]},
                workspace_path=ws_path,
            )
            pid = paper["paper"]["id"]
            ev = pubradar_cli.save_ai_evaluation(
                paper_id=pid,
                novelty_score=84,
                methodological_score=82,
                experimental_score=79,
                summary="Solid benchmark",
                recommended_cascade=[vid, batch["created"][0]],
                apply_cascade=True,
                workspace_path=ws_path,
            )
            self.assertTrue(ev["cascade_applied"])

            deleted = pubradar_cli.delete_custom_venue_by_id(vid, workspace_path=ws_path)
            self.assertEqual(deleted["status"], "deleted")

            pubradar_cli.configure_workspace_domain_record(
                {"research_domain": "Custom Domain", "use_default_catalog": False},
                workspace_path=ws_path,
            )
            reenabled = pubradar_cli.configure_workspace_domain_record(
                {"use_default_catalog": True},
                workspace_path=ws_path,
            )
            self.assertEqual(reenabled["researcher_profile"]["research_domain"], "Robotics & AI")


class TestMcpServer(unittest.TestCase):
    def _run_mcp_messages(self, messages: list[dict], framing: str, ws_path: Path) -> list[dict]:
        env = os.environ.copy()
        env["PUBRADAR_WORKSPACE_PATH"] = str(ws_path)
        if framing == "content-length":
            chunks = []
            for m in messages:
                body = json.dumps(m).encode("utf-8")
                chunks.append(f"Content-Length: {len(body)}\r\n\r\n".encode("ascii") + body)
            stdin_data = b"".join(chunks)
        else:
            stdin_data = ("\n".join(json.dumps(m) for m in messages) + "\n").encode("utf-8")

        proc = subprocess.run(
            [sys.executable, str(ROOT / "mcp" / "server.py")],
            input=stdin_data,
            capture_output=True,
            env=env,
            timeout=15,
            check=True,
        )
        out = proc.stdout
        if framing == "content-length":
            parsed = []
            pos = 0
            while pos < len(out):
                hdr_end = out.find(b"\r\n\r\n", pos)
                if hdr_end == -1:
                    break
                header = out[pos:hdr_end].decode("ascii")
                length = int(header.split(":", 1)[1].strip())
                start = hdr_end + 4
                parsed.append(json.loads(out[start : start + length].decode("utf-8")))
                pos = start + length
            return parsed
        return [json.loads(line) for line in out.decode("utf-8").splitlines() if line.strip()]

    def test_mcp_newline_and_content_length_with_isolated_workspace(self) -> None:
        local_default = ROOT / "data" / "workspace.local.json"
        existed_before = local_default.exists()
        with tempfile.TemporaryDirectory() as tmp:
            ws_path = Path(tmp) / "mcp_ws.json"
            msgs = [
                {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}},
                {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
                {
                    "jsonrpc": "2.0",
                    "id": 3,
                    "method": "tools/call",
                    "params": {
                        "name": "configure_workspace_domain",
                        "arguments": {"research_domain": "Materials Science", "use_default_catalog": False, "clear_papers": True},
                    },
                },
                {
                    "jsonrpc": "2.0",
                    "id": 4,
                    "method": "tools/call",
                    "params": {
                        "name": "batch_upsert_custom_venues",
                        "arguments": {
                            "venues": [
                                {
                                    "short_name": "MAT 2027",
                                    "name": "Materials Science Forum 2027",
                                    "type": "conference",
                                    "paper_deadline": "2027-06-01",
                                    "topics": ["materials", "polymers"],
                                    "aims_scope": "Polymers, composites, and nanomaterials engineering.",
                                    "links": {"homepage": "https://example.org/mat2027"},
                                }
                            ]
                        },
                    },
                },
                {
                    "jsonrpc": "2.0",
                    "id": 5,
                    "method": "tools/call",
                    "params": {"name": "search_and_match_venues", "arguments": {"query": "polymers nanomaterials"}},
                },
                {
                    "jsonrpc": "2.0",
                    "id": 6,
                    "method": "tools/call",
                    "params": {"name": "search", "arguments": {"query": "polymers"}},
                },
                {
                    "jsonrpc": "2.0",
                    "id": 7,
                    "method": "tools/call",
                    "params": {"name": "fetch", "arguments": {"id": "venue:custom-mat-2027"}},
                },
                {
                    "jsonrpc": "2.0",
                    "id": 8,
                    "method": "tools/call",
                    "params": {"name": "fetch", "arguments": {"id": "custom-mat-2027"}},
                },
                {
                    "jsonrpc": "2.0",
                    "id": 9,
                    "method": "tools/call",
                    "params": {"name": "unknown_tool_check", "arguments": {}},
                },
            ]
            res_nl = self._run_mcp_messages(msgs, "newline", ws_path)
            self.assertEqual(len(res_nl), 9)
            self.assertEqual(res_nl[0]["result"]["serverInfo"]["name"], "pub-radar")
            self.assertEqual(res_nl[0]["result"]["serverInfo"]["version"], "1.3.0")
            self.assertEqual(len(res_nl[1]["result"]["tools"]), 16)
            match_payload = json.loads(res_nl[4]["result"]["content"][0]["text"])
            self.assertEqual(match_payload["total_candidates"], 1)
            self.assertEqual(match_payload["results"][0]["id"], "custom-mat-2027")

            search_res = res_nl[5]["result"]["structuredContent"]
            self.assertEqual(search_res["results"][0]["id"], "venue:custom-mat-2027")
            self.assertTrue(search_res["results"][0]["url"].startswith("https://"))

            fetch_prefixed = res_nl[6]["result"]["structuredContent"]
            fetch_raw = res_nl[7]["result"]["structuredContent"]
            self.assertEqual(fetch_prefixed["id"], "venue:custom-mat-2027")
            self.assertEqual(fetch_raw["id"], "venue:custom-mat-2027")
            self.assertIn("Materials Science Forum 2027", fetch_prefixed["text"])
            self.assertEqual(fetch_prefixed["metadata"]["venue_id"], "custom-mat-2027")

            self.assertTrue(res_nl[8]["result"]["isError"])

            res_cl = self._run_mcp_messages(msgs[:2], "content-length", ws_path)
            self.assertEqual(len(res_cl), 2)
            self.assertEqual(len(res_cl[1]["result"]["tools"]), 16)

            if not existed_before:
                self.assertFalse(local_default.exists(), "MCP test leaked data/workspace.local.json")


class TestStreamableHttpMcp(unittest.TestCase):
    def _request(
        self,
        url: str,
        method: str = "GET",
        body: dict | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, str], bytes]:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req_headers = {"Content-Type": "application/json"} if data is not None else {}
        if headers:
            req_headers.update(headers)
        req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
        except urllib.error.HTTPError as exc:
            return exc.code, {k.lower(): v for k, v in exc.headers.items()}, exc.read()

    def test_streamable_http_auth_session_and_search_fetch(self) -> None:
        old_env = os.environ.get("PUBRADAR_WORKSPACE_PATH")
        with tempfile.TemporaryDirectory() as tmp:
            ws_path = Path(tmp) / "http_ws.json"
            os.environ["PUBRADAR_WORKSPACE_PATH"] = str(ws_path)
            srv = http_server.create_http_server("127.0.0.1", 0, token="unit-test-token", quiet=True)
            port = srv.server_address[1]
            base = f"http://127.0.0.1:{port}"
            thread = threading.Thread(target=srv.serve_forever, daemon=True)
            thread.start()
            try:
                status, _, raw = self._request(f"{base}/health")
                self.assertEqual(status, 200)
                health = json.loads(raw.decode("utf-8"))
                self.assertTrue(health["ok"])
                self.assertEqual(health["tools"], 16)
                self.assertTrue(health["auth_required"])

                status, hdrs, _ = self._request(f"{base}/mcp", method="OPTIONS")
                self.assertEqual(status, 204)
                self.assertIn("access-control-allow-methods", hdrs)

                status, _, _ = self._request(
                    f"{base}/mcp",
                    method="POST",
                    body={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}},
                )
                self.assertEqual(status, 401)

                auth = {"Authorization": "Bearer unit-test-token"}
                status, hdrs, raw = self._request(
                    f"{base}/mcp",
                    method="POST",
                    headers=auth,
                    body={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}},
                )
                self.assertEqual(status, 200)
                session_id = hdrs.get("mcp-session-id", "")
                self.assertTrue(session_id)

                session_hdrs = {**auth, "Mcp-Session-Id": session_id}
                status, _, _ = self._request(
                    f"{base}/mcp",
                    method="POST",
                    headers=session_hdrs,
                    body={"jsonrpc": "2.0", "method": "notifications/initialized"},
                )
                self.assertEqual(status, 202)

                status, _, raw = self._request(
                    f"{base}/mcp",
                    method="POST",
                    headers=session_hdrs,
                    body={"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
                )
                self.assertEqual(status, 200)
                tools = json.loads(raw.decode("utf-8"))["result"]["tools"]
                self.assertEqual(len(tools), 16)

                status, _, raw = self._request(
                    f"{base}/mcp",
                    method="POST",
                    headers=session_hdrs,
                    body={"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "search", "arguments": {"query": "manipulation"}}},
                )
                self.assertEqual(status, 200)
                search_sc = json.loads(raw.decode("utf-8"))["result"]["structuredContent"]
                self.assertGreater(len(search_sc["results"]), 0)
                first = search_sc["results"][0]
                self.assertTrue(first["url"].startswith("http"))

                status, _, raw = self._request(
                    f"{base}/mcp",
                    method="POST",
                    headers=session_hdrs,
                    body={"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "fetch", "arguments": {"id": first["id"]}}},
                )
                self.assertEqual(status, 200)
                fetch_sc = json.loads(raw.decode("utf-8"))["result"]["structuredContent"]
                self.assertEqual(fetch_sc["id"], first["id"])
                self.assertIn("Official Aims & Scope", fetch_sc["text"])

                status, _, _ = self._request(f"{base}/mcp", method="DELETE", headers=session_hdrs)
                self.assertEqual(status, 204)

                status, _, _ = self._request(
                    f"{base}/mcp",
                    method="POST",
                    headers=session_hdrs,
                    body={"jsonrpc": "2.0", "id": 5, "method": "ping"},
                )
                self.assertEqual(status, 404)
            finally:
                srv.shutdown()
                srv.server_close()
                thread.join(timeout=5)
                if old_env is None:
                    os.environ.pop("PUBRADAR_WORKSPACE_PATH", None)
                else:
                    os.environ["PUBRADAR_WORKSPACE_PATH"] = old_env


class TestClaudeAndChatgptPackaging(unittest.TestCase):
    def test_claude_plugin_manifest_mcp_json_and_skill_parity(self) -> None:
        plugin_path = ROOT / ".claude-plugin" / "plugin.json"
        mcp_json_path = ROOT / ".mcp.json"
        agent_skill = ROOT / ".agents" / "skills" / "pub-radar" / "SKILL.md"
        claude_skill = ROOT / "skills" / "pub-radar" / "SKILL.md"

        plugin_doc = json.loads(plugin_path.read_text(encoding="utf-8"))
        self.assertEqual(plugin_doc["name"], "pub-radar")
        self.assertRegex(plugin_doc["version"], r"^\d+\.\d+\.\d+$")

        mcp_doc = json.loads(mcp_json_path.read_text(encoding="utf-8"))
        args = mcp_doc["mcpServers"]["pub-radar"]["args"]
        self.assertEqual(args, ["${CLAUDE_PLUGIN_ROOT}/mcp/server.py"])

        self.assertEqual(agent_skill.read_bytes(), claude_skill.read_bytes())

    def test_build_claude_mcpb_bundle(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_path = Path(tmp) / "pub-radar.mcpb"
            built = build_claude_mcpb.build_mcpb(out_path)
            self.assertTrue(built.exists())
            with zipfile.ZipFile(built, "r") as zf:
                names = set(zf.namelist())
                for required in ("manifest.json", "mcp/server.py", "scripts/matcher_engine.py", "scripts/pubradar_cli.py", "data/venues.json", "public/icon.svg"):
                    self.assertIn(required, names)
                manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
                self.assertEqual(manifest["manifest_version"], "0.3")
                self.assertEqual(manifest["server"]["type"], "python")
                self.assertEqual(manifest["server"]["entry_point"], "mcp/server.py")
                self.assertEqual(len(manifest["tools"]), 16)

    def test_codex_toml_merge_and_remove_preserves_other_sections(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / "config.toml"
            cfg.write_text(
                '# Existing Codex settings\nmodel = "o3"\n\n[mcp_servers.other]\ncommand = "node"\nargs = ["other.js"]\n',
                encoding="utf-8",
            )
            setup_antigravity.merge_codex_toml(cfg, "python3", dry_run=False)
            text = cfg.read_text(encoding="utf-8")
            self.assertIn('model = "o3"', text)
            self.assertIn("[mcp_servers.other]", text)
            self.assertIn("[mcp_servers.pub-radar]", text)

            # Re-merging should be idempotent (single section)
            setup_antigravity.merge_codex_toml(cfg, "python3", dry_run=False)
            self.assertEqual(cfg.read_text(encoding="utf-8").count("[mcp_servers.pub-radar]"), 1)

            setup_antigravity.remove_from_codex_toml(cfg, dry_run=False)
            after = cfg.read_text(encoding="utf-8")
            self.assertNotIn("[mcp_servers.pub-radar]", after)
            self.assertIn("[mcp_servers.other]", after)
            self.assertIn('model = "o3"', after)


class TestVerifierAndSetup(unittest.TestCase):
    def test_strip_html_and_verify_one_offline(self) -> None:
        cleaned = verify_venues.strip_html("<html><style>.a{}</style><body><h1>CFP &amp; Dates</h1><script>x()</script></body></html>")
        self.assertIn("CFP & Dates", cleaned)
        self.assertNotIn("x()", cleaned)

        anti = verify_venues.verify_one(
            {
                "id": "trap-1",
                "short_name": "TRAP",
                "category": "anti_trap",
                "verification": {"status": "warning", "warning": "Expired waiver"},
                "deadlines": {},
                "apc": {},
                "links": {},
            },
            date.today(),
        )
        self.assertEqual(anti["status"], "warning")

        missing_url = verify_venues.verify_one(
            {"id": "no-url", "short_name": "NOURL", "category": "conference", "verification": {}, "deadlines": {}, "apc": {}, "links": {}},
            date.today(),
        )
        self.assertEqual(missing_url["status"], "unreachable")

    def test_setup_antigravity_dry_run_modes(self) -> None:
        proc_all = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "setup_antigravity.py"), "--mode", "all", "--dry-run"],
            capture_output=True,
            text=True,
            timeout=10,
            check=True,
        )
        self.assertIn("[DRY-RUN]", proc_all.stdout)
        self.assertIn("plugin.json", proc_all.stdout)
        self.assertIn("claude_desktop_config.json", proc_all.stdout)
        self.assertIn("SKILL.md", proc_all.stdout)
        self.assertIn("config.toml", proc_all.stdout)

        proc_cgpt = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "setup_antigravity.py"), "--mode", "chatgpt", "--dry-run"],
            capture_output=True,
            text=True,
            timeout=10,
            check=True,
        )
        self.assertIn("[mcp_servers.pub-radar]", proc_cgpt.stdout)
        self.assertIn("http_server.py", proc_cgpt.stdout)


class TestRepoHygiene(unittest.TestCase):
    def test_no_confidential_leaks_or_legacy_15pct_bands(self) -> None:
        forbidden_ids = [
            "1FG1138" + "A00_Dx",
            "ale.venaruzzo" + "@gmail.com",
            "Essilor" + "Luxottica",
        ]
        legacy_bands = ["25–" + "40%", "40–" + "55%", "55" + "%+"]
        skip_dirs = {".git", "node_modules", "dist", "__pycache__", "tests"}
        skip_rel = {Path("src/i18n/locales/it.js")}
        allowed_exts = {".js", ".mjs", ".cjs", ".py", ".json", ".toml", ".md", ".css", ".html", ".yml", ".yaml", ".sh", ".ps1", ".bat"}

        for path in ROOT.rglob("*"):
            if not path.is_file():
                continue
            rel = path.relative_to(ROOT)
            if any(part in skip_dirs for part in rel.parts) or rel in skip_rel:
                continue
            if path.suffix.lower() not in allowed_exts and path.name != "SKILL.md":
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            for needle in forbidden_ids:
                self.assertNotIn(needle, text, f"Confidential identifier leaked in {rel}")
            for band in legacy_bands:
                self.assertNotIn(band, text, f"Legacy 15% acceptance band found in {rel}")


if __name__ == "__main__":
    unittest.main()
