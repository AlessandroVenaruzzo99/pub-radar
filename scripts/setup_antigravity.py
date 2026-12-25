#!/usr/bin/env python3
"""Configure PubRadar MCP/Plugin integration for Antigravity, Claude, and ChatGPT / Codex (stdlib only)."""

from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
SERVER_SCRIPT = ROOT / "mcp" / "server.py"
SKILL_SRC = ROOT / ".agents" / "skills" / "pub-radar" / "SKILL.md"
REPO_URL = "https://github.com/AlessandroVenaruzzo99/pub-radar"

GEMINI_CONFIG_DIR = Path.home() / ".gemini" / "config"
PLUGIN_DIR = GEMINI_CONFIG_DIR / "plugins" / "pub-radar"
GLOBAL_MCP_CONFIG = GEMINI_CONFIG_DIR / "mcp_config.json"


def claude_config_path() -> Path:
    system = platform.system()
    if system == "Darwin":
        return Path.home() / "Library" / "Application Support" / "Claude" / "claude_desktop_config.json"
    if system == "Windows":
        appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        return Path(appdata) / "Claude" / "claude_desktop_config.json"
    return Path.home() / ".config" / "Claude" / "claude_desktop_config.json"


def claude_code_skill_path() -> Path:
    return Path.home() / ".claude" / "skills" / "pub-radar" / "SKILL.md"


def codex_config_path() -> Path:
    codex_home = os.environ.get("CODEX_HOME", "").strip()
    if codex_home:
        return Path(codex_home).expanduser() / "config.toml"
    return Path.home() / ".codex" / "config.toml"


def default_python_exe() -> str:
    return sys.executable or ("python" if platform.system() == "Windows" else "python3")


def server_entry(python_exe: str) -> dict[str, Any]:
    return {
        "command": python_exe,
        "args": [str(SERVER_SCRIPT.resolve())],
    }


