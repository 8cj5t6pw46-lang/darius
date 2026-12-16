# ALFRED – Darius' persönlicher KI-Chef

> Früher hieß er Jarvis. Technische Namen bleiben gleich, damit nichts kaputtgeht: Ordner `jarvis/`, Secrets `JARVIS_PASSWORD` und `JARVIS_KV`, KV-Namespace `jarvis-memory`.

Eigene Web-App (Handy + PC), die du wie eine App installieren kannst.

**Was er kann (v1)**
- 📞 **Anruf-Modus**: du redest, er antwortet mit Stimme (Deutsch/Englisch). Auflegen mit „Tschüss“ oder dem roten Knopf. Orb antippen = ihn unterbrechen.
- 💬 **Chat** mit Diktier-Knopf.
- 🌍 **Internet-Recherche** (Claude Web Search): Leads, Konkurrenz, Preise, News.
- 🧠 **Gedächtnis**: „Alfred, merk dir: …“ – bleibt dauerhaft gespeichert (Cloudflare KV).
- 💶 **Exakte CCD-Preise** (Pakete, SUV/Van-Aufschlag, Add-ons).
- Kennt CCD, Website-Verkauf, Cédari, Kontor und deine Ziele; Money Missions, Briefings, Pitches.
- Optional: **Shopify** (Cédari-Bestellungen/Lager lesen) und **Smart Home** (Licht an/aus über Home Assistant).

Die Fakten stehen in `functions/_lib/brain.js` – dort änderst du Preise und Infos dauerhaft.

---

## Einrichten (einmalig, ca. 15 Minuten)

### 1. Claude-API-Schlüssel
1. Auf **console.anthropic.com** anmelden, Zahlungsmethode hinterlegen, etwas Guthaben aufladen.
2. **API Keys → Create Key** → Schlüssel kopieren (beginnt mit `sk-ant-…`). Niemandem zeigen, nie in GitHub speichern.
3. Kosten: du zahlst pro Nutzung. Setz in der Console ein **monatliches Limit**, z. B. 20 €.

### 2. Auf Cloudflare Pages veröffentlichen
1. **dash.cloudflare.com → Workers & Pages → Create → Pages → Connect to Git** → Repo `darius` wählen.
2. Einstellungen:
   - Production branch: `main` (oder `jarvis`, solange der Pull Request nicht gemergt ist)
   - Framework preset: **None**
   - Build command: leer lassen
   - Build output directory: `/`
   - **Root directory: `jarvis`**
3. **Save and Deploy**.

### 3. Geheimnisse & Gedächtnis eintragen
Im Pages-Projekt → **Settings → Variables and Secrets** (Production), jeweils als **Secret**:

| Name | Wert |
|---|---|
| `ANTHROPIC_API_KEY` | dein `sk-ant-…` Schlüssel |
| `JARVIS_PASSWORD` | ein langes Passwort nur für dich |
| `MODEL` (optional) | `claude-sonnet-5-5` (schnell, Standard) oder `claude-opus-5-5` (klüger, teurer) |

Gedächtnis: **Workers & Pages → KV → Create namespace** `jarvis-memory`. Dann im Pages-Projekt **Settings → Bindings → Add → KV namespace**: Variable name `JARVIS_KV`, Namespace `jarvis-memory`.

Danach **Deployments → Retry deployment**, damit alles greift.

### 4. Benutzen
- Link öffnen (z. B. `https://jarvis-xyz.pages.dev`), Passwort eingeben.
- **Handy:** Teilen → „Zum Home-Bildschirm“ – dann ist Alfred eine App.
- Grüner Telefon-Knopf = Anruf. Beim ersten Mal Mikrofon erlauben.
- Spracherkennung: Chrome (Android/PC/Mac) oder Safari (iPhone). Firefox kann es nicht.

---

## Optional: mehr Kräfte

**Shopify (Cédari)** – Shopify Admin → Settings → Apps → Develop apps → App erstellen → Admin-API-Rechte nur **lesen** (`read_orders`, `read_products`, `read_inventory`) → installieren → Token kopieren.
Secrets: `SHOPIFY_STORE` = `deinshop.myshopify.com`, `SHOPIFY_TOKEN` = `shpat_…`. Alfred kann nur lesen, nichts ändern.

**Licht & Smart Home** – braucht Home Assistant (z. B. auf einem Raspberry Pi) mit Zugang von außen (Nabu Casa o. ä.).
Secrets: `HA_URL` = `https://…ui.nabu.casa`, `HA_TOKEN` = Long-Lived Access Token. Dann: „Alfred, Licht im Zimmer aus.“

---

## Sicherheit
- Der API-Schlüssel bleibt auf Cloudflare, nie im Browser.
- Ohne Passwort antwortet Alfred niemandem.
- Alfred sendet keine E-Mails, postet nichts und gibt kein Geld aus – er entwirft, du entscheidest.
- Gedächtnis speichert keine Passwörter, IBANs oder Kartennummern.

## Nächste Ausbaustufen
- Tracker (Jarvis Tracker Sheet) direkt lesen/schreiben
- Gmail-Entwürfe, Kalender
- Wake-Word „Hey Alfred“ & natürlichere Stimme (z. B. ElevenLabs)
- Morgens selbst melden (Push)
