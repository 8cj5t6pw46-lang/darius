# Alfred – public version (free + Pro)

This is the version of Alfred that other people can sign up for. It is separate from Darius' personal Alfred (the claude.ai artifact) and from `jarvis/`.

- **Free:** 20 messages a day, Claude Haiku 5.5, memory.
- **Pro (9,99 € / month):** 200 messages a day, Claude Sonnet 5.5, web search with sources, longer answers.
- Accounts with email and password, chats saved per user, "What Alfred remembers" (visible and editable), data export, account deletion, English and German, light and dark mode, works on phone and computer.
- Payments through Stripe Checkout, cancellation through the Stripe customer portal.
- Runs on Cloudflare Pages + Functions + D1 (database). No external fonts, no tracking, only one login cookie.

All numbers can be changed in Cloudflare without touching code (see "Settings" below).

## Set up (about 45 minutes, once)

You need three accounts: **Anthropic** (the AI), **Cloudflare** (hosting + database), **Stripe** (payments; can wait until you want Pro).

### 1. Anthropic API key
1. Sign up at **console.anthropic.com** (separate from claude.ai), add a payment method and buy some credit.
2. Set a **monthly spend limit** (Settings → Limits), e.g. 30 €.
3. **API Keys → Create Key**. Copy it. Never paste it into a chat, a file or GitHub.

### 2. Cloudflare Pages
1. **dash.cloudflare.com → Workers & Pages → Create → Pages → Connect to Git** → repository `darius`.
2. Settings:
   - Production branch: `main` (or `claude/festive-newton-6s6t2f` until the pull request is merged)
   - Framework preset: **None**
   - Build command: `npm install`
   - Build output directory: `public`
   - **Root directory: `alfred-app`**
3. **Save and Deploy.**
4. Project → **Settings → Runtime → Compatibility date**: `2026-12-01` or later.

### 3. Database (D1)
1. **Workers & Pages → D1 → Create database**, name `alfred`.
2. Pages project → **Settings → Bindings → Add → D1 database**: variable name **`DB`**, database `alfred`.
The tables are created automatically on the first visit.

### 4. Secrets
Pages project → **Settings → Variables and Secrets** (Production), type **Secret**:

| Name | Value |
|---|---|
| `ANTHROPIC_API_KEY` | your `sk-ant-…` key |
| `ADMIN_EMAILS` | your own email (several: comma-separated). Type **Text** is fine. |
| `ADMIN_CODE` | a long random phrase only you know (at least 12 characters) |

Then **Deployments → Retry deployment**. Open the site: you can sign up and chat on Free.
Check `https://<your-site>/api/status`: `"ai": true` means the key works.

**Your admin view:** sign up with the email from `ADMIN_EMAILS`. The admin view opens once that email is confirmed:
click the link in the confirmation email (step 5), or go to **Settings → Admin** and type your `ADMIN_CODE`.
Then an **Admin** button appears in the menu. Nobody else can use it, even if they know your email.

### 5. Email (password reset and confirmation)
Without this the app works, but people who forget their password need you: Admin → user → **Copy reset link**, and you send it to them.
1. Sign up at **resend.com** (free up to 3,000 emails a month).
2. **Domains → Add domain**: your own domain (e.g. `alfred-app.de`), add the DNS records it shows (in Cloudflare DNS), wait for "Verified".
3. **API Keys → Create** (permission "Sending access") → copy the key (`re_…`).
4. In Cloudflare add the secret `RESEND_API_KEY` and the variable `MAIL_FROM`, e.g. `Alfred <hallo@alfred-app.de>`. Retry the deployment.
5. Test: Log in → Forgot password? The email should arrive within a minute. `/api/status` shows `"mail": true`.

