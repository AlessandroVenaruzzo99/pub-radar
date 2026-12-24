#!/usr/bin/env node
/**
 * Zero-dependency Node local desktop server for PubRadar.
 * Serves ./dist statically and exposes /api/* endpoints backed by ./data/workspace.local.json.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const DATA_DIR = path.join(ROOT, 'data');
const VENUES_PATH = path.join(DATA_DIR, 'venues.json');
const SAMPLE_WS_PATH = path.join(DATA_DIR, 'workspace.sample.json');
const LOCAL_WS_PATH = process.env.PUBRADAR_WORKSPACE_PATH
  ? path.resolve(process.env.PUBRADAR_WORKSPACE_PATH)
  : path.join(DATA_DIR, 'workspace.local.json');
const REPORT_PATH = path.join(DATA_DIR, 'verification_report.json');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ics': 'text/calendar; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, data) {
  const payload = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

function ensureLocalWorkspace() {
  if (!fs.existsSync(LOCAL_WS_PATH)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(SAMPLE_WS_PATH)) {
      fs.copyFileSync(SAMPLE_WS_PATH, LOCAL_WS_PATH);
    } else {
      fs.writeFileSync(
        LOCAL_WS_PATH,
        JSON.stringify(
          {
            schema_version: 1,
            researcher_profile: {
              name: 'Researcher',
              affiliation: '',
              research_domain: 'Robotics & AI',
              use_default_catalog: true,
              onboarding_dismissed: false,
              language: 'en',
              crui_care_enabled: false,
              default_lead_weeks: 8,
            },
            archived_venues: [],
            custom_venues: [],
            venue_checklists: {},
            papers: [],
          },
          null,
          2,
        ) + '\n',
        'utf-8',
      );
    }
  }
  return JSON.parse(fs.readFileSync(LOCAL_WS_PATH, 'utf-8'));
}

function safeServeStatic(reqPath, res) {
  let clean = decodeURIComponent(reqPath.split('?')[0]);
  if (clean === '/') clean = '/index.html';

  // Allow direct access to bundled data fallback
  let filePath;
  if (clean.startsWith('/data/')) {
    const allowed = ['venues.json', 'workspace.sample.json', 'verification_report.json'];
    const base = path.basename(clean);
    if (!allowed.includes(base)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    filePath = path.join(DATA_DIR, base);
  } else {
    filePath = path.resolve(DIST_DIR, '.' + clean);
    if (!filePath.startsWith(DIST_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    const fallback = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(fallback)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fallback).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end('Not found — run npm run build first');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.json' || ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const method = req.method || 'GET';

  try {
    if (urlPath === '/api/health' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        mode: 'local_desktop',
        workspace_file: 'data/workspace.local.json',
        repo_path: ROOT,
      });
    }

    if (urlPath === '/api/venues' && method === 'GET') {
      const data = JSON.parse(fs.readFileSync(VENUES_PATH, 'utf-8'));
      return sendJson(res, 200, data);
    }

    if (urlPath === '/api/workspace' && method === 'GET') {
      return sendJson(res, 200, ensureLocalWorkspace());
    }

    if (urlPath === '/api/workspace' && (method === 'PUT' || method === 'POST')) {
      const raw = await readBody(req);
      const parsed = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) {
        return sendJson(res, 400, { error: 'Invalid workspace JSON' });
      }
      fs.writeFileSync(LOCAL_WS_PATH, JSON.stringify(parsed, null, 2) + '\n', 'utf-8');
      return sendJson(res, 200, { ok: true, saved_at: new Date().toISOString() });
    }

    if (urlPath === '/api/verification' && method === 'GET') {
      if (!fs.existsSync(REPORT_PATH)) {
        return sendJson(res, 200, { generated_at: null, mode: 'missing', total_venues: 0, summary: {}, items: [] });
      }
      return sendJson(res, 200, JSON.parse(fs.readFileSync(REPORT_PATH, 'utf-8')));
    }

    if (urlPath === '/api/verify' && method === 'POST') {
      const raw = await readBody(req);
      let opts = {};
      try {
        opts = raw ? JSON.parse(raw) : {};
      } catch {
        opts = {};
      }
      const args = [path.join(ROOT, 'scripts', 'verify_venues.py')];
      if (opts.dry_run) args.push('--dry-run');
      if (Number(opts.limit) > 0) args.push('--limit', String(Number(opts.limit)));
      if (opts.venue) args.push('--venue', String(opts.venue));

      return execFile('python3', args, { cwd: ROOT, timeout: 120000 }, (err, stdout, stderr) => {
        if (err) {
          return sendJson(res, 500, { ok: false, error: stderr || err.message });
        }
        const report = fs.existsSync(REPORT_PATH)
          ? JSON.parse(fs.readFileSync(REPORT_PATH, 'utf-8'))
          : null;
        return sendJson(res, 200, { ok: true, stdout: stdout.trim(), report });
      });
    }

    if (urlPath === '/api/match' && method === 'POST') {
      const raw = await readBody(req);
      const opts = raw ? JSON.parse(raw) : {};
      const args = [
        path.join(ROOT, 'scripts', 'pubradar_cli.py'),
        'match',
        '--query',
        String(opts.query || ''),
        '--topics',
        Array.isArray(opts.topics) ? opts.topics.join(',') : String(opts.topics || ''),
        '--theoretical',
        String(opts.theoretical ?? 50),
        '--applied',
        String(opts.applied ?? 80),
        '--industrial',
        String(opts.industrial ?? 50),
        '--type',
        String(opts.venue_type || 'all'),
        '--budget',
        String(opts.budget_mode || 'all'),
        '--indexed',
        String(opts.require_indexed || 'any'),
        '--ready-weeks',
        String(opts.ready_in_weeks ?? 8),
        '--top-k',
        String(opts.top_k ?? 20),
      ];
      return execFile('python3', args, { cwd: ROOT, timeout: 30000 }, (err, stdout, stderr) => {
        if (err) {
          return sendJson(res, 500, { ok: false, error: stderr || err.message });
        }
        try {
          return sendJson(res, 200, JSON.parse(stdout));
        } catch {
          return sendJson(res, 500, { ok: false, error: 'Invalid matcher output' });
        }
      });
    }

    return safeServeStatic(urlPath, res);
  } catch (exc) {
    return sendJson(res, 500, { error: exc.message || String(exc) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`PubRadar Desktop Server running at http://${HOST}:${PORT}`);
  console.log(`Local workspace: ${LOCAL_WS_PATH}`);
});
