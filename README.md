# darius

## Velanto – dein Betrieb in einer App

`kontor/index.html` ist die komplette App (eine einzige HTML-Datei) für kleine Betriebe:
Termine, Aufträge, Bestellungen und Tische, Angebote und Rechnungen (inkl. XRechnung/ZUGFeRD),
E-Rechnungs-Import, Ausgaben mit Belegfotos und Vorsteuer, Umsatzsteuer-Übersicht,
Online-Buchung, Cloud-Sync und den Sprachassistenten „Kora“.

Die App läuft als Claude-Artefakt. KI, Sprache, Vorlesen, Cloud-Sync, Online-Buchung und
Belegspeicher brauchen die Claude-App; außerhalb davon arbeitet sie nur lokal im Browser.
Geschäftsdaten liegen nicht in diesem Repository.

## Jarvis – persönlicher KI-Chef

`jarvis/` ist Darius' eigener Assistent: Web-App mit Anruf-Modus (Sprache rein, Stimme raus), Chat, Internet-Recherche, Gedächtnis, exakten CCD-Preisen und optional Shopify/Smart Home. Läuft auf Cloudflare Pages mit dem Claude-API. Einrichtung: siehe `jarvis/README.md`.