### 6. Payments (Stripe), when you are ready for Pro
Do everything in **test mode** first (toggle top right in Stripe), then repeat with live keys.
1. Sign up at **stripe.com**, finish the business details.
2. **Product catalogue → Add product** "Alfred Pro", recurring, monthly, 9,99 € → copy the **price ID** (`price_…`).
3. **Developers → API keys** → copy the **secret key** (`sk_test_…`, later `sk_live_…`).
4. **Developers → Webhooks → Add endpoint**: `https://<your-site>/api/billing/webhook`, events
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` → copy the **signing secret** (`whsec_…`).
5. **Settings → Billing → Customer portal**: turn it on (cancel subscription, update payment method, invoices).
6. In Cloudflare add the secrets `STRIPE_SECRET_KEY`, `STRIPE_PRICE_PRO`, `STRIPE_WEBHOOK_SECRET`, then retry the deployment.
7. Test: upgrade with the Stripe test card `4242 4242 4242 4242`, any future date, any CVC. The account should switch to Pro within a few seconds. Cancel in Settings → Manage subscription.

### 7. Before going public
- Fill in **Impressum, Datenschutz and AGB** (`public/impressum.html`, `datenschutz.html`, `agb.html`): every `[BRACKET]`, then have them checked (lawyer or a legal-text service). Remove the yellow "Entwurf" box.
- Ask your Steuerberater about subscription income (Kleinunternehmer limit, VAT on sales to other EU countries).
- Pick a **brand name** and check it at the DPMA/EUIPO. "Alfred" is a working title.
- Optional: connect your own domain in Cloudflare Pages → Custom domains.

## Settings (Cloudflare → Variables, all optional)

| Name | Default | What it does |
|---|---|---|
| `FREE_DAILY` / `PRO_DAILY` | 20 / 200 | messages per day |
| `FREE_MODEL` / `PRO_MODEL` | `claude-haiku-5-5` / `claude-sonnet-5-5` | model per plan |
| `FREE_EFFORT` / `PRO_EFFORT` | `low` / `medium` | how much the model thinks (`low` … `max`) |
| `FREE_MAX_TOKENS` / `PRO_MAX_TOKENS` | 2048 / 8192 | longest answer |
| `PRO_FALLBACKS` | on | set `off` to disable the automatic refusal fallback on Pro |
| `PRO_PRICE_LABEL` | `9,99 €` | price shown on the site (the real price is the Stripe price) |
| `SIGNUPS_PER_HOUR` | 5 | new accounts per network per hour |
| `APP_URL` | the site's own address | address used in email links, e.g. `https://alfred-app.de` |

## Cost per message (rough estimates)
- Free (Haiku 5.5): about 0.1 cent. A heavy free user: under 1 € a month.
- Pro (Sonnet 5.5): about 1–2 cents, less with prompt caching (on). Web searches cost extra.
- The admin view shows an estimate per day and per model (from list prices in `functions/_lib/prices.js`). The real bill is in the Anthropic Console (Usage).

## How it works
- `functions/api/chat.js` streams answers (server-sent events). Each chat keeps the model, tools and instructions it started with, and its history is only ever appended to, so prompt caching works and the API accepts the replayed history. A chat ends at 120 messages; Alfred's memory carries over to new chats.
- `functions/_lib/ai.js` runs one turn: streaming, the `remember` tool (with a filter for passwords, card and bank numbers), resuming paused web searches.
- Daily limits are counted in D1 per Berlin day; a failed answer does not count.
- Passwords: PBKDF2-SHA256 (100,000 rounds) with salt. Sessions: random token, only its hash is stored, HttpOnly cookie for 30 days. Login and sign-up are rate-limited. All changing requests must come from the site itself.
- Stripe webhooks are signature-checked and processed once.
- Reset and confirmation links: a random token in the part after `#` (never sent to servers or logs), only its hash stored, single use; reset links last 1 hour, confirmation links 7 days. A reset logs out every device. "Forgot password" answers the same whether an account exists or not, and sends at most 3 emails an hour per address.
- Admin (`functions/api/admin/`): numbers, user list and support actions (give or remove free Pro, block, reset link, confirm email, give back today's messages). Every action is logged. It never shows chats or memory. A paid Pro can't be switched off here: cancel it in Stripe.

## Not built yet
- Changing the email address of an account.
- Voice, file and photo upload, the planner and business tools from Darius' personal Alfred.

## Local testing (for development)
```
npm install
cp .dev.vars.example .dev.vars
npm run mock          # fake Claude + fake Stripe on port 8790
npm run dev           # the app on http://127.0.0.1:8788
npm run test:account  # 65 checks: confirmation, reset, password change, admin
npm run test:api      # 47 API checks
npm run test:ui       # browser checks on phone and desktop (needs Playwright)
node test/ui-account.mjs   # browser checks for reset and admin (after test:account)
```
