const test = require('node:test');
const assert = require('node:assert/strict');
const { TmuxAdapter } = require('../src/tmux-adapter');

test('sendTextBlockToPane sends each startup command line followed by enter', () => {
  const adapter = new TmuxAdapter({}, {});
  const writes = [];
  adapter.sendKeysToPane = (paneId, data) => {
    writes.push({ paneId, data });
  };

  adapter.sendTextBlockToPane('%1', 'echo hello\npwd');

  assert.deepEqual(writes, [
    { paneId: '%1', data: 'echo hello' },
    { paneId: '%1', data: '\r' },
    { paneId: '%1', data: 'pwd' },
    { paneId: '%1', data: '\r' },
  ]);
});
