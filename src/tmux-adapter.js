const { execFileSync, spawnSync } = require('node:child_process');
const os = require('node:os');
const pty = require('node-pty');

class TmuxAdapter {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
  }

  isAvailable() {
    const result = spawnSync(this.config.tmuxBinary, ['-V'], { encoding: 'utf8' });
    return result.status === 0;
  }

  createSession({ sessionName, cwd, shell, startupCommand, environment = {}, command }) {
    const args = ['new-session', '-d', '-s', sessionName, '-c', cwd];
    const sessionEnvironment = buildTerminalLocaleEnvironment(environment, this.config);
    for (const [key, value] of Object.entries(sessionEnvironment)) {
      args.push('-e', `${key}=${String(value)}`);
    }
    args.push(command || shell);
    this.runSync(args);
    if (startupCommand) {
      const paneId = this.getPrimaryPaneId(sessionName);
      this.sendTextBlockToPane(paneId, startupCommand);
    }
  }

  hasSession(sessionName) {
    try {
      this.runSync(['has-session', '-t', sessionName]);
      return true;
    } catch (error) {
      return false;
    }
  }

  killSession(sessionName) {
    this.runSync(['kill-session', '-t', sessionName]);
  }

  getPrimaryPaneId(sessionName) {
    const output = this.runSync(['list-panes', '-t', sessionName, '-F', '#{pane_id}'], { trim: true });
    return output.split('\n').find(Boolean);
  }

  getPaneCurrentPath(target) {
    return this.runSync(['display-message', '-p', '-t', target, '#{pane_current_path}'], { trim: true });
  }

  capturePane(target, lines = 2000) {
    return this.runSync(['capture-pane', '-p', '-J', '-S', `-${lines}`, '-t', target], { trim: false });
  }

  startControlClient({ sessionName, cols, rows, onData, onExit, onError }) {
    const term = pty.spawn(this.config.tmuxBinary, this.args(['attach-session', '-t', sessionName]), {
      name: 'xterm-256color',
      cols: Math.max(40, cols || 120),
      rows: Math.max(10, rows || 30),
      cwd: os.homedir(),
      env: buildTerminalLocaleEnvironment({
        ...process.env,
        TERM: 'xterm-256color',
      }, this.config),
    });

    term.onData((data) => {
      onData?.(data);
    });

    term.onExit(({ exitCode }) => {
      onExit?.(exitCode ?? 0);
    });

    term.on('error', (error) => {
      onError?.(error);
    });

    return {
      close: () => {
        try {
          term.kill();
        } catch (error) {
          this.logger?.warn?.('Failed to close pty client', { error: error.message });
        }
      },
      resize: (nextCols, nextRows) => {
        term.resize(Math.max(40, nextCols || 120), Math.max(10, nextRows || 30));
      },
      writeInput: (data) => {
        if (data) {
          term.write(data);
        }
      },
    };
  }

  runSync(args, options = {}) {
    const output = execFileSync(this.config.tmuxBinary, this.args(args), {
      encoding: 'utf8',
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    return options.trim === false ? output : output.trim();
  }

  args(args) {
    return ['-S', this.config.tmuxSocketPath, ...args];
  }

  sendKeysToPane(paneId, data) {
    if (!data) {
      return;
    }

    const specialKey = mapSpecialKey(data);
    if (specialKey) {
      this.runSync(['send-keys', '-t', paneId, specialKey]);
      return;
    }

    this.runSync(['send-keys', '-t', paneId, '-l', data]);
  }

  sendNamedKeyToPane(paneId, keyName) {
    if (!keyName) {
      return;
    }
    this.runSync(['send-keys', '-t', paneId, keyName]);
  }

  sendTextBlockToPane(paneId, text) {
    const normalized = String(text || '').replaceAll('\r\n', '\n');
    const lines = normalized.split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      if (lines[index]) {
        this.sendKeysToPane(paneId, lines[index]);
      }
      this.sendKeysToPane(paneId, '\r');
    }
  }
}

function buildTerminalLocaleEnvironment(environment = {}, config = {}) {
  const env = {
    ...environment,
  };
  const explicitLocale = String(config?.terminalLocale || '').trim();
  const locale = explicitLocale || String(env.LC_CTYPE || env.LANG || 'en_US.UTF-8').trim() || 'en_US.UTF-8';
  if (!env.LANG || explicitLocale) {
    env.LANG = locale;
  }
  if (!env.LC_CTYPE || explicitLocale) {
    env.LC_CTYPE = locale;
  }
  if (Object.prototype.hasOwnProperty.call(env, 'LC_ALL') && !env.LC_ALL) {
    delete env.LC_ALL;
  }
  return env;
}

function mapSpecialKey(data) {
  const mapping = new Map([
    ['\r', 'Enter'],
    ['\n', 'Enter'],
    ['\u007f', 'BSpace'],
    ['\b', 'BSpace'],
    ['\t', 'Tab'],
    ['\u001b[A', 'Up'],
    ['\u001b[B', 'Down'],
    ['\u001b[C', 'Right'],
    ['\u001b[D', 'Left'],
    ['\u001b[H', 'Home'],
    ['\u001b[F', 'End'],
    ['\u001b[3~', 'Delete'],
    ['\u001b[5~', 'PageUp'],
    ['\u001b[6~', 'PageDown'],
  ]);
  return mapping.get(data) || '';
}

module.exports = {
  TmuxAdapter,
  buildTerminalLocaleEnvironment,
};
