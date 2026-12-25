#!/usr/bin/env python3
"""Zero-dependency Streamable HTTP MCP server for PubRadar (Python stdlib only).

Exposes POST /mcp (JSON-RPC 2.0), DELETE /mcp (session termination), OPTIONS /mcp (CORS),
and GET /health so ChatGPT Web Connectors, ChatGPT Desktop (Streamable HTTP), Claude Web,
and remote MCP clients can connect directly over HTTPS (e.g. via cloudflared or ngrok).
"""

from __future__ import annotations

import argparse
import json
import os
import secrets
import sys
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

MCP_DIR = Path(__file__).resolve().parent
if str(MCP_DIR) not in sys.path:
    sys.path.insert(0, str(MCP_DIR))

from server import SERVER_INFO, TOOLS, handle_request  # noqa: E402


class PubRadarMcpHttpServer(ThreadingHTTPServer):
    allow_reuse_address = True

    def __init__(
        self,
        server_address: tuple[str, int],
        handler_class: type[BaseHTTPRequestHandler],
        *,
        auth_token: str = "",
        allow_origin: str = "*",
        quiet: bool = False,
    ) -> None:
        self.auth_token = auth_token
        self.allow_origin = allow_origin
        self.quiet = quiet
        self.sessions: set[str] = set()
        self.terminated_sessions: set[str] = set()
        super().__init__(server_address, handler_class)


class PubRadarMcpRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        if getattr(self.server, "quiet", False):
            return
        sys.stderr.write(f"[pub-radar-http-mcp] {self.address_string()} - {format % args}\n")
        sys.stderr.flush()

    def _set_cors_headers(self) -> None:
        allow_origin = getattr(self.server, "allow_origin", "*")
        self.send_header("Access-Control-Allow-Origin", allow_origin)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers",
            "Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version",
        )
        self.send_header("Access-Control-Expose-Headers", "Mcp-Session-Id")

    def _send_json(
        self,
        status: int,
        payload: Any,
        *,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._set_cors_headers()
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _send_empty(
        self,
        status: int,
        *,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self._set_cors_headers()
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()

    def _is_mcp_path(self) -> bool:
        path = self.path.split("?", 1)[0]
        return path in ("/mcp", "/mcp/")

    def _is_health_path(self) -> bool:
        path = self.path.split("?", 1)[0]
        return path == "/health"

    def _require_auth(self) -> bool:
        expected = getattr(self.server, "auth_token", "")
        if not expected:
            return True
        header = self.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            self._send_json(
                401,
                {"error": "Unauthorized: missing Bearer token"},
                extra_headers={"WWW-Authenticate": "Bearer"},
            )
            return False
        provided = header[len("Bearer ") :].strip()
        if not secrets.compare_digest(provided, expected):
            self._send_json(
                401,
                {"error": "Unauthorized: invalid Bearer token"},
                extra_headers={"WWW-Authenticate": "Bearer"},
            )
            return False
        return True

    def do_OPTIONS(self) -> None:  # noqa: N802
        if self._is_mcp_path() or self._is_health_path():
            self._send_empty(204)
            return
        self._send_json(404, {"error": "Not found"})

    def do_GET(self) -> None:  # noqa: N802
        if self._is_health_path():
            self._send_json(
                200,
                {
                    "ok": True,
                    "server": SERVER_INFO["name"],
                    "version": SERVER_INFO["version"],
                    "transport": "streamable-http",
                    "endpoint": "/mcp",
                    "tools": len(TOOLS),
                    "auth_required": bool(getattr(self.server, "auth_token", "")),
                },
            )
            return
        if self._is_mcp_path():
            if not self._require_auth():
                return
            self._send_json(
                405,
                {"error": "Method not allowed: Streamable HTTP uses POST /mcp for JSON-RPC requests."},
                extra_headers={"Allow": "POST, DELETE, OPTIONS"},
            )
            return
        self._send_json(404, {"error": "Not found"})

    def do_DELETE(self) -> None:  # noqa: N802
        if not self._is_mcp_path():
            self._send_json(404, {"error": "Not found"})
            return
        if not self._require_auth():
            return
        sid = self.headers.get("Mcp-Session-Id", "").strip()
        if sid:
            self.server.sessions.discard(sid)  # type: ignore[attr-defined]
            self.server.terminated_sessions.add(sid)  # type: ignore[attr-defined]
        self._send_empty(204)

    def do_POST(self) -> None:  # noqa: N802
        if not self._is_mcp_path():
            self._send_json(404, {"error": "Not found"})
            return
        if not self._require_auth():
            return

        incoming_sid = self.headers.get("Mcp-Session-Id", "").strip()
        if incoming_sid and incoming_sid in self.server.terminated_sessions:  # type: ignore[attr-defined]
            self._send_json(404, {"error": "Session terminated"})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(
                400,
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Invalid Content-Length header"}},
            )
            return

        raw_body = self.rfile.read(content_length) if content_length > 0 else b""
        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._send_json(
                400,
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": f"Parse error: {exc}"}},
            )
            return

        is_batch = isinstance(payload, list)
        messages = payload if is_batch else [payload]
        if is_batch and len(messages) == 0:
            self._send_json(
                400,
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Empty batch request"}},
            )
            return

        session_id = incoming_sid or ""
        responses: list[dict[str, Any]] = []
        for msg in messages:
            if not isinstance(msg, dict):
                responses.append(
                    {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Invalid Request object"}}
                )
                continue
            if msg.get("method") == "initialize":
                session_id = uuid.uuid4().hex
                self.server.sessions.add(session_id)  # type: ignore[attr-defined]
            resp = handle_request(msg)
            if resp is not None:
                responses.append(resp)

        extra_headers = {"Mcp-Session-Id": session_id} if session_id else None
        if not responses:
            self._send_empty(202, extra_headers=extra_headers)
            return

        out_payload: Any = responses if is_batch else responses[0]
        self._send_json(200, out_payload, extra_headers=extra_headers)


def create_http_server(
    host: str = "127.0.0.1",
    port: int = 8765,
    token: str = "",
    allow_origin: str = "*",
    quiet: bool = False,
) -> PubRadarMcpHttpServer:
    return PubRadarMcpHttpServer(
        (host, port),
        PubRadarMcpRequestHandler,
        auth_token=token,
        allow_origin=allow_origin,
        quiet=quiet,
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run PubRadar's zero-dependency Streamable HTTP MCP server (for ChatGPT Web Connectors & remote MCP clients)."
    )
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1).")
    parser.add_argument("--port", type=int, default=8765, help="Bind port (default: 8765).")
    parser.add_argument(
        "--token",
        default=os.environ.get("PUBRADAR_MCP_TOKEN", ""),
        help="Optional Bearer token required on /mcp (or set PUBRADAR_MCP_TOKEN).",
    )
    parser.add_argument("--allow-origin", default="*", help="CORS Access-Control-Allow-Origin value (default: '*').")
    parser.add_argument("--quiet", action="store_true", help="Suppress per-request HTTP access logs.")
    args = parser.parse_args()

    httpd = create_http_server(
        host=args.host,
        port=args.port,
        token=args.token,
        allow_origin=args.allow_origin,
        quiet=args.quiet,
    )
    bound_host, bound_port = httpd.server_address[:2]
    print(f"PubRadar Streamable HTTP MCP server v{SERVER_INFO['version']}")
    print(f"  - Endpoint:      http://{bound_host}:{bound_port}/mcp")
    print(f"  - Health check:  http://{bound_host}:{bound_port}/health")
    print(f"  - Tools exposed: {len(TOOLS)} (includes OpenAI search + fetch)")
    print(f"  - Bearer auth:   {'enabled' if args.token else 'disabled (recommended when tunneling!)'}")
    print("\nTo connect ChatGPT Web (Settings > Connectors / Plugins):")
    print(f"  1. Expose locally over HTTPS:  cloudflared tunnel --url http://127.0.0.1:{bound_port}")
    print(f"     (or:                        ngrok http {bound_port})")
    print("  2. Paste https://<your-tunnel-host>/mcp as the MCP Server URL.")
    print("  3. Press Ctrl+C to stop.\n")
    sys.stdout.flush()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down PubRadar Streamable HTTP MCP server...")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
