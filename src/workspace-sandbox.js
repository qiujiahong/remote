const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SAFE_EXECUTABLE_ROOTS = [
  '/bin',
  '/sbin',
  '/usr',
  '/opt/homebrew',
  '/private/etc',
];

function getWorkspaceSandboxStatus(config) {
  if (!config.workspaceSandboxEnabled) {
    return {
      available: false,
      enabled: false,
      reason: 'workspace sandbox disabled',
    };
  }

  if (process.platform !== 'darwin') {
    return {
      available: false,
      enabled: false,
      reason: 'workspace sandbox currently targets macOS sandbox-exec',
    };
  }

  if (!config.workspaceSandboxBinary || !fs.existsSync(config.workspaceSandboxBinary)) {
    return {
      available: false,
      enabled: true,
      reason: 'sandbox-exec binary not found',
    };
  }

  return {
    available: true,
    enabled: true,
    binary: config.workspaceSandboxBinary,
  };
}

function prepareWorkspaceSandbox({ config, sessionId, shellPath, runtimeMode = 'workspace', workspaceRoot }) {
  const status = getWorkspaceSandboxStatus(config);
  const useSandbox = runtimeMode !== 'tooling' && status.available;
  if (!status.available) {
    if (runtimeMode !== 'tooling') {
      return null;
    }
  }

  const runtimeDir = path.join(config.runtimeDir, 'workspace-sandbox', sessionId);
  const internalDir = path.join(workspaceRoot, '.rda-session-internal', sessionId);
  const tempDir = path.join(internalDir, 'tmp');
  const profilePath = path.join(runtimeDir, 'profile.sb');
  const launcherPath = path.join(runtimeDir, 'launch-shell.sh');

  cleanupWorkspaceSandbox({ config, sessionId, workspaceRoot });

  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.mkdirSync(tempDir, { recursive: true });
  const shellFiles = writeShellBoundaryFiles({ tempDir, workspaceRoot });

  if (useSandbox) {
    fs.writeFileSync(profilePath, buildSandboxProfile({
      shellPath,
      workspaceRoot,
    }), 'utf8');
  }

  fs.writeFileSync(launcherPath, buildLauncherScript(), { encoding: 'utf8', mode: 0o755 });
  fs.chmodSync(launcherPath, 0o755);

  return {
    command: launcherPath,
    environment: {
      LANG: config.terminalLocale || process.env.LANG || 'en_US.UTF-8',
      LC_CTYPE: config.terminalLocale || process.env.LC_CTYPE || process.env.LANG || 'en_US.UTF-8',
      RDA_WORKSPACE_HOME: runtimeMode === 'tooling'
        ? path.resolve(process.env.HOME || os.homedir() || workspaceRoot)
        : workspaceRoot,
      RDA_WORKSPACE_ROOT: workspaceRoot,
      RDA_WORKSPACE_SANDBOX_BINARY: useSandbox ? config.workspaceSandboxBinary : '',
      RDA_WORKSPACE_SANDBOX_PROFILE: useSandbox ? profilePath : '',
      RDA_WORKSPACE_SHELL: shellPath,
      RDA_WORKSPACE_BASH_RC: shellFiles.bashRcPath,
      RDA_WORKSPACE_FISH_CONFIG_DIR: shellFiles.fishConfigDir,
      RDA_WORKSPACE_TMPDIR: tempDir,
      RDA_WORKSPACE_USE_SANDBOX: useSandbox ? '1' : '0',
      RDA_WORKSPACE_ZDOTDIR: shellFiles.zshDir,
    },
    internalDir,
    runtimeDir,
    tempDir,
  };
}

