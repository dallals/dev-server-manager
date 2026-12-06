// Test the REAL scan logic from main.js by stubbing electron's ipcMain.
const Module = require('module');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request === 'electron') return require.resolve('./electron-stub.js');
  return origResolve.call(this, request, ...args);
};

// electron-stub must exist; create it inline via a temp path trick:
require('fs').writeFileSync(
  require('path').join(__dirname, 'electron-stub.js'),
  `module.exports = {
    app: { whenReady: () => ({ then: () => {} }), on: () => {} },
    BrowserWindow: function () {},
    ipcMain: { handle: (chan, fn) => { global.__handlers = global.__handlers || {}; global.__handlers[chan] = fn; } }
  };\n`
);

require('./main.js');

(async () => {
  const scan = global.__handlers['servers:scan'];
  const result = await scan();
  console.log('ok:', result.ok);
  console.log('total processes:', result.servers.length);
  console.log('\n-- flagged as DEV --');
  for (const s of result.servers.filter((x) => x.likelyDev)) {
    console.log(`PID ${s.pid} [${s.name}] ports: ${s.ports.map((p) => p.port).join(', ')}`);
    console.log('   cmd:', (s.command || '').slice(0, 110));
  }
  console.log('\n-- not flagged (first 8) --');
  for (const s of result.servers.filter((x) => !x.likelyDev).slice(0, 8)) {
    console.log(`PID ${s.pid} [${s.name}] ports: ${s.ports.map((p) => p.port).join(', ')}`);
  }
})();