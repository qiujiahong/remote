const fs = require('node:fs');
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

function prepareWorkspaceSandbox({ config, sessionId, shellPath, workspaceRoot }) {
  const status = getWorkspaceSandboxStatus(config);
  if (!status.available) {
    return null;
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

  fs.writeFileSync(profilePath, buildSandboxProfile({
    shellPath,
    workspaceRoot,
  }), 'utf8');

  fs.writeFileSync(launcherPath, buildLauncherScript(), { encoding: 'utf8', mode: 0o755 });
  fs.chmodSync(launcherPath, 0o755);

  return {
    command: launcherPath,
    environment: {
      RDA_WORKSPACE_ROOT: workspaceRoot,
      RDA_WORKSPACE_SANDBOX_BINARY: config.workspaceSandboxBinary,
      RDA_WORKSPACE_SANDBOX_PROFILE: profilePath,
      RDA_WORKSPACE_SHELL: shellPath,
      RDA_WORKSPACE_BASH_RC: shellFiles.bashRcPath,
      RDA_WORKSPACE_FISH_CONFIG_DIR: shellFiles.fishConfigDir,
      RDA_WORKSPACE_TMPDIR: tempDir,
      RDA_WORKSPACE_ZDOTDIR: shellFiles.zshDir,
    },
    internalDir,
    runtimeDir,
    tempDir,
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
  const rules = [
    '(version 1)',
    '(deny default)',
    '(import "/System/Library/Sandbox/Profiles/system.sb")',
    '(allow process*)',
    '(allow network*)',
    '(allow file-read* file-write* file-map-executable (subpath ' + literal(workspaceRoot) + '))',
  ];

  for (const safeRoot of SAFE_EXECUTABLE_ROOTS) {
    rules.push('(allow file-read* file-map-executable (subpath ' + literal(safeRoot) + '))');
  }

  if (!SAFE_EXECUTABLE_ROOTS.some((root) => isSameOrDescendant(root, shellPath))) {
    rules.push('(allow file-read* file-map-executable (literal ' + literal(shellPath) + '))');
    rules.push('(allow file-read-metadata file-test-existence (path-ancestors ' + literal(shellPath) + '))');
  }

  return `${rules.join('\n')}\n`;
}

function buildLauncherScript() {
  return `#!/bin/sh
set -eu

mkdir -p "$RDA_WORKSPACE_TMPDIR"
export HOME="$RDA_WORKSPACE_ROOT"
export TMPDIR="$RDA_WORKSPACE_TMPDIR"
export HISTFILE="$RDA_WORKSPACE_TMPDIR/.shell_history"
export XDG_CACHE_HOME="$RDA_WORKSPACE_TMPDIR/xdg-cache"
export XDG_CONFIG_HOME="$RDA_WORKSPACE_TMPDIR/xdg-config"
export ZDOTDIR="$RDA_WORKSPACE_ZDOTDIR"
export CDPATH=
mkdir -p "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME" "$ZDOTDIR" "$RDA_WORKSPACE_FISH_CONFIG_DIR"

SHELL_NAME="$(basename "$RDA_WORKSPACE_SHELL")"
case "$SHELL_NAME" in
  zsh)
    exec "$RDA_WORKSPACE_SANDBOX_BINARY" -f "$RDA_WORKSPACE_SANDBOX_PROFILE" "$RDA_WORKSPACE_SHELL" -i -o NO_MONITOR -o NO_GLOBAL_RCS
    ;;
  bash)
    exec "$RDA_WORKSPACE_SANDBOX_BINARY" -f "$RDA_WORKSPACE_SANDBOX_PROFILE" "$RDA_WORKSPACE_SHELL" --noprofile --rcfile "$RDA_WORKSPACE_BASH_RC" -i
    ;;
  fish)
    export XDG_CONFIG_HOME="$RDA_WORKSPACE_FISH_CONFIG_DIR"
    exec "$RDA_WORKSPACE_SANDBOX_BINARY" -f "$RDA_WORKSPACE_SANDBOX_PROFILE" "$RDA_WORKSPACE_SHELL" --private
    ;;
  *)
    exec "$RDA_WORKSPACE_SANDBOX_BINARY" -f "$RDA_WORKSPACE_SANDBOX_PROFILE" "$RDA_WORKSPACE_SHELL"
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

bindkey -e
bindkey '^[[A' up-line-or-history
bindkey '^[[OA' up-line-or-history
bindkey '^[[B' down-line-or-history
bindkey '^[[OB' down-line-or-history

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

bind '"\\e[A": previous-history'
bind '"\\eOA": previous-history'
bind '"\\e[B": next-history'
bind '"\\eOB": next-history'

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

module.exports = {
  buildBashRc,
  buildFishRc,
  buildLauncherScript,
  buildZshRc,
  cleanupWorkspaceSandbox,
  getWorkspaceSandboxStatus,
  prepareWorkspaceSandbox,
};