function inspectWorkspaceRuntime({
  config,
  sessionId,
  runtimeMode = 'workspace',
  sandboxStatus = getWorkspaceSandboxStatus(config),
}) {
  const profilePath = path.join(config.runtimeDir, 'workspace-sandbox', sessionId, 'profile.sb');
  const normalizedRuntimeMode = runtimeMode === 'tooling' ? 'tooling' : 'workspace';
  const profileExists = fs.existsSync(profilePath);

  if (normalizedRuntimeMode === 'tooling') {
    return {
      profileExists,
      requiresRestart: profileExists,
      sandboxVersion: profileExists ? 'stale-workspace' : 'tooling',
    };
  }

  if (!sandboxStatus?.available) {
    return {
      profileExists,
      requiresRestart: false,
      sandboxVersion: 'current',
    };
  }

  if (!profileExists) {
    return {
      profileExists: false,
      requiresRestart: true,
      sandboxVersion: 'missing',
    };
  }

  const profile = fs.readFileSync(profilePath, 'utf8');
  const currentProfile = profile.includes('(system-network)') && profile.includes('(path-ancestors ');
  return {
    profileExists: true,
    requiresRestart: !currentProfile,
    sandboxVersion: currentProfile ? 'current' : 'legacy',
  };
}

function cleanupWorkspaceSandbox({ config, sessionId, workspaceRoot }) {
  if (!sessionId) {
    return;
  }

  fs.rmSync(path.join(config.runtimeDir, 'workspace-sandbox', sessionId), {
    force: true,
    recursive: true,
  });

  if (workspaceRoot) {
    fs.rmSync(path.join(workspaceRoot, '.rda-session-internal', sessionId), {
      force: true,
      recursive: true,
    });

    pruneIfEmpty(path.join(workspaceRoot, '.rda-session-internal'));
  }
}

function buildSandboxProfile({ shellPath, workspaceRoot }) {
  const executableRoots = getExecutableRoots(shellPath);
  const rules = [
    '(version 1)',
    '(deny default)',
    '(import "/System/Library/Sandbox/Profiles/system.sb")',
    '(system-network)',
    '(allow process*)',
    '(allow network*)',
    '(allow file-read* file-write* file-map-executable (subpath ' + literal(workspaceRoot) + '))',
  ];

  for (const safeRoot of executableRoots) {
    rules.push('(allow file-read* file-map-executable (subpath ' + literal(safeRoot) + '))');
    rules.push('(allow file-read-metadata file-test-existence (path-ancestors ' + literal(safeRoot) + '))');
  }

  if (!executableRoots.some((root) => isSameOrDescendant(root, shellPath))) {
    rules.push('(allow file-read* file-map-executable (literal ' + literal(shellPath) + '))');
    rules.push('(allow file-read-metadata file-test-existence (path-ancestors ' + literal(shellPath) + '))');
  }

  return `${rules.join('\n')}\n`;
}

