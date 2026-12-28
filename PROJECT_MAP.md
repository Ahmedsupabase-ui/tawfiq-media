# Tawfiq Media
- Vite entry: src/main.jsx. Public site: src/App.jsx, src/components and src/data. Editors: src/AdminPage.jsx and src/admin. Check src/styles.css and src/ui.css for mobile and RTL edits.
- Site worker: src/site-worker.js and wrangler.site.jsonc. API: api/worker.js, api/newsroom.js, api/alerts.js and wrangler.api.jsonc. Shared logic: shared. D1: migrations. Check role boundaries when changing editor actions.
- Node 22: npm install. Focus with node tests/quick-post.test.mjs or node tests/auth.test.mjs. Full CI checks both workers with node --check then npm test and npm run build. Also use npm run lint and npm run typecheck as applicable.
- Main pushes can republish Pages and trigger Cloudflare builds. Reuse matching results. Test posting with disposable data in a nonproduction environment.

## Small outputs
Use git diff --stat <base>...HEAD for committed scope plus git status --short for local changes. Inspect relevant hunks and new files. For large searches use git grep -l first.
For noninteractive checks, prefix the command with bash .github/brief.sh (Git Bash on Windows). It returns the command status and limits output. Set BRIEF_KEEP=1 to retain a private temporary log for diagnosis, then remove it. Avoid retaining secrets. Use normal output for interactive commands.

## Search
From root: `bash .github/find.sh article src/App.jsx`. Five matching lines per page, up to 135 characters each. Prefix with PAGE=2 for the next page. Literal case-insensitive search covers tracked source files by default. Pass explicit paths for config, docs or other files. Check untracked files separately. Exit 1 means no matches. For complete context use git grep -n -F or read the relevant range. Inspect all affected callers for cross-cutting changes.
