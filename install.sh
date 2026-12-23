#!/usr/bin/env bash
# Sets up the Condex terminal on Ubuntu: always on, and updated from GitHub every 5 minutes.
#   ./install.sh                         only this machine can open it, on port 8080
#   HOST=0.0.0.0 PORT=3000 ./install.sh  other devices can open it, on port 3000
# Run it as your normal user, not with sudo. Run it again to change the settings.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
die() { echo "$*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || die "Run this as your normal user, without sudo."
command -v git >/dev/null || die "Git is missing. Install it with: sudo apt install git"
node=$(command -v node) || die "Node.js is missing. Install version 18 or newer."
node=$(readlink -f "$node")
[ "$("$node" -p 'parseInt(process.versions.node)')" -ge 18 ] || die "Node.js is $("$node" -v). Condex needs version 18 or newer."
git rev-parse '@{upstream}' >/dev/null 2>&1 || die "This folder isn't a clone of the GitHub repo, so it can't update. Get it with git clone."
systemctl --user show-environment >/dev/null 2>&1 || die "Can't reach your user's systemd. Log in to the server directly or over SSH (not with su), then try again."

units="$HOME/.config/systemd/user"; conf="$HOME/.config/condex-terminal.env"
mkdir -p "$units"
# Settings given now win; otherwise keep the ones from last time
[ -f "$conf" ] && { h=${HOST:-}; p=${PORT:-}; . "$conf"; HOST=${h:-$HOST}; PORT=${p:-$PORT}; }
HOST=${HOST:-127.0.0.1}; PORT=${PORT:-8080}

systemctl --user stop condex-terminal.service 2>/dev/null || true
HOST=$HOST PORT=$PORT "$node" -e "const s=require('net').createServer();s.on('error',()=>process.exit(1));s.listen(+process.env.PORT,process.env.HOST,()=>s.close())" ||
  die "Port $PORT is already in use. If that's Condex started by hand, stop it and run this again. Otherwise choose another: PORT=3000 ./install.sh"
printf 'HOST=%s\nPORT=%s\n' "$HOST" "$PORT" > "$conf"

cat > "$units/condex-terminal.service" <<EOF
[Unit]
Description=Condex terminal

[Service]
WorkingDirectory=$PWD
EnvironmentFile=$conf
ExecStart="$node" server.js
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
EOF
cat > "$units/condex-terminal-update.service" <<EOF
[Unit]
Description=Update the Condex terminal from GitHub

[Service]
Type=oneshot
WorkingDirectory=$PWD
Environment="PATH=$(dirname "$node"):/usr/local/bin:/usr/bin:/bin"
ExecStart=/usr/bin/env bash update.sh
TimeoutStartSec=5min
EOF
cat > "$units/condex-terminal-update.timer" <<EOF
[Unit]
Description=Check GitHub for a new Condex terminal every 5 minutes

[Timer]
OnCalendar=*:0/5

[Install]
WantedBy=timers.target
EOF

# Lets it start at boot and keep running while you're logged out
[ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)" = yes ] || sudo loginctl enable-linger "$(id -un)"
systemctl --user daemon-reload
systemctl --user enable --quiet condex-terminal.service condex-terminal-update.timer
systemctl --user restart condex-terminal.service condex-terminal-update.timer

echo "Condex is running on port $PORT and checks GitHub every 5 minutes."
if [ "$HOST" = 127.0.0.1 ]; then echo "Only this machine can open it. To open it from other devices: HOST=0.0.0.0 ./install.sh"; fi
