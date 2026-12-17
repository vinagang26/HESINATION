Read THEME.md before any UI work
mkdir -p ~/.codex
cat >> ~/.codex/AGENTS.md <<'EOF'

## Running my projects
- Whenever you create or work on a web project that needs a dev server, make sure there's an executable `play.command` in the project root that installs dependencies if missing, starts the dev server and opens it in my browser. Create it if it's missing.
- End your report with how to run it: "Double-click play.command".
EOF