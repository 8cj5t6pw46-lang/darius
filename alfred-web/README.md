# Alfred web app (`alfred-web/`)

Darius' own Alfred as a website and iPhone home-screen app. It is **the same page** as the Alfred artifact in the Claude app
(`jarvis-desktop/index.html`): every feature, the Hub, the planner, the checklist, all tools. The difference is where its
abilities come from:

| Ability | In the Claude app | Here |
|---|---|---|
| Thinking (Claude) | Claude app | your own Claude API key, on your server |
| Database | Claude artifact database | Cloudflare D1 (your own) |
| Voice notes (mic) | only in the desktop app / Chrome | **Safari on the iPhone and Chrome**, real mic |
| Downloads | Claude app | the browser (iPhone: share sheet → Save to Files) |
| Voice (Alfred speaks) | Claude voice or device voice | device voice |
| Gmail, Calendar, Drive, Shopify, Higgsfield … | Claude connectors | not yet (Alfred hides those features) |

Every change to Alfred (`jarvis-desktop/index.html`) reaches both: the build copies the page and adds `public/shim.js`,
a small bridge that answers the page's `window.claude.use(...)` requests with this server.

Only Darius can use it: one password, then a signed, HttpOnly login cookie for 90 days. 8 wrong tries lock the
address for 15 minutes.

## Set it up (about 20 minutes, once)

### 1. Claude API key
1. Go to **console.anthropic.com**, sign in (separate from claude.ai), add a payment method.
2. **Settings → Limits**: set a monthly spend limit (for example 20 €). Alfred stops when it is reached; nothing else happens.
3. **API keys → Create key**, name it `alfred-web`. Copy it straight into step 4, nowhere else (never in a chat).

### 2. Cloudflare Pages project
1. **dash.cloudflare.com → Workers & Pages → Create → Pages → Connect to Git**, pick the repository `darius`.
2. Settings:
   - Production branch: `claude/festive-newton-6s6t2f` (or `main` once that branch is merged)
   - Framework preset: None
   - Build command: `node build.mjs`
   - Build output directory: `public`
   - **Root directory: `alfred-web`**
3. Save and deploy. The first deploy shows a setup message until steps 3 and 4 are done.

### 3. Database (D1)
1. **Workers & Pages → D1 → Create database**, name `alfred-web`.
2. Pages project → **Settings → Bindings → Add → D1 database**: variable name **`DB`**, database `alfred-web`.
   The tables are created by themselves on first use.

### 4. Secrets
Pages project → **Settings → Variables and Secrets** (Production), type **Secret**:
- `ANTHROPIC_API_KEY`: the key from step 1
- `ALFRED_PASSWORD`: a long password only you know (at least 12 characters)

Then **Deployments → … → Retry deployment** so the new settings apply.

### 5. On the iPhone
1. Open the `….pages.dev` address in **Safari**, sign in.
2. **Share → Add to Home Screen → Add.** Alfred now opens like an app, full screen, with his icon.
3. First voice note: Safari asks for the microphone, tap **Allow**. If it says the mic is blocked:
   Settings → Apps → Safari → Microphone → Allow, and Settings → General → Keyboard → Enable Dictation on.

### 6. Bring your data over (memory, reminders, money, customers …)
1. In the Claude app, open Alfred → ⚙ Settings → **Download backup** (Datensicherung herunterladen).
2. In the web app, ⚙ Settings → **Restore backup** → pick that file → OK.
   Items with the same id are replaced, nothing is deleted. Chats stay on each device.

The two Alfreds do not sync with each other afterwards: pick the web app as the main one.

## Costs
- Cloudflare Pages + D1: free at this size.
- Claude API: pay per use. Small talk runs on the cheap model, normal work on the middle one, "Deeper" on the
  strongest. Rough guess for daily use: 5–20 € a month, never more than the limit from step 1.

Models can be changed without code: variables `MODEL_QUICK`, `MODEL_DEFAULT`, `MODEL_COMPLEX`.

## For Claude Code (working on it)
- Alfred's features: edit `jarvis-desktop/index.html` as always; the web app picks it up on the next deploy.
- `public/shim.js`: database, Claude (tool loop in the browser, one `/api/claude` call per round), voice notes, downloads.
- `functions/`: `_middleware.js` (login check, same-origin check), `api/login|logout|me|db|claude`.
- Test: `npm install`, then `node test/run.mjs` (real Functions + local D1 via wrangler, fake Claude in `test/mock.mjs`,
  Chromium). Never uses a real key.
