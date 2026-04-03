const { createConfig } = require('../src/config');
const { TmuxAdapter } = require('../src/tmux-adapter');

const config = createConfig();
const tmuxAdapter = new TmuxAdapter(config, console);

const checks = {
  node: process.version,
  databasePath: config.databasePath,
  tmuxBinary: config.tmuxBinary,
  tmuxAvailable: tmuxAdapter.isAvailable(),
  defaultShell: config.defaultShell,
  defaultWorkdir: config.defaultWorkdir,
};

console.log(JSON.stringify(checks, null, 2));
