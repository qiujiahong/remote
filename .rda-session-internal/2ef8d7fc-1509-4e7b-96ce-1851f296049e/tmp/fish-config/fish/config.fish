set -gx RDA_WORKSPACE_ROOT_ABS '/Users/jgdt/Desktop/codes/remote'

bind \e\[A up-or-search
bind \eOA up-or-search
bind \e\[B down-or-search
bind \eOB down-or-search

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
