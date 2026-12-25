#!/usr/bin/env python3
"""Build a self-contained Claude Desktop Extension (.mcpb) bundle for PubRadar (stdlib only).

Produces a ZIP-format .mcpb package conforming to MCPB manifest spec v0.3 that users can
double-click or drag into Claude Desktop (Settings > Extensions > Install Extension...).
"""

from __future__ import annotations

import argparse
import json
import sys
import zipfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
MCP_DIR = ROOT / "mcp"
if str(MCP_DIR) not in sys.path:
    sys.path.insert(0, str(MCP_DIR))

from server import SERVER_INFO, TOOLS  # noqa: E402

BUNDLE_FILES = (
    "mcp/server.py",
    "scripts/matcher_engine.py",
    "scripts/pubradar_cli.py",
    "scripts/verify_venues.py",
    "data/venues.json",
    "data/workspace.sample.json",
    "data/verification_report.json",
    "public/icon.svg",
)


def build_manifest() -> dict[str, Any]:
    return {
        "manifest_version": "0.3",
        "name": "pub-radar",
        "display_name": "PubRadar",
        "version": SERVER_INFO["version"],
        "description": (
            "Local-first academic publication radar: multi-domain venue onboarding, BM25 Aims & Scope matching, "
            "verified acceptance rates, Prestige-First Cascade planning, and RFC-5545 ICS calendar export."
        ),
        "author": {
            "name": "Alessandro Venaruzzo",
            "url": "https://github.com/AlessandroVenaruzzo99",
        },
        "repository": {
            "type": "git",
            "url": "https://github.com/AlessandroVenaruzzo99/pub-radar",
        },
        "homepage": "https://alessandrovenaruzzo99.github.io/pub-radar/",
        "license": "MIT",
        "icon": "public/icon.svg",
        "server": {
            "type": "python",
            "entry_point": "mcp/server.py",
            "mcp_config": {
                "command": "python3",
                "args": ["${__dirname}/mcp/server.py"],
                "env": {
                    "PUBRADAR_WORKSPACE_PATH": "${user_config.workspace_path}",
                },
                "platform_overrides": {
                    "win32": {
                        "command": "python",
                        "args": ["${__dirname}/mcp/server.py"],
                    }
                },
            },
        },
        "user_config": {
            "workspace_path": {
                "type": "string",
                "title": "Workspace JSON Path (optional)",
                "description": (
                    "Optional path to your local PubRadar repo data/workspace.local.json to sync with the Desktop app. "
                    "Leave blank to store data inside the extension."
                ),
                "required": False,
                "default": "",
            }
        },
        "tools": [
            {"name": tool["name"], "description": tool["description"]}
            for tool in TOOLS
        ],
        "compatibility": {
            "claude_desktop": ">=0.10.0",
            "platforms": ["darwin", "win32", "linux"],
            "runtimes": {
                "python": ">=3.10,<4.0",
            },
        },
    }


def build_mcpb(output_path: Path | None = None) -> Path:
    dest = Path(output_path) if output_path else (ROOT / "dist" / "pub-radar.mcpb")
    dest.parent.mkdir(parents=True, exist_ok=True)
    manifest = build_manifest()

    with zipfile.ZipFile(dest, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
        for rel in BUNDLE_FILES:
            src = ROOT / rel
            if not src.exists():
                raise FileNotFoundError(f"Missing bundle file: {src}")
            zf.write(src, arcname=rel)
        license_path = ROOT / "LICENSE"
        if license_path.exists():
            zf.write(license_path, arcname="LICENSE")

    return dest


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Build a one-click Claude Desktop Extension (.mcpb) archive for PubRadar."
    )
    parser.add_argument(
        "--out",
        default=str(ROOT / "dist" / "pub-radar.mcpb"),
        help="Output .mcpb file path (default: dist/pub-radar.mcpb).",
    )
    args = parser.parse_args()

    out_path = build_mcpb(Path(args.out))
    size_kb = out_path.stat().st_size / 1024
    print(f"[OK] Built Claude Desktop Extension: {out_path} ({size_kb:.1f} KB, {len(TOOLS)} tools)")
    print("  - Double-click dist/pub-radar.mcpb or drag into Claude Desktop > Settings > Extensions.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
