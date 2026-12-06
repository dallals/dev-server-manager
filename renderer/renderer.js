const listEl = document.getElementById('server-list');
const emptyEl = document.getElementById('empty');
const statusEl = document.getElementById('status');
const refreshBtn = document.getElementById('refresh-btn');
const onlyDevToggle = document.getElementById('only-dev');
const lastScanEl = document.getElementById('last-scan');

let servers = [];

function showStatus(message, kind = 'info') {
  statusEl.textContent = message;
  statusEl.className = `status ${kind}`;
  statusEl.classList.remove('hidden');
}

function clearStatus() {
  statusEl.classList.add('hidden');
  statusEl.textContent = '';
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function render() {
  const onlyDev = onlyDevToggle.checked;
  const visible = servers.filter((s) => (onlyDev ? s.likelyDev : true));

  listEl.innerHTML = '';
  emptyEl.classList.toggle('hidden', visible.length > 0);

  for (const server of visible) {
    const card = document.createElement('div');
    card.className = 'server-card';
    card.dataset.pid = server.pid;

    const ports = server.ports.map((p) => `<span class="port-badge">:${p.port}</span>`).join(' ');
    const devTag = server.likelyDev ? '<span class="dev-tag">DEV</span>' : '';
    const command = escapeHtml(server.command || '(unknown command)');

    card.innerHTML = `
      <div class="server-info">
        <div class="server-top">
          ${ports}
          <span class="server-name">${escapeHtml(server.name)}</span>
          <span class="pid">PID ${server.pid}</span>
          ${devTag}
        </div>
        <div class="command" title="${command}">${command}</div>
      </div>
      <button class="btn btn-danger stop-btn" data-pid="${server.pid}">Stop</button>
    `;
    listEl.appendChild(card);
  }
}

async function scan() {
  refreshBtn.disabled = true;
  clearStatus();
  try {
    const result = await window.devServers.scan();
    if (!result.ok) {
      showStatus(result.error || 'Scan failed', 'error');
      return;
    }
    servers = result.servers;
    render();
    lastScanEl.textContent = `Last scanned: ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    showStatus('Scan failed: ' + err.message, 'error');
  } finally {
    refreshBtn.disabled = false;
  }
}

async function stopServer(pid, button) {
  if (!confirm(`Stop process ${pid}?`)) return;
  button.disabled = true;
  button.textContent = 'Stopping…';
  clearStatus();
  try {
    const result = await window.devServers.stop(pid);
    if (result.ok) {
      showStatus(
        result.forced
          ? `Process ${pid} did not exit gracefully and was force-killed.`
          : `Process ${pid} stopped.`,
        'info'
      );
      await scan();
    } else {
      showStatus(result.error || `Failed to stop ${pid}`, 'error');
      button.disabled = false;
      button.textContent = 'Stop';
    }
  } catch (err) {
    showStatus('Failed to stop process: ' + err.message, 'error');
    button.disabled = false;
    button.textContent = 'Stop';
  }
}

listEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.stop-btn');
  if (btn) stopServer(parseInt(btn.dataset.pid, 10), btn);
});

refreshBtn.addEventListener('click', scan);
onlyDevToggle.addEventListener('change', render);

scan();