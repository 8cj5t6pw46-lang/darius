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
   Das erste Bild wird groß gezeigt. Ohne Bilder verschwindet der Bereich.
   text ist auf der Seite nicht sichtbar, nur Vorleseprogramme nutzen ihn.
   Beispiel: { bild: "img/eisbecher.jpg", text: "Eisbecher mit Erdbeeren" }, */
const FOTOS = [
  { bild: "img/pizza.jpg", text: "Pizza mit Salami, Pilzen und Peperoni" },
  { bild: "img/pasta.jpg", text: "Bandnudeln mit Kirschtomaten und Basilikum" },
  { bild: "img/thunfisch.jpg", text: "Thunfischsteak mit Garnelen" },
  { bild: "img/bruschetta.jpg", text: "Bruschetta mit Tomaten und Rucola" },
  { bild: "img/meeresfruechte.jpg", text: "Oktopus, Garnelen und Fisch mit Gemüse" },
  { bild: "img/bananasplit.jpg", text: "Bananensplit mit Sahne" },
  { bild: "img/fischfilet.jpg", text: "Fischfilet mit Zucchini" },
  { bild: "img/braten.jpg", text: "Gefüllter Braten mit Pasta" },
  { bild: "img/dessert.jpg", text: "Dessert mit Kakao und Sahne" },
];

/* ---------- Google-Bewertungen ----------
   Note und Anzahl ab und zu mit Google abgleichen und "stand" anpassen.
   Zitate nur wörtlich und mit Erlaubnis des Gastes eintragen:
   { name: "Vorname N.", sterne: 5, text: "Originaltext der Bewertung" }, */
const BEWERTUNG = {
  note: 4.1,
  anzahl: 408,
  stand: "Dezember 2026",
  zitate: [
  ],
};
