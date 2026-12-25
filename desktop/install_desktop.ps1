param(
  [switch]$WithAntigravityPlugin,
  [switch]$WithAntigravityMcp,
  [switch]$WithClaude,
  [switch]$WithChatGPT,
  [switch]$WithAllAI
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = (Resolve-Path (Join-Path $ScriptDir "..")).Path
Set-Location $RootDir

Write-Host "==> Checking prerequisites..."
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js >= 18 is required. Install it from https://nodejs.org/"
}
$NodeMajor = [int]((node -p "process.versions.node.split('.')[0]").Trim())
if ($NodeMajor -lt 18) {
  throw "Node.js >= 18 is required (found v$((node -p 'process.versions.node').Trim()))."
}

$PythonExe = $null
if (Get-Command python -ErrorAction SilentlyContinue) {
  $PythonExe = "python"
} elseif (Get-Command python3 -ErrorAction SilentlyContinue) {
  $PythonExe = "python3"
} else {
  throw "Python >= 3.10 is required."
}
& $PythonExe -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)"
if ($LASTEXITCODE -ne 0) {
  throw "Python >= 3.10 is required."
}

Write-Host "==> Installing build dependencies (Vite only)..."
if (Test-Path "package-lock.json") {
  npm ci
  if ($LASTEXITCODE -ne 0) { npm install }
} else {
  npm install
}

Write-Host "==> Building production bundle..."
npm run build

$DesktopDir = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $DesktopDir "PubRadar.lnk"
$TargetBat = Join-Path $RootDir "desktop\launch_windows.bat"

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $TargetBat
$Shortcut.WorkingDirectory = $RootDir
$Shortcut.Description = "PubRadar — Local-first Academic Publication Workbench"
$Shortcut.Save()
Write-Host "[OK] Created Windows Desktop shortcut: $ShortcutPath"

if ($WithAllAI) {
  Write-Host "==> Installing PubRadar integrations for Antigravity, Claude, and ChatGPT / Codex..."
  & $PythonExe (Join-Path $RootDir "scripts\setup_antigravity.py") --mode all
} else {
  if ($WithAntigravityPlugin) {
    Write-Host "==> Installing Antigravity Plugin (MCP + Skill)..."
    & $PythonExe (Join-Path $RootDir "scripts\setup_antigravity.py") --mode plugin
  }

  if ($WithAntigravityMcp) {
    Write-Host "==> Installing Antigravity Global MCP config..."
    & $PythonExe (Join-Path $RootDir "scripts\setup_antigravity.py") --mode mcp
  }

  if ($WithClaude) {
    Write-Host "==> Installing Claude Desktop / Cowork & Claude Code integration..."
    & $PythonExe (Join-Path $RootDir "scripts\setup_antigravity.py") --mode claude
    & $PythonExe (Join-Path $RootDir "scripts\setup_antigravity.py") --mode claude-code
  }

  if ($WithChatGPT) {
    Write-Host "==> Installing ChatGPT Desktop / Codex CLI integration..."
    & $PythonExe (Join-Path $RootDir "scripts\setup_antigravity.py") --mode chatgpt
  }
}

Write-Host ""
Write-Host "PubRadar installation complete!"
Write-Host "  - Double-click 'PubRadar' on your Desktop to launch."
Write-Host "  - Optional: click 'Install PubRadar' in Chrome/Edge to run as a standalone PWA window."
if (-not $WithAllAI -and -not $WithAntigravityPlugin -and -not $WithAntigravityMcp -and -not $WithClaude -and -not $WithChatGPT) {
  Write-Host "  - To connect Antigravity, Claude & ChatGPT/Codex: $PythonExe scripts\setup_antigravity.py --mode all"
}
