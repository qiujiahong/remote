const test = require('node:test');
const assert = require('node:assert/strict');
const { TmuxAdapter, buildTerminalLocaleEnvironment } = require('../src/tmux-adapter');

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

test('buildTerminalLocaleEnvironment injects UTF-8 locale defaults when absent', () => {
  const env = buildTerminalLocaleEnvironment({
    TERM: 'xterm-256color',
  }, {
    terminalLocale: 'en_US.UTF-8',
  });

  assert.equal(env.LANG, 'en_US.UTF-8');
  assert.equal(env.LC_CTYPE, 'en_US.UTF-8');
  assert.equal(env.TERM, 'xterm-256color');
});
