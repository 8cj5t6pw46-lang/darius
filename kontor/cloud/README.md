# Velanto for customers

This folder turns the Velanto app (`../index.html`) into the version other businesses can sign up for and pay monthly.
It is the same app: every improvement to `../index.html` lands here with the next build.

| Part | What it does |
|---|---|
| `web/build.mjs` | Builds the website into `dist/` (fonts and libraries included, nothing loads from Google) |
| `web/runtime.js` | Login, sign-up, plans, sync, connection to the server |
| `web/verkauf/` | Sales page (preview, not part of the build yet). Before launch: set `APP` in `index.html` to the app address, replace `[Hinweis zur Umsatzsteuer]`, ship the fonts from our own server instead of Google, and check that prices and Kora limits match the `plans` table |
| `web/recht/` | Legal pages: imprint, privacy policy, privacy note for bookings, terms, data processing agreement. Complete, but **a lawyer still has to check them** |
| `supabase/migrations/` | Database with access rules: every customer sees only their own data |
| `supabase/functions/` | Kora, payment, Stripe events, account deletion, phone notifications |
| `test/` | Tests against a real Postgres in memory with a fake AI and fake Stripe |

## Test

```
npm install
npm test
```

No accounts, no keys, no costs. `node test/db.mjs` alone checks the access rules.

`test/real.mjs` runs the login against the real Supabase software (login server, data service, Postgres, real emails into a test mailbox). It needs those programs on the computer, see the top of the file. Not covered: Google/Apple login, Safari and Firefox – try both by hand before launch.

## On the phone

Customers open the link and install Velanto from there: own icon, full screen, starts without internet. The login screen and "Konto & Abo" show the steps for iPhone or Android.
On an iPhone the installed app has its own login, so people sign in once more there; the data comes from the cloud. PDFs open the share menu ("In Dateien sichern", print, mail, WhatsApp).
Icons: `web/icons/`. Try installing on a real iPhone and a real Android phone before launch.

## Set up

Do everything once with Stripe in test mode, then switch to live.

1. **Supabase** – new project, region **Frankfurt (EU)**. `supabase/setup.mjs` does the database, the login settings and step 4 except the secret keys: first run it without `--los` for a preview. What it sets:
   - Authentication → URL configuration: your app address as site URL and redirect URL.
   - Authentication → Email: "Confirm email" on, code length **6**, code valid for 600 seconds, minimum password length 10.
   - Own SMTP server (you enter it yourself). Required: on the free plan Supabase only allows our code email with your own SMTP; without it people get a link and only a few mails per hour go out. Enter it, then run the script again.
   - Before the first paying customer switch to a paid Supabase plan: free projects are paused when unused and have no backups.
   - Email templates: people sign in with a code, not a link. Put this into **both** "Confirm signup" and "Magic Link":
     - Subject: `Dein Velanto-Code: {{ .Token }}`
     - Text: `<p>Dein Code für Velanto:</p><h2>{{ .Token }}</h2><p>Er gilt 10 Minuten. Du hast keinen Code angefordert? Dann ignoriere diese E-Mail.</p>`
   - Optional: "Continue with Google" (free, needs a Google Cloud login client) or Apple (needs a paid Apple developer account). Switch the provider on under Authentication → Providers and list it in `config.json`: `"login": ["google"]`. Without it use `"login": []`, otherwise the button leads nowhere.
   - Apple in detail: Apple Developer Program (99 $ a year) → create an App ID, a Services ID with the callback address Supabase shows, and a key. Enter them in Supabase, then `"login": ["apple", "google"]`. Apple's secret expires after 6 months at the latest: set a reminder, or Apple login stops. Customers can hide their email; to reach them, register your sender address with Apple (Private Email Relay).
   - Sign the data processing agreement (DPA) in the Supabase settings.
2. **Stripe** – two products with a monthly price: Basis and Pro. Turn on the customer portal (cancel, change card, invoices).
3. **Anthropic** – API key with a monthly spending limit.
4. **Server**
   ```
   node supabase/setup.mjs --ref YOUR_REF --app https://app.your-domain.de          # preview, changes nothing
   node supabase/setup.mjs --ref YOUR_REF --app https://app.your-domain.de --los    # do it
   ```
   It needs a Supabase access token in `SUPABASE_ACCESS_TOKEN` and can run again any time.
   Enter `ANTHROPIC_API_KEY`, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` yourself in Supabase under Edge Functions → Secrets. Keys go only there, never into `config.json`, a chat or Git.
5. **Stripe webhook** – address `https://YOUR_REF.supabase.co/functions/v1/stripe-webhook`, events `customer.subscription.created`, `.updated`, `.deleted`. Its signing secret is `STRIPE_WEBHOOK_SECRET`.
6. **Connect the prices** – in the Supabase SQL editor:
   ```sql
   update plans set stripe_price='price_…' where id='basis';
   update plans set stripe_price='price_…' where id='pro';
   ```
