# Velanto als echte App (iPhone und Android)

Hülle mit Capacitor um dieselbe Oberfläche wie im Web. Alles, was in `kontor/index.html` geändert wird, kommt beim nächsten Bauen auch hier an.

- `nativ.js` verbindet die Oberfläche mit dem Handy: Mitteilungen, Face ID, Diktat, Vorlesen, Dateien, Zurück-Taste.
- `bauen.mjs` baut die Oberfläche nach `www/`, ohne Service Worker, Preise und Kauf.
- `ios/` und `android/` sind die beiden App-Projekte.
- Kennung der App: `de.velantoapp.mobil`. Nach dem ersten Hochladen in einen Store lässt sie sich nicht mehr ändern.

## Bauen

Node 24 oder neuer.

    npm ci                 # in mobil/, einmal (und einmal in cloud/)
    npm run sync           # nach jeder Änderung; braucht ../config.json
    npm run android        # Test-App: android/app/build/outputs/apk/debug/app-debug.apk
    npm run ios            # öffnet Xcode, nur auf einem Mac

Für den Store: `node bauen.mjs --prod && npx cap sync`, dann Versionsnummern in `android/app/build.gradle` und im Xcode-Projekt hochzählen.

## Mitteilungen

Das Handy bekommt den Plan für 14 Tage (höchstens 60 Mitteilungen, mehr als 64 merkt sich ein iPhone nicht) und meldet sich selbst, auch ohne Internet. Der Plan wird bei jeder Änderung in der geöffneten App erneuert.

Noch offen, weil es die Konten bei Apple und Google braucht:

- Neue Online-Anfragen sofort melden (kommen vom Server, brauchen den Apple-Schlüssel und Firebase).
- Änderungen von einem zweiten Gerät: Sie gelten für die Mitteilungen erst, wenn die App hier wieder geöffnet war.
- Android darf Mitteilungen im Stromsparmodus einige Minuten später zeigen.

## Verkauf

In der App gibt es keine Preise, keinen Kauf und keinen Hinweis darauf, wo man kauft. Vor dem Einreichen die aktuellen Regeln von Apple (3.1.3) und Google (Zahlungen) noch einmal prüfen.

## Test

`node test/nativ.mjs` in `cloud/`: echte Capacitor-Brücke mit einem nachgebauten Handy. Das ersetzt keinen Test auf einem echten Gerät.

## Stand der Prüfung

- Android: Test-App baut (`assembleDebug`) und lässt sich installieren. Im Emulator ohne Grafikkarte stürzt die WebView ab, auch mit Androids eigener Test-App und leerer Seite. Deshalb noch auf einem echten Gerät prüfen: Mitteilung, Fingerabdruck, Diktat, PDF teilen.
- Lädt Gradle zu schnell, antwortet Maven mit 429. Dann mit `--max-workers=1` bauen und später wiederholen; Geladenes bleibt erhalten.
- iPhone: Projekt vorbereitet, noch nicht auf einem Mac gebaut.
