# Condex terminal

A browser terminal for trying out Condex, a file system where files are peers joined by ties in named contexts instead of folders.

It needs Node 18 or newer and has no other dependencies.

## Try it

    node server.js

Then open http://localhost:8080.

## Run it on an Ubuntu server, with automatic updates

    git clone https://github.com/bravo945/condex-terminal.git
    cd condex-terminal
    ./install.sh

This keeps Condex running, starts it at boot, and checks the `main` branch every 5 minutes. A new version is tested first. If it fails its tests or doesn't start, the server stays on the version it has.

By default only the server itself can open the terminal. To open it from other devices on your network:

    HOST=0.0.0.0 ./install.sh

There is no login, so don't expose that port to the internet.

| To | Run |
| --- | --- |
| Update now | `systemctl --user start condex-terminal-update` |
| See past updates | `journalctl --user -u condex-terminal-update` |
| See if it's running | `systemctl --user status condex-terminal` |
| Pause updates | `systemctl --user disable --now condex-terminal-update.timer` |

What you make in Condex is saved in your browser, for the address you open it at. Updates don't touch it, but a different address or port starts empty.

## Files

- `condex.js`: the model and the shell
- `git.js`: reads Git repositories into Condex
- `index.html`: the screen and the live graph
- `server.js`: serves the page and fetches repositories
- `test.js`: run with `node test.js`
- `install.sh`, `update.sh`: the server setup and its updates
