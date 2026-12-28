# Tawfiq Media
GitHub reads: use inclusive lines at one commit. Check blob prefix and symbol. If stale, find by name. Expand for dependencies. Never overwrite a file with a slice.
- src/App.jsx @d5512eefde: AdSlot 196-224, useArticles 70-108, HomePage 533-764, ArticlePage 980-1355
- src/AdminPage.jsx @6a6f063701: handleLogin 112-121, handlePasswordChange 144-157

## Navigation and checks
- Vite entry: src/main.jsx. Public site: src/App.jsx, src/components and src/data. Editors: src/AdminPage.jsx and src/admin. Check src/styles.css and src/ui.css for mobile and RTL edits.
- Site worker: src/site-worker.js and wrangler.site.jsonc. API: api/worker.js, api/newsroom.js, api/alerts.js and wrangler.api.jsonc. Shared logic: shared. D1: migrations. Check role boundaries when changing editor actions.
- Node 22: npm install. Focus with node tests/quick-post.test.mjs or node tests/auth.test.mjs. Full CI checks both workers with node --check then npm test and npm run build. Also use npm run lint and npm run typecheck as applicable.
- Main pushes can republish Pages and trigger Cloudflare builds. Reuse matching results. Test posting with disposable data in a nonproduction environment.

## Focused reads
- Use individual ranges for discovery only. For edits use current full source or a context-checked patch. Preserve unrelated changes and check the resulting diff. Refresh stale entries when practical.
- From root: `bash .github/find.sh AdSlot src/App.jsx`. Literal tracked-source search, five clipped hits per page. Prefix PAGE=2 for more. Pass paths for docs/config and inspect untracked files separately. Exit 1 means no matches.
- For noninteractive checks, bash .github/brief.sh preserves exit status. BRIEF_KEEP=1 keeps a temporary log for follow-up. Avoid secrets, delete after use. Use Git Bash on Windows.
