/* =====================================================================
   INHALTE DER WEBSITE
   Nur diese Datei bearbeiten. Alles andere passt sich automatisch an.
   ===================================================================== */

/* ---------- Öffnungszeiten ----------
   [] bedeutet Ruhetag. Zwei Zeiten am Tag gehen auch:
   Montag: ["11:30-14:00", "17:00-22:00"]                              */
const ZEITEN = {
  Montag:     [],
  Dienstag:   ["15:30-22:00"],
  Mittwoch:   ["15:30-22:00"],
  Donnerstag: ["15:30-22:00"],
  Freitag:    ["15:30-22:00"],
  Samstag:    ["15:30-22:00"],
  Sonntag:    ["12:00-22:00"],
};

/* ---------- Feiertage, Urlaub, Ausnahmen ----------
   Beispiel:
   { datum: "2026-12-24", zeiten: [], text: "Heiligabend" },
   { datum: "2026-12-31", zeiten: ["12:00-18:00"], text: "Silvester" }, */
const SONDERTAGE = [
];

/* ---------- Speisekarte ----------
   Solange die Liste leer ist, zeigt die Seite "Die Karte kommt bald".
   Pflicht sind nur name und preis. Alles andere kann weggelassen werden.
   Beispiel:
   {
     kategorie: "Pizza",
     gerichte: [
       { nr: 1, name: "Margherita", text: "Tomaten, Mozzarella, Basilikum",
         preis: 8.50, vegetarisch: true, vegan: false, scharf: false,
         allergene: "A, G", bild: "img/margherita.jpg" },
       { nr: 2, name: "Salami", preis: "klein 8,00 €\ngroß 10,00 €" },
     ],
   },                                                                   */
const SPEISEKARTE = [
];

/* ---------- Fotos ----------
   Der Bereich erscheint, sobald hier ein Bild steht.
   Beispiel: { bild: "img/eisbecher.jpg", text: "Eisbecher mit Erdbeeren" }, */
const FOTOS = [
];
