CREATE TABLE IF NOT EXISTS einstellungen (id INTEGER PRIMARY KEY CHECK (id = 1), inhalt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS buchungen (
  id TEXT PRIMARY KEY, erstellt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'gebucht',
  trainer TEXT NOT NULL, tag TEXT NOT NULL, von INTEGER NOT NULL, minuten INTEGER NOT NULL, ort TEXT NOT NULL,
  angebot TEXT NOT NULL, preis INTEGER NOT NULL, schwerpunkt TEXT NOT NULL, zahlung TEXT NOT NULL,
  name TEXT NOT NULL, spieler_alter INTEGER NOT NULL, eltern TEXT NOT NULL, email TEXT NOT NULL, telefon TEXT NOT NULL, notiz TEXT NOT NULL,
  mail_kunde INTEGER NOT NULL DEFAULT 0, mail_team INTEGER NOT NULL DEFAULT 0, profil TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS buchungen_tag ON buchungen (tag);
-- Jede belegte Viertelstunde eines Trainers steht genau einmal hier: So kann kein Termin doppelt vergeben werden.
CREATE TABLE IF NOT EXISTS belegt (
  trainer TEXT NOT NULL, tag TEXT NOT NULL, viertel INTEGER NOT NULL, buchung TEXT NOT NULL,
  PRIMARY KEY (trainer, tag, viertel)
);
-- Spielerprofil mit Wochenplan. id ist nur der Prüfwert des privaten Links, der Link selbst steht nirgends.
CREATE TABLE IF NOT EXISTS profile (
  id TEXT PRIMARY KEY, genutzt TEXT NOT NULL, name TEXT NOT NULL, spieler_alter INTEGER NOT NULL, eltern TEXT NOT NULL, notiz TEXT NOT NULL, plan TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS versuche (schluessel TEXT PRIMARY KEY, bis INTEGER NOT NULL, anzahl INTEGER NOT NULL);