function buildLauncherScript() {
  return `#!/bin/sh
set -eu

mkdir -p "$RDA_WORKSPACE_TMPDIR"
export HOME="$RDA_WORKSPACE_HOME"
export TMPDIR="$RDA_WORKSPACE_TMPDIR"
export HISTFILE="$RDA_WORKSPACE_TMPDIR/.shell_history"
export LANG="\${LANG:-en_US.UTF-8}"
export LC_CTYPE="\${LC_CTYPE:-$LANG}"
export XDG_CACHE_HOME="$RDA_WORKSPACE_TMPDIR/xdg-cache"
export XDG_CONFIG_HOME="$RDA_WORKSPACE_TMPDIR/xdg-config"
export ZDOTDIR="$RDA_WORKSPACE_ZDOTDIR"
export CDPATH=
mkdir -p "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME" "$ZDOTDIR" "$RDA_WORKSPACE_FISH_CONFIG_DIR"

SHELL_NAME="$(basename "$RDA_WORKSPACE_SHELL")"

if [ "\${RDA_WORKSPACE_USE_SANDBOX:-0}" = "1" ] && [ -n "\${RDA_WORKSPACE_SANDBOX_BINARY:-}" ] && [ -n "\${RDA_WORKSPACE_SANDBOX_PROFILE:-}" ]; then
  case "$SHELL_NAME" in
    zsh)
      exec "$RDA_WORKSPACE_SANDBOX_BINARY" -f "$RDA_WORKSPACE_SANDBOX_PROFILE" -- "$RDA_WORKSPACE_SHELL" -i -o NO_MONITOR -o NO_GLOBAL_RCS
      ;;
    bash)
      exec "$RDA_WORKSPACE_SANDBOX_BINARY" -f "$RDA_WORKSPACE_SANDBOX_PROFILE" -- "$RDA_WORKSPACE_SHELL" --noprofile --rcfile "$RDA_WORKSPACE_BASH_RC" -i
      ;;
    fish)
      export XDG_CONFIG_HOME="$RDA_WORKSPACE_FISH_CONFIG_DIR"
      exec "$RDA_WORKSPACE_SANDBOX_BINARY" -f "$RDA_WORKSPACE_SANDBOX_PROFILE" -- "$RDA_WORKSPACE_SHELL" --private
      ;;
    *)
      exec "$RDA_WORKSPACE_SANDBOX_BINARY" -f "$RDA_WORKSPACE_SANDBOX_PROFILE" -- "$RDA_WORKSPACE_SHELL"
      ;;
  esac
fi

case "$SHELL_NAME" in
  zsh)
    exec "$RDA_WORKSPACE_SHELL" -i -o NO_MONITOR -o NO_GLOBAL_RCS
    ;;
  bash)
    exec "$RDA_WORKSPACE_SHELL" --noprofile --rcfile "$RDA_WORKSPACE_BASH_RC" -i
    ;;
  fish)
    export XDG_CONFIG_HOME="$RDA_WORKSPACE_FISH_CONFIG_DIR"
    exec "$RDA_WORKSPACE_SHELL" --private
    ;;
  *)
    exec "$RDA_WORKSPACE_SHELL"
    ;;
esac
`;
}