7. **Website** – copy `config.example.json` to `config.json`, fill it in, then `node web/build.mjs --prod` and upload `dist/` (Netlify or Cloudflare Pages; both read `_headers`).
   `--prod` stops until everything the legal pages need is in `config.json`:
   - `firma`: name, owner, address, email, and `umsatzsteuer` (`true` = prices plus VAT, `false` = small business, § 19 UStG). With `true` the Stripe prices must be net and Stripe has to add the VAT.
   - `dienste`: company and country of the web host and the email service, for example `"Netlify, Inc., USA (Grundlage: …)"`.
   - `freigabe`: set each point to `true` only when it is really done, because the texts promise it: `rechtstexte` (checked by a lawyer), `vertraege` (data processing agreements signed), `sicherungen` (paid Supabase plan with daily backups), `zweiFaktor` (two-factor login on for Supabase, Stripe, Anthropic, host, email and GitHub).
   - `legalVersion`: raise it whenever a text changes. It is stored with every sign-up.

Not needed: `STRIPE_TAX=1` switches on Stripe Tax if you use it.

## The "new version" message

Every upload reaches customers the next time they open or reload the app. For news worth telling, edit `web/neuigkeit.json` before building:

- `nr`: raise by 1 and apps that are still open show the message (checked every 15 minutes and when the app comes back to the front). Leave it unchanged for small fixes, they arrive silently.
- `text`: one sentence in German, at most 140 characters.
- `pflichtAb`: set it to the same number as `nr` for urgent fixes. "Später" is then missing for everyone on an older number. Leave the value as it is afterwards.

The message waits while someone is typing, has a window open or talks to Kora.

## Prices and limits

They live in the table `plans`: price shown, Kora questions per month, and a hard cost cap per customer in US cents.
Changing `price_cents` changes only the text; the amount charged is the Stripe price.
A customer who reaches either limit can keep using the app, only Kora's bigger questions stop until next month.
The trial has one counter for all 14 days (stored under month 2000-01-01). It does not reset on the 1st, and a new subscriber starts with the plan's full quota.
Simple questions ("how much did I earn today") are answered on the device and cost nothing.

## Kora: model and costs

A question sends about 17,000–22,000 characters (rules plus the business's current data). Estimated cost per question, not measured with a real key:

| Model | `KORA_MODEL` | per question | 200 questions (Pro) |
|---|---|---|---|
| Opus 5.6 (preset) | `claude-opus-5-6` | 2–5 cents | 4–10 $ |
| Sonnet 5.6 | `claude-sonnet-5-6` | 1–2.5 cents | 2–5 $ |
| Haiku 5.5 | `claude-haiku-5-5` | about 0.1 cents | about 0.20 $ |

`KORA_MODEL_QUICK` sets a different model for short everyday requests. Businesses with a lot of data cost more, which is what the cost cap is for.
Opus 5.6 requires that Anthropic keeps requests for 30 days; the privacy policy has to say so.

## Is Kora worth it?

Run this in the Supabase SQL editor after a few weeks with test customers. It only counts questions that went to the AI; simple ones answered on the device are free and not counted.

```sql
select case when u.month='2000-01-01' then 'trial' else to_char(u.month,'YYYY-MM') end as month, a.plan, count(*) as customers_using_kora,
       (select count(*) from accounts x where x.plan=a.plan and x.access_until>now()) as active_customers_today,
       round(avg(u.calls),1) as questions_each, round(sum(u.cost_micros)/1000000.0,2) as cost_usd
from kora_usage u join accounts a using (user_id) where u.calls>0
group by 1,2 order by 1 desc,2;
```

## Once a month: delete expired accounts

The legal pages promise access for at least 90 days after the trial or plan ends, then deletion, announced by email. This lists the accounts that are due:
```sql
select a.user_id, u.email, a.plan, a.status, a.access_until from accounts a join auth.users u on u.id=a.user_id
where a.access_until < now() - interval '90 days' and a.status in ('trialing','canceled') order by a.access_until;
```
Write to them first, wait two weeks, then delete the files in `belege/<user_id>` under Storage and the user under Authentication → Users. Everything else goes with the user.

## What the legal pages also promise

- Changes to terms, prices: email 6 weeks ahead. New service providers: 30 days ahead.
- Data breach: tell affected customers without delay, if possible within 48 hours, and check the 72-hour report to the authority.
- Reports about illegal booking pages: confirm, check, answer with reasons.

## Before the first paying customer

- [ ] Legal texts checked by a lawyer. Points to look at: Data Act (switching, terms 11), price changes and changes to the terms (9, 15), liability (13), order button on the Stripe page, Supabase as contract partner in Singapore, role of Stripe
- [ ] Trademark check for the name "Velanto"
- [ ] Data processing agreements with Supabase, Anthropic, Stripe, hosting and mail provider
- [ ] Prices net or gross, and VAT on your own invoices (tax advisor)
- [ ] Restaurants and shops only without cash register use: that needs a certified TSE
- [ ] Database backups switched on in Supabase, and one restore tried out
- [ ] 3–5 test customers for a few weeks
