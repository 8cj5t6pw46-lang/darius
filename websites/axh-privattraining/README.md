# AxH Privattraining

Website mit echter Buchung: freie Termine, feste Zusage sofort, Verwaltung für Trainer, Zeiten und Preise.

| Datei | Zweck |
|---|---|
| `index.html` | Website |
| `profil.html` | Leitet `/profil` auf `/#profil` weiter. Das Profil ist Teil von `index.html`: Anmeldung mit Code per E-Mail, Termine, Woche, mehrere Spieler pro Konto |
| `verwaltung.html` | `/verwaltung`: Buchungen, Trainer, Angebote, Preise, Zeiten, Urlaub. Mit dem Trainer-Passwort nur zum Ansehen |
| `functions/api/` | Server (Cloudflare Pages Functions) |
| `lib/logik.js`, `lib/woche.js` | Regeln für freie Termine und Prüfungen, Eingabe des Wochenplans |
| `schema.sql` | Datenbank (Cloudflare D1) |
| `recht/` | Impressum, Datenschutz, AGB |
| `karte3d/` | 3D-Karte (three.js). Nach Änderungen: `cd karte3d && npm install && npm run build` |
| `build.py` | Baut `dist/` und `vorschau/` (braucht Python mit Pillow) |

Test: `node test/server.mjs`

## Livegang

1. `npx wrangler d1 create axh-buchungen --jurisdiction eu` und die Nummer als `database_id` in `wrangler.toml` eintragen. Die EU-Vorgabe geht nur beim Anlegen, die Datenschutzerklärung verspricht sie.
2. `npx wrangler d1 execute axh-buchungen --remote --file schema.sql`
3. Bei Resend die Absender-Domain bestätigen. Dann im Pages-Projekt als **Secret** eintragen (nie in Git):
   `ADMIN_PASSWORT` (zufällig, mindestens 16 Zeichen, sonst startet der Server nicht), `TRAINER_PASSWORT` (freiwillig, auch mindestens 16 Zeichen: Trainer sehen damit die Buchungen, ändern aber nichts), `RESEND_API_KEY`, `MAIL_VON` (z. B. `AxH Privattraining <buchung@…>`), `MAIL_AN` (bekommt neue Buchungen).
   Ohne diese E-Mail-Angaben zeigt die Website keine Termine.
4. In `index.html` die Zeile `noindex` entfernen, `python3 build.py`, `npx wrangler pages deploy`.
5. Unter `/verwaltung` Trainer, Angebote und Zeiten eintragen und einmal selbst zur Probe buchen.

Vereinssuche: `python3 vereine.py` vor `build.py` laufen lassen (Namen aus Wikidata, freie Wappen aus Wikimedia Commons). Weitere Wappen, die ein Verein erlaubt hat, als `quelle/eigene/<Vereinsname>.png` ablegen. fussball.de verbietet das Kopieren von Logos und Daten für geschäftliche Zwecke.

Vorher klären: Stornoregeln (die AGB sind für Camps geschrieben). Die Datenschutzerklärung ist freigegeben (2026-12-27); ändert sich, welche Daten gespeichert werden, muss sie wieder angepasst werden.