def _read_json_obj(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    raw = path.read_text(encoding="utf-8").strip()
    if not raw:
        return {}
    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise ValueError(f"Expected JSON object in {path}")
    return parsed


def _write_json(path: Path, data: dict[str, Any], dry_run: bool) -> None:
    rendered = json.dumps(data, indent=2) + "\n"
    if dry_run:
        print(f"[DRY-RUN] Would write {path}:\n{rendered}")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(rendered, encoding="utf-8")
    print(f"[OK] Wrote {path}")


def install_plugin(python_exe: str, dry_run: bool) -> None:
    plugin_manifest = {
        "name": "PubRadar",
        "repository": {"type": "git", "url": REPO_URL},
        "homepage": "https://alessandrovenaruzzo99.github.io/pub-radar/",
    }
    mcp_cfg = {
        "mcpServers": {
            "pub-radar": server_entry(python_exe),
        }
    }
    skill_dst = PLUGIN_DIR / "skills" / "pub-radar" / "SKILL.md"

    _write_json(PLUGIN_DIR / "plugin.json", plugin_manifest, dry_run)
    _write_json(PLUGIN_DIR / "mcp_config.json", mcp_cfg, dry_run)

    if dry_run:
        print(f"[DRY-RUN] Would copy {SKILL_SRC} -> {skill_dst}")
    else:
        skill_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(SKILL_SRC, skill_dst)
        print(f"[OK] Copied skill to {skill_dst}")


def uninstall_plugin(dry_run: bool) -> None:
    if not PLUGIN_DIR.exists():
        print(f"[SKIP] Plugin directory not present: {PLUGIN_DIR}")
        return
    if dry_run:
        print(f"[DRY-RUN] Would remove directory {PLUGIN_DIR}")
        return
    shutil.rmtree(PLUGIN_DIR)
    print(f"[OK] Removed plugin directory {PLUGIN_DIR}")


def install_claude_code(dry_run: bool) -> None:
    dst = claude_code_skill_path()
    if dry_run:
        print(f"[DRY-RUN] Would copy {SKILL_SRC} -> {dst}")
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(SKILL_SRC, dst)
    print(f"[OK] Copied Claude Code skill to {dst}")


def uninstall_claude_code(dry_run: bool) -> None:
    dst = claude_code_skill_path()
    if not dst.exists():
        print(f"[SKIP] Claude Code skill not present: {dst}")
        return
    if dry_run:
        print(f"[DRY-RUN] Would remove {dst}")
        return
    dst.unlink()
    try:
        dst.parent.rmdir()
    except OSError:
        pass
    print(f"[OK] Removed Claude Code skill {dst}")


def merge_mcp_config(path: Path, python_exe: str, dry_run: bool) -> None:
    cfg = _read_json_obj(path)
    servers = cfg.setdefault("mcpServers", {})
    if not isinstance(servers, dict):
        raise ValueError(f"Expected 'mcpServers' object in {path}")
    servers["pub-radar"] = server_entry(python_exe)
    _write_json(path, cfg, dry_run)


def remove_from_mcp_config(path: Path, dry_run: bool) -> None:
    if not path.exists():
        print(f"[SKIP] Config not present: {path}")
        return
    cfg = _read_json_obj(path)
    servers = cfg.get("mcpServers")
    if not isinstance(servers, dict) or "pub-radar" not in servers:
        print(f"[SKIP] 'pub-radar' not found in {path}")
        return
    del servers["pub-radar"]
    _write_json(path, cfg, dry_run)


_CODEX_SECTION_HEADERS = (
    "[mcp_servers.pub-radar]",
    '[mcp_servers."pub-radar"]',
)


def render_codex_toml_block(python_exe: str) -> str:
    cmd_lit = json.dumps(python_exe)
    srv_lit = json.dumps(str(SERVER_SCRIPT.resolve()))
    return (
        "[mcp_servers.pub-radar]\n"
        f"command = {cmd_lit}\n"
        f"args = [{srv_lit}]\n"
    )


def _strip_codex_section(content: str) -> tuple[str, bool]:
    lines = content.splitlines(keepends=True)
    kept: list[str] = []
    skipping = False
    found = False
    for line in lines:
        stripped = line.strip()
        if stripped.startswith("[") and stripped.endswith("]"):
            if stripped in _CODEX_SECTION_HEADERS:
                skipping = True
                found = True
                continue
            skipping = False
        if not skipping:
            kept.append(line)
    cleaned = "".join(kept)
    return cleaned, found


def merge_codex_toml(path: Path, python_exe: str, dry_run: bool) -> None:
    existing = path.read_text(encoding="utf-8") if path.exists() else ""
    base, _ = _strip_codex_section(existing)
    block = render_codex_toml_block(python_exe)
    if base.strip():
        updated = base.rstrip() + "\n\n" + block
    else:
        updated = block
    if dry_run:
        print(f"[DRY-RUN] Would write {path}:\n{updated}")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(updated, encoding="utf-8")
    print(f"[OK] Wrote {path}")


def remove_from_codex_toml(path: Path, dry_run: bool) -> None:
    if not path.exists():
        print(f"[SKIP] Config not present: {path}")
        return
    existing = path.read_text(encoding="utf-8")
    cleaned, found = _strip_codex_section(existing)
    if not found:
        print(f"[SKIP] '[mcp_servers.pub-radar]' not found in {path}")
        return
    rendered = (cleaned.rstrip() + "\n") if cleaned.strip() else ""
    if dry_run:
        print(f"[DRY-RUN] Would remove '[mcp_servers.pub-radar]' from {path}")
        return
    path.write_text(rendered, encoding="utf-8")
    print(f"[OK] Removed '[mcp_servers.pub-radar]' from {path}")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Install or remove PubRadar MCP/Plugin integration for Antigravity, Claude, and ChatGPT / Codex."
    )
    parser.add_argument(
        "--mode",
        choices=["plugin", "mcp", "claude", "claude-code", "codex", "chatgpt", "all"],
        default="plugin",
        help=(
            "plugin: Antigravity Plugin (MCP + Skill); "
            "mcp: Global Antigravity mcp_config.json; "
            "claude: Claude Desktop/Cowork; "
            "claude-code: Claude Code user skill; "
            "codex/chatgpt: Codex CLI & ChatGPT Desktop config.toml; "
            "all: plugin + claude + claude-code + chatgpt."
        ),
    )
    parser.add_argument("--python", default=default_python_exe(), help="Python executable path for running mcp/server.py.")
    parser.add_argument("--dry-run", action="store_true", help="Print planned changes without modifying files.")
    parser.add_argument("--uninstall", action="store_true", help="Remove previously installed integration.")
    args = parser.parse_args()

    if not SERVER_SCRIPT.exists():
        print(f"[ERROR] Missing MCP server script: {SERVER_SCRIPT}", file=sys.stderr)
        return 1

    if args.uninstall:
        if args.mode in {"plugin", "all"}:
            uninstall_plugin(args.dry_run)
        if args.mode == "mcp":
            remove_from_mcp_config(GLOBAL_MCP_CONFIG, args.dry_run)
        if args.mode in {"claude", "all"}:
            remove_from_mcp_config(claude_config_path(), args.dry_run)
        if args.mode in {"claude-code", "all"}:
            uninstall_claude_code(args.dry_run)
        if args.mode in {"codex", "chatgpt", "all"}:
            remove_from_codex_toml(codex_config_path(), args.dry_run)
        return 0

    if args.mode in {"plugin", "all"}:
        install_plugin(args.python, args.dry_run)
    if args.mode == "mcp":
        merge_mcp_config(GLOBAL_MCP_CONFIG, args.python, args.dry_run)
    if args.mode in {"claude", "all"}:
        merge_mcp_config(claude_config_path(), args.python, args.dry_run)
    if args.mode in {"claude-code", "all"}:
        install_claude_code(args.dry_run)
    if args.mode in {"codex", "chatgpt", "all"}:
        merge_codex_toml(codex_config_path(), args.python, args.dry_run)

    print("\nNext steps:")
    if args.mode in {"plugin", "all"}:
        print("  - Antigravity: open Plugins > Installed to see 'PubRadar' (toggleable bundle with MCP tools + Skill).")
    if args.mode == "mcp":
        print("  - Antigravity: open Plugins > Installed > MCP Servers (or Additional Options (...) > MCP Servers).")
    if args.mode in {"claude", "all"}:
        print("  - Claude Desktop / Cowork: restart the app so it reloads claude_desktop_config.json.")
        print("  - Claude Desktop one-click .mcpb bundle: run `python3 scripts/build_claude_mcpb.py` and open dist/pub-radar.mcpb.")
    if args.mode in {"claude-code", "all"}:
        print(f"  - Claude Code Plugin (native MCP + Skill): run `claude --plugin-dir {ROOT}`")
    if args.mode in {"codex", "chatgpt", "all"}:
        print(f"  - Codex CLI / ChatGPT Desktop: config written to {codex_config_path()} (or add STDIO server pointing to {SERVER_SCRIPT.resolve()}).")
        print("  - ChatGPT Web Connectors (Streamable HTTP + search/fetch): run `python3 mcp/http_server.py --port 8765 --token YOUR_SECRET` and tunnel over HTTPS.")
    print("  - If tools do not appear right away, refresh the UI or restart the desktop app.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
