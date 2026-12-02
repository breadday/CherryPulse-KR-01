const test = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const path = require('node:path');

test('missing favicon and assets return 404 without stopping cookie controls', {timeout:10000}, async () => {
  const server = spawn(process.execPath, [path.join(__dirname, 'serve_reservation_browser.cjs')]);
  let stderr = '';
  server.stderr.on('data', chunk => { stderr += chunk; });
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(([code]) => { throw Error(`early exit ${code}: ${stderr}`); }),
    ]);
    const origin = 'http://127.0.0.1:8765';
    assert.equal((await fetch(origin + '/__test')).status, 200);
    for (const url of ['/favicon.ico', '/missing.js']) {
      const response = await fetch(origin + url);
      assert.equal(response.status, 404);
      await response.text();
    }
    for (const action of ['release', 'reset', 'status']) {
      const response = await fetch(origin + '/__control', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action}),
      });
      assert.equal(response.status, 200);
      assert.equal(typeof await response.json(), 'object');
    }
    assert.equal((await fetch(origin + '/__test')).status, 200);
    assert.equal(stderr, '');
  } finally {
    server.kill();
    if(server.exitCode === null) await once(server, 'exit');
  }
});
