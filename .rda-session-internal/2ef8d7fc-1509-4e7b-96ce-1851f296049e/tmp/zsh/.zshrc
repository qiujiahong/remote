typeset -gr RDA_WORKSPACE_ROOT_ABS='/Users/jgdt/Desktop/codes/remote'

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
