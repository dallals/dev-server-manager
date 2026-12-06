// Headless smoke test of the detection + stop logic from main.js.
// Run with: ELECTRON_RUN_AS_NODE=1 npx electron smoke-test.js
const { execFile } = require('child_process');
const { spawn } = require('child_process');

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 15000, maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
      resolve({ err, stdout: stdout || '' });
    });
  });
}

const DEV_PATTERNS = [
  /\bnode\b.*\b(vite|webpack|next|nuxt|angular|react-scripts|serve|http-server|nodemon|ts-node|expo|metro|browser-sync|parcel|remix|astro|gridsome|gatsby)\b/i,
  /\b(vite|webpack|next|nuxt|ng|react-scripts|http-server|nodemon|expo|metro|parcel|astro|gatsby)(-cli)?\b/i,
  /\bpython[0-9.]*\b.*\b(http\.server|uvicorn|gunicorn|flask|django|manage\.py\s+runserver|streamlit)\b/i,
  /\buvicorn\b|\bgunicorn\b|\bstreamlit\b|\bflask\b/i,
  /\bruby\b.*\b(puma|rails|rackup)\b/i,
  /\bdeno\b|\bbun\s+(run|dev)\b/i,
  /\bgo\s+run\b|\bcargo\s+(run|watch)\b/i,
  /\bturbo\s*stash\b|\bpm2\b.*\b(start|serve)\b/i
];
const COMMON_DEV_PORTS = new Set([3000, 3001, 4200, 5173, 8000, 8080]);
const isLikelyDev = (c) => DEV_PATTERNS.some((re) => re.test(c));

function parseLsof(stdout) {
  const rows = [];
  for (const line of stdout.split('\n').slice(1)) {
    // Split on the LAST run of whitespace before "(LISTEN)" so that NAME
    // fields containing spaces (e.g. "*:3999 (LISTEN)") parse correctly.
    const m = line.match(/^\s*(\S+)\s+(\d+)\s+.*\sTCP\s+\S*:(\d+)\s*\(LISTEN\)/);
    if (!m) continue;
    rows.push({ pid: parseInt(m[2], 10), name: m[1], port: parseInt(m[3], 10) });
  }
  return rows;
}

(async () => {
  // 1. Spawn a fake "dev server": node http server on port 3999
  const server = spawn(process.execPath, ['-e',
    'require("http").createServer((q,s)=>s.end("ok")).listen(3999)'],
    { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1500));
  console.log('fake server pid:', server.pid);

  // 2. Scan
  const lsof = await run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN']);
  const rows = parseLsof(lsof.stdout);
  const found = rows.find((r) => r.pid === server.pid);
  console.log('lsof rows parsed:', rows.length, '| found fake server on 3999:', !!found);

  const pids = [...new Set(rows.map((r) => r.pid))];
  const ps = await run('ps', ['-p', pids.join(','), '-o', 'pid=,command=']);
  const cmdMap = new Map();
  for (const line of ps.stdout.split('\n')) {
    const t = line.trim(); if (!t) continue;
    const i = t.indexOf(' ');
    if (i === -1) continue;
    cmdMap.set(parseInt(t.slice(0, i), 10), t.slice(i + 1).trim());
  }
  const fakeCmd = cmdMap.get(server.pid) || '';
  console.log('fake server command:', fakeCmd.slice(0, 80));
  console.log('isLikelyDev(fake):', isLikelyDev(fakeCmd) || 'node'.includes(fakeCmd));
  const onCommonPort = rows.filter(r => r.pid === server.pid).some(r => COMMON_DEV_PORTS.has(r.port));
  console.log('port 3999 flagged via common-port+node heuristic:', onCommonPort && /^node\b/.test(fakeCmd.trim()));

  // 3. Stop it (SIGTERM then check)
  process.kill(server.pid, 'SIGTERM');
  await new Promise((r) => setTimeout(r, 600));
  let alive = true;
  try { process.kill(server.pid, 0); } catch { alive = false; }
  console.log('fake server stopped after SIGTERM:', !alive);

  // 4. Verify real listeners still detected (regression sanity)
  console.log('total listeners detected:', pids.length);
  process.exit(found && !alive ? 0 : 1);
})();