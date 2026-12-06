const { app, BrowserWindow, ipcMain } = require('electron');
const { execFile } = require('child_process');
const path = require('path');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 640,
    title: 'DEV Server Manager',
    backgroundColor: '#0f1117',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ---------------------------------------------------------------------------
// Detection helpers (macOS / Linux)
// ---------------------------------------------------------------------------

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 15000, maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
      resolve({ err, stdout: stdout || '' });
    });
  });
}

// Patterns that identify likely development servers / tooling.
const DEV_PATTERNS = [
  /\bnode\b.*\b(vite|webpack|next|nuxt|angular|react-scripts|serve|http-server|nodemon|ts-node|expo|metro|browser-sync|parcel|remix|astro|gridsome|gatsby)\b/i,
  /\b(vite|webpack|next|nuxt|ng|react-scripts|http-server|nodemon|expo|metro|parcel|astro|gatsby)(-cli)?\b/i,
  /\bpython[0-9.]*\b.*\b(http\.server|uvicorn|gunicorn|flask|django|manage\.py\s+runserver|streamlit)\b/i,
  /\bmanage\.py\s+runserver\b/i,
  /\buvicorn\b|\bgunicorn\b|\bstreamlit\b|\bflask\b/i,
  /\bruby\b.*\b(puma|rails|rackup)\b/i,
  /\bpuma\b|\brails\s+s\b/i,
  /\bphp\b.*-S\b/,
  /\bdeno\b|\bbun\s+(run|dev)\b/i,
  /\bgo\s+run\b|\bcargo\s+(run|watch)\b/i,
  /\bjava\b.*\b(spring|tomcat|jetty)\b/i,
  /\bdotnet\s+run\b|\bdotnet-watch\b/i,
  /\bdev[_-]?server\b|\bwebpack-dev-server\b/i,
  /\bturbo\s*stash\b|\bpm2\b.*\b(start|serve)\b/i,
  /\bcelery\b|\bwatchman\b/i
];

// Ports commonly used by dev servers -- used as a weaker signal.
const COMMON_DEV_PORTS = new Set([
  3000, 3001, 3002, 4000, 4200, 4321, 5000, 5001, 5173, 5174,
  8000, 8008, 8080, 8081, 8888, 9000, 9090, 42069, 8100
]);

function isLikelyDev(commandLine) {
  return DEV_PATTERNS.some((re) => re.test(commandLine));
}

// Parse `lsof -nP -iTCP -sTCP:LISTEN` output into { pid, name, port } rows.
// Note: the NAME column can contain spaces (e.g. "*:3999 (LISTEN)"), so we
// anchor on the trailing "(LISTEN)" marker instead of fixed column indices.
function parseLsof(stdout) {
  const rows = [];
  const lines = stdout.split('\n').slice(1); // skip header
  for (const line of lines) {
    const m = line.match(/^\s*(\S+)\s+(\d+)\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+TCP\s+\S*:(\d+)\s*\(LISTEN\)/);
    if (!m) continue;
    const pid = parseInt(m[2], 10);
    if (!pid) continue;
    rows.push({ pid, name: m[1], port: parseInt(m[3], 10), address: line.trim().split(/\s+/).slice(-2).join(' ') });
  }
  return rows;
}

async function scanServers() {
  const lsof = await run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN']);
  if (lsof.err && !lsof.stdout) {
    return { ok: false, error: 'lsof failed: ' + lsof.err.message };
  }

  const rows = parseLsof(lsof.stdout);

  // Get full command lines for all unique pids in one ps call.
  const pids = [...new Set(rows.map((r) => r.pid))];
  const cmdMap = new Map();
  if (pids.length) {
    // ps accepts multiple -p args as comma separated list
    const ps = await run('ps', ['-p', pids.join(','), '-o', 'pid=,command=']);
    for (const line of ps.stdout.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const idx = trimmed.indexOf(' ');
      if (idx === -1) continue;
      const pid = parseInt(trimmed.slice(0, idx), 10);
      const command = trimmed.slice(idx + 1).trim();
      if (pid) cmdMap.set(pid, command);
    }
  }

  // Group rows by pid.
  const byPid = new Map();
  for (const row of rows) {
    if (!byPid.has(row.pid)) {
      const command = cmdMap.get(row.pid) || '';
      byPid.set(row.pid, {
        pid: row.pid,
        name: row.name,
        command,
        ports: [],
        likelyDev: isLikelyDev(command) || row.name.toLowerCase().includes('node')
      });
    }
    byPid.get(row.pid).ports.push({ port: row.port, address: row.address });
  }

  const servers = [...byPid.values()].map((s) => {
    // Strengthen the heuristic: command looks like dev tooling, or it is a
    // node/python process bound to a common dev port.
    if (!s.likelyDev && s.command) {
      const onCommonPort = s.ports.some((p) => COMMON_DEV_PORTS.has(p.port));
      const runtimeish = /^(node|python|deno|bun|ruby|php|java|dotnet|go)\b/i.test(s.command.trim());
      if (runtimeish && onCommonPort) s.likelyDev = true;
    }
    // System daemons that should never be presented as dev servers.
    const systemNames = /^(rapportd|ControlCe(nter)?|redis-server|postgres|mariadb|mysqld|launchd|systemd|Rsyslog|WindowServer|mds|mds_stores|identityservicesd|sharingd|remoted|usbmuxd)$|^\//.test(s.name);
    if (systemNames && !isLikelyDev(s.command)) s.likelyDev = false;
    return s;
  });

  servers.sort((a, b) => {
    if (a.likelyDev !== b.likelyDev) return a.likelyDev ? -1 : 1;
    return (a.ports[0]?.port || 0) - (b.ports[0]?.port || 0);
  });

  return { ok: true, servers };
}

// ---------------------------------------------------------------------------
// Stopping servers: SIGTERM first, escalate to SIGKILL if still alive.
// ---------------------------------------------------------------------------

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM'; // exists but not ours to signal
  }
}

async function stopServer(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return { ok: false, error: 'Invalid PID' };
  }
  if (pid === process.pid) {
    return { ok: false, error: 'Refusing to kill this app itself' };
  }
  if (!pidAlive(pid)) {
    return { ok: false, error: `Process ${pid} is not running` };
  }

  try {
    process.kill(pid, 'SIGTERM');
  } catch (e) {
    return { ok: false, error: `Could not signal ${pid}: ${e.message}` };
  }

  // Give it up to 4 seconds to exit gracefully.
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (!pidAlive(pid)) return { ok: true, forced: false };
    await new Promise((r) => setTimeout(r, 250));
  }

  try {
    process.kill(pid, 'SIGKILL');
    return { ok: true, forced: true };
  } catch (e) {
    return { ok: false, error: `Process ${pid} did not stop: ${e.message}` };
  }
}

ipcMain.handle('servers:scan', async () => scanServers());
ipcMain.handle('servers:stop', async (_event, pid) => stopServer(pid));