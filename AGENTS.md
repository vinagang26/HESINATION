## HESINATION workflow
- Follow the user's latest directions. Skip Spanner. Check GitMind hesination/workflow and the top of tasks (lock, active task, latest scope change). Use only the relevant handoff or linked note. Skip full project_context, roadmap and history unless needed. Reuse context already supplied.
- Discussion stays read-only. Challenge assumptions, agree on one feature, then put effort first and model second above one copyable prompt. Default Medium, new chat for a new feature, same chat for fixes. Recommend High only for coupled systems and Extra High for stubborn problems.
- Keep handoffs short. Include one goal, checkout, allowed and protected files, relevant note, 3–6 observable behaviors with values and config block, 3–5 acceptance checks, exceptions and the budget below. Omit unrelated history. Only the user approves scope.
- Implementation requires approval and exclusive ownership in GitMind tasks. Check branch, status and lock before editing. Claim and verify owner, scope, branch and worktree per workflow. Preserve others' edits. Never take over another owner.
- Aim for 40 tool calls per implementation, stop by 60 including cleanup. Batch related reads, keep outputs short, inspect named files and necessary dependencies only. No unrelated refactors. After two failed attempts at the same fix, reassess and report unresolved issues as “When I do X, I expect Y, I get Z.”
- Put gameplay tuning in named src/config.js blocks. Read THEME.md before UI changes. Preserve lasting design decisions there and update README.md for changed controls or setup.
- For code changes, test affected behavior while working, then run npm test and npm run build once at the end. Repeat only as needed after fixes. No sweeps, benchmarks, screenshots or new docs unless requested.
- On completion or stop, record one status line in tasks and release your own lock. Leave a short handoff only for unfinished work needing transfer. No commits until user playtest and approval. Never push unless asked.
- Implementation report ≤10 lines including changes, checks, skipped or simulated work, blockers and up to three tuning values (flag restart requirements).

## Running my projects
- Whenever you create or work on a web project that needs a dev server, make sure there's an executable `play.command` in the project root that installs dependencies if missing, starts the dev server and opens it in my browser. Create it if it's missing.
- End your report with how to run it: "Double-click play.command".
