# Condex terminal

A browser terminal for trying out Condex, a file system where files are peers joined by ties in named contexts instead of folders.

It needs Node 18 or newer and has no other dependencies.

## Try it

    node server.js

Then open http://localhost:8080 for the terminal, http://localhost:8080/notes for the notebook, or http://localhost:8080/lii for the notebook's list explorer.

## Condex notes

A markdown notebook kept in a Condex, with a graph as its explorer. Notes are peers, titles are names, and links are ties.

| You write | You get |
| --- | --- |
| `[[Peers]]` | a tie in `>Links` |
| `[[>Inspires, Peers]]` | a tie in `>Inspires` |
| `[[>Inspires, >Cites, Peers]]` | a tie in each |
| `#Model` or `[[>Model]]` | this note, placed in `>Model` |

The graph opens on the notes that are in no context, and each context opens from its name above it. Plain links don't count as a context. **All** draws every note at once.

A context's schemites apply to these ties. A link that breaks a rule stays in the text, but makes no tie, and the note says why. Importing a folder or an Obsidian vault makes a Contained context, with its subfolders as peers.

The notebook and the terminal keep separate communities, each saved in your browser. Back up the notebook from its menu.

### List explorer (preview)

`/lii` opens the same notes through a List-Instance-Interface instead of the graph. The list shows the notes in the current path, and Related contexts shows the other contexts they are tied to. The path fills itself in as you type: `>Model, >Parts` is the notes in both, and `>Model, 'Peers'` is one note. Tabs each keep their own place and trail, and starred notes and contexts are kept under Checkpoints.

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
- `notes.html`, `notes.js`: the notebook's screen, and how notes and links become peers and ties
- `lii.html`: the notebook's list explorer
- `style.css`: the design, shared by every page. `condex.css`: what the pages add to it, such as the context colours
- `git.js`: reads Git repositories into Condex
- `index.html`: the screen and the live graph
- `server.js`: serves the page and fetches repositories
- `test.js`: run with `node test.js`, which also runs `notes-test.js`
- `install.sh`, `update.sh`: the server setup and its updates
