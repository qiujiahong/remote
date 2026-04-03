#!/bin/sh
set -eu

LAUNCH_AGENT_PLIST="$HOME/Library/LaunchAgents/com.remote.devassistant.plist"

launchctl unload "$LAUNCH_AGENT_PLIST" >/dev/null 2>&1 || true
rm -f "$LAUNCH_AGENT_PLIST"

echo "Removed launch agent: $LAUNCH_AGENT_PLIST"
echo "Deployment files remain under: $HOME/.remote-dev-assistant"