function literal(value) {
  return `"${String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

function writeShellBoundaryFiles({ tempDir, workspaceRoot }) {
  const zshDir = path.join(tempDir, 'zsh');
  const bashRcPath = path.join(tempDir, 'bashrc');
  const fishConfigDir = path.join(tempDir, 'fish-config');
  const fishRcDir = path.join(fishConfigDir, 'fish');

  fs.mkdirSync(zshDir, { recursive: true });
  fs.mkdirSync(fishRcDir, { recursive: true });

  fs.writeFileSync(path.join(zshDir, '.zshrc'), buildZshRc(workspaceRoot), 'utf8');
  fs.writeFileSync(path.join(zshDir, '.zshenv'), 'unsetopt GLOBAL_RCS\n', 'utf8');
  fs.writeFileSync(bashRcPath, buildBashRc(workspaceRoot), 'utf8');
  fs.writeFileSync(path.join(fishRcDir, 'config.fish'), buildFishRc(workspaceRoot), 'utf8');

  return {
    bashRcPath,
    fishConfigDir,
    zshDir,
  };
}

function buildZshRc(workspaceRoot) {
  const quotedRoot = shellQuote(workspaceRoot);
  return `typeset -gr RDA_WORKSPACE_ROOT_ABS=${quotedRoot}
export HISTFILE="${'${HISTFILE:-$HOME/.zhistory}'}"
export HISTSIZE=5000
export SAVEHIST=5000
setopt APPEND_HISTORY SHARE_HISTORY HIST_IGNORE_DUPS HIST_IGNORE_SPACE HIST_FIND_NO_DUPS AUTO_LIST AUTO_MENU COMPLETE_IN_WORD
zmodload zsh/complist
autoload -Uz compinit history-beginning-search-backward-end history-beginning-search-forward-end
compinit -d "$RDA_WORKSPACE_TMPDIR/.zcompdump"

bindkey -e
bindkey '^[[A' up-line-or-history
bindkey '^[[OA' up-line-or-history
bindkey '^[[B' down-line-or-history
bindkey '^[[OB' down-line-or-history
[[ -n "$terminfo[kcuu1]" ]] && bindkey "$terminfo[kcuu1]" up-line-or-history
[[ -n "$terminfo[kcud1]" ]] && bindkey "$terminfo[kcud1]" down-line-or-history
bindkey '^[OA' up-line-or-history
bindkey '^[OB' down-line-or-history
bindkey '^I' expand-or-complete
bindkey '^[[Z' reverse-menu-complete
[[ -n "$terminfo[kcbt]" ]] && bindkey "$terminfo[kcbt]" reverse-menu-complete
zstyle ':completion:*' menu select
zstyle ':completion:*' matcher-list 'm:{a-z}={A-Za-z}'

_rda_workspace_recover() {
  builtin cd -- "$RDA_WORKSPACE_ROOT_ABS" 2>/dev/null || return 1
}

_rda_workspace_inside() {
  local current
  current="$(/bin/pwd -P 2>/dev/null)" || return 1
  case "$current/" in
    "$RDA_WORKSPACE_ROOT_ABS"/|"$RDA_WORKSPACE_ROOT_ABS"/*)
      return 0
      ;;
  esac
  return 1
}

cd() {
  builtin cd "$@" || return $?
  _rda_workspace_inside && return 0
  _rda_workspace_recover >/dev/null 2>&1 || true
  print -u2 -- "cd: workspace root boundary reached"
  return 1
}

pushd() {
  builtin pushd "$@" || return $?
  _rda_workspace_inside && return 0
  _rda_workspace_recover >/dev/null 2>&1 || true
  print -u2 -- "pushd: workspace root boundary reached"
  return 1
}

popd() {
  builtin popd "$@" || return $?
  _rda_workspace_inside && return 0
  _rda_workspace_recover >/dev/null 2>&1 || true
  print -u2 -- "popd: workspace root boundary reached"
  return 1
}
`;
}

function buildBashRc(workspaceRoot) {
  const quotedRoot = shellQuote(workspaceRoot);
  return `RDA_WORKSPACE_ROOT_ABS=${quotedRoot}
HISTFILE="${'${HISTFILE:-$HOME/.bash_history}'}"
HISTSIZE=5000
HISTFILESIZE=5000
shopt -s histappend
bind 'set show-all-if-ambiguous on'
bind 'set completion-ignore-case on'
bind 'set menu-complete-display-prefix on'

bind '"\\e[A": previous-history'
bind '"\\eOA": previous-history'
bind '"\\e[B": next-history'
bind '"\\eOB": next-history'
bind '"\\t": menu-complete'

if [ -r /opt/homebrew/etc/profile.d/bash_completion.sh ]; then
  . /opt/homebrew/etc/profile.d/bash_completion.sh
elif [ -r /usr/local/etc/profile.d/bash_completion.sh ]; then
  . /usr/local/etc/profile.d/bash_completion.sh
elif [ -r /etc/bash_completion ]; then
  . /etc/bash_completion
fi

__rda_workspace_recover() {
  builtin cd -- "$RDA_WORKSPACE_ROOT_ABS" 2>/dev/null || return 1
}

__rda_workspace_inside() {
  local current
  current="$(/bin/pwd -P 2>/dev/null)" || return 1
  case "$current/" in
    "$RDA_WORKSPACE_ROOT_ABS"/|"$RDA_WORKSPACE_ROOT_ABS"/*)
      return 0
      ;;
  esac
  return 1
}

cd() {
  builtin cd "$@" || return $?
  __rda_workspace_inside && return 0
  __rda_workspace_recover >/dev/null 2>&1 || true
  printf '%s\\n' 'cd: workspace root boundary reached' >&2
  return 1
}

pushd() {
  builtin pushd "$@" || return $?
  __rda_workspace_inside && return 0
  __rda_workspace_recover >/dev/null 2>&1 || true
  printf '%s\\n' 'pushd: workspace root boundary reached' >&2
  return 1
}

popd() {
  builtin popd "$@" || return $?
  __rda_workspace_inside && return 0
  __rda_workspace_recover >/dev/null 2>&1 || true
  printf '%s\\n' 'popd: workspace root boundary reached' >&2
  return 1
}
`;
}

function buildFishRc(workspaceRoot) {
  const quotedRoot = shellQuote(workspaceRoot);
  return `set -gx RDA_WORKSPACE_ROOT_ABS ${quotedRoot}
set -gx fish_history rda_workspace_history

bind \\e\\[A up-or-search
bind \\eOA up-or-search
bind \\e\\[B down-or-search
bind \\eOB down-or-search

function __rda_workspace_recover
  builtin cd -- "$RDA_WORKSPACE_ROOT_ABS" 2>/dev/null
end

function __rda_workspace_inside
  set -l current (/bin/pwd -P 2>/dev/null)
  if test $status -ne 0
    return 1
  end
  switch "$current/"
    case "$RDA_WORKSPACE_ROOT_ABS"/ "$RDA_WORKSPACE_ROOT_ABS"/*
      return 0
  end
  return 1
end

function cd
  builtin cd $argv
  or return $status
  __rda_workspace_inside
  and return 0
  __rda_workspace_recover >/dev/null 2>&1
  echo 'cd: workspace root boundary reached' >&2
  return 1
end

function pushd
  builtin pushd $argv
  or return $status
  __rda_workspace_inside
  and return 0
  __rda_workspace_recover >/dev/null 2>&1
  echo 'pushd: workspace root boundary reached' >&2
  return 1
end

function popd
  builtin popd $argv
  or return $status
  __rda_workspace_inside
  and return 0
  __rda_workspace_recover >/dev/null 2>&1
  echo 'popd: workspace root boundary reached' >&2
  return 1
end
`;
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'\\''`)}'`;
}

function isSameOrDescendant(rootPath, candidatePath) {
  const relative = path.relative(rootPath, candidatePath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function pruneIfEmpty(targetPath) {
  try {
    if (fs.existsSync(targetPath) && fs.readdirSync(targetPath).length === 0) {
      fs.rmdirSync(targetPath);
    }
  } catch (error) {
    // Ignore cleanup failures for best-effort session teardown.
  }
}

function getExecutableRoots(shellPath) {
  const roots = new Set(SAFE_EXECUTABLE_ROOTS);
  for (const entry of String(process.env.PATH || '').split(path.delimiter)) {
    addExecutableRootCandidates(roots, entry);
  }
  if (shellPath) {
    addExecutableRootCandidates(roots, shellPath);
  }
  return [...roots];
}

function addExecutableRootCandidates(roots, candidatePath) {
  const normalized = candidatePath && path.resolve(candidatePath);
  if (!normalized || !fs.existsSync(normalized)) {
    return;
  }

  const variants = new Set([normalized]);
  try {
    variants.add(fs.realpathSync(normalized));
  } catch (error) {
    // Ignore realpath failures and fall back to the original path.
  }

  for (const variant of variants) {
    let stat;
    try {
      stat = fs.statSync(variant);
    } catch (error) {
      continue;
    }

    const baseDir = stat.isDirectory() ? variant : path.dirname(variant);
    roots.add(baseDir);

    const parentOfBaseDir = path.dirname(baseDir);
    if (['bin', 'sbin', 'libexec'].includes(path.basename(baseDir)) && parentOfBaseDir !== path.parse(baseDir).root) {
      roots.add(parentOfBaseDir);
    }

    if (['bin', 'sbin', 'libexec'].includes(path.basename(parentOfBaseDir))) {
      const grandParentDir = path.dirname(parentOfBaseDir);
      if (grandParentDir !== path.parse(parentOfBaseDir).root) {
        roots.add(grandParentDir);
      }
    }
  }
}

module.exports = {
  buildBashRc,
  buildFishRc,
  buildLauncherScript,
  buildSandboxProfile,
  buildZshRc,
  cleanupWorkspaceSandbox,
  getWorkspaceSandboxStatus,
  inspectWorkspaceRuntime,
  prepareWorkspaceSandbox,
};
