#!/usr/bin/env bash
# Updates this copy of the Condex terminal from GitHub, then restarts it.
# install.sh sets this to run every 5 minutes. A new version is tried out first,
# and if it fails its tests or doesn't start, the running version stays.
set -euo pipefail

main() {
  cd "$(dirname "$(readlink -f "$0")")"
  git fetch --quiet
  local old new tmp port
  old=$(git rev-parse HEAD)
  new=$(git rev-parse '@{upstream}')
  # Nothing new on GitHub (or this copy has commits of its own on top)
  if git merge-base --is-ancestor "$new" "$old"; then echo "Already up to date (${old:0:7})."; return; fi

  tmp=$(mktemp -d)
  trap "rm -rf '$tmp'" EXIT
  git archive "$new" | tar -x -C "$tmp"
  if ! (cd "$tmp" && node test.js >/dev/null); then
    echo "Not updated: ${new:0:7} fails its tests. Still running ${old:0:7}." >&2; return 1
  fi
  port=$(node -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
  if ! starts "$tmp" "$port"; then
    echo "Not updated: ${new:0:7} doesn't start. Still running ${old:0:7}." >&2; return 1
  fi

  # Refuses, and changes nothing, if files edited here would be overwritten
  if ! git merge --quiet --ff-only "$new"; then
    echo "Not updated: this copy has changes that aren't on GitHub. See them with: git status" >&2; return 1
  fi
  systemctl --user restart condex-terminal.service
  echo "Updated ${old:0:7} to ${new:0:7}."
}

# Does the server in folder $1 answer on port $2 within 10 seconds?
starts() {
  local pid ok=1
  HOST=127.0.0.1 PORT=$2 node "$1/server.js" >/dev/null & pid=$!
  for _ in $(seq 20); do
    sleep 0.5
    kill -0 "$pid" 2>/dev/null || break
    if node -e "fetch('http://127.0.0.1:$2/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"; then ok=0; break; fi
  done
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  return $ok
}

main "$@"; exit
