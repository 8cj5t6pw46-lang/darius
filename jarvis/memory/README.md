# Jarvis memory

Private memory for J.A.R.V.I.S. in Claude Code: `profile.md`, `projects.md`, `finances.md`, `reminders.json`.

These files are git-ignored because the repository is public. They live only on the machine where they were created.
Do not move them into the repo history unless the repository is private.

`jarvis/functions/memory/[[path]].js` additionally blocks `/memory/*` on the Cloudflare Pages site, so these files are never served even if they get committed later.
