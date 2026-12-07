/**
 * Alles, was im Spiel eingebaut ist und was ein Anfänger verstehen muss. Ein Test prüft, dass jede
 * Mechanik in einer Lektion vorkommt. Wer etwas Neues einbaut, trägt es hier ein und erklärt es dort.
 * practice: true = man muss es im Tutorial selbst tun, false = es wird nur erklärt.
 */
const LIST = [
  // Werkstatt
  ['laufen', 'Laufen mit Tasten', true],
  ['hingehen', 'Mit der Maus hingehen', true],
  ['benutzen', 'Plätze mit E benutzen', true],
  ['uhr', 'Spieluhr und Arbeitstag', false],
  ['tempo', 'Zeit schneller stellen', true],
  ['pause', 'Zeit anhalten', true],
  ['feierabend', 'Feierabend und nächster Tag', true],
  ['geld', 'Kontostand', false],
  ['marktstellung', 'Marktstellung der Werkstatt', false],
  ['signalleuchte', 'Signalleuchte der Maschine', false],
  ['lager', 'Materiallager', true],
  ['saegen', 'Material sägen', true],
  ['dickes-material', 'Dickes Material: absägen und kurz spannen', true],
  ['werkzeugwagen', 'Werkzeugbestand', true],
  ['quests', 'Auftragskarten am Rand', false],
  ['radio', 'Radio und Lautstärke', true],
  ['speichern', 'Speichern und Pausenmenü', true],
  ['weggehen', 'Von der Maschine weggehen', true],
  // Büro
  ['post', 'Posteingang', true],
  ['anfrage', 'Anfrage prüfen: Zeichnung, Menge, Termin, Preis', true],
  ['annehmen', 'Anfrage annehmen oder absagen', true],
  ['machbarkeit', 'Machbarkeit prüfen', false],
  ['erp', 'Fertigungsauftrag im ERP', true],
  ['reservieren', 'Material an die Maschine buchen', true],
  ['material-kaufen', 'Material bestellen', false],
  ['freigeben', 'Auftrag auf die Maschine buchen', true],
  ['wiederholteil', 'Wiederholteil: vorhandenes Programm dem neuen Auftrag zuordnen', false],
  ['werkzeughaendler', 'Werkzeuge und Platten kaufen', true],
  // Steuerung: Bedienung
  ['bildschirm', 'Bildschirm, Statuszeile und Softkeys', false],
  ['bedientasten', 'Tasten JOG, AUTO, 1S, PM, PRG, OFS', true],
  ['programm-manager', 'Programm-Manager', true],
  ['neues-programm', 'Neues Programm anlegen', true],
  ['ordner', 'Ordner für Programme', false],
  ['zeichnungsverzeichnis', 'Zeichnungsverzeichnis', true],
  ['zeichnungsgenerator', 'Übungszeichnungen erzeugen', true],
  ['zeichnung', 'Zeichnung lesen, Klemmbrett', true],
  ['kopieren', 'Schritte markieren, kopieren, einfügen', true],
  // Steuerung: Programmieren
  ['koordinaten', 'Koordinaten X und Z', false],
  ['durchmesser', 'X ist immer ein Durchmesser', true],
  ['programmkopf', 'Programmkopf mit Rohteil und Bearbeitungsmaß', true],
  ['planen', 'Planen', true],
  ['laengsdrehen', 'Längsdrehen', true],
  ['schruppen-schlichten', 'Schruppen und Schlichten', true],
  ['aufmass', 'Aufmaß UX und UZ, Zustellung D', true],
  ['technologie', 'Vorschub und Schnittgeschwindigkeit', true],
  ['fase', 'Fasen und Radien', true],
  ['abstechen', 'Abstechen', true],
  ['einstechen', 'Einstechen', true],
  ['bohren', 'Bohren mittig', true],
  ['innendrehen', 'Innendrehen mit der Bohrstange', true],
  ['kontur', 'Konturdrehen', true],
  ['konturstechen', 'Stechen an der Kontur', true],
  ['konturrechner', 'Konturrechner', false],
  ['freiwinkel', 'Freiwinkel der Platte', false],
  ['gewinde', 'Gewinde drehen und mit der Lehre prüfen', false],
  ['freistich', 'Freistich', false],
  ['gewindebohren', 'Gewindebohren: Gewinde mittig mit Kernloch', false],
  ['innenkontur', 'Konturdrehen innen', false],
  ['pruefung', 'Meldungen der Programmprüfung', false],
  ['simulation', 'Simulation', true],
  // Steuerung: Parameter
  ['ofs', 'Werkzeugliste, Verschleiß und Nullpunkte (OFS)', true],
  ['ausspannung', 'Ausspannung der Werkzeuge', false],
  ['verschleisskorrektur', 'Verschleißkorrektur', true],
  ['platte-wechseln', 'Neue Platte einsetzen', true],
  ['ecke-drehen', 'Ecke drehen statt neuer Platte', false],
  // Maschine
  ['tuer', 'Tür', true],
  ['spannen', 'Rohteil spannen, Ausspannlänge', true],
  ['tsm', 'T, S, M: Werkzeug, Drehzahl, Drehrichtung', true],
  ['achsen', 'Achstasten und Eilgang', true],
  ['handrad', 'Handrad und Schrittweite', true],
  ['revolver', 'Revolver schwenken', true],
  ['ankratzen', 'Ankratzen', true],
  ['vorschubregler', 'Vorschubregler', true],
  ['not-aus', 'Not-Aus und Reset', true],
  ['werkzeug-vermessen', 'Werkzeug mit dem Messtaster vermessen', true],
  ['nullpunkt-auto', 'Nullpunkt automatisch', true],
  ['nullpunkt-manuell', 'Nullpunkt durch Ankratzen', true],
  ['einzelsatz', 'Einzelsatz: Halt 1 und Halt 2', true],
  ['nc-start', 'NC-Start', true],
  ['nc-stopp', 'NC-Stopp', true],
  ['pruefpunkt', 'Prüfpunkt beim Einfahren', true],
  ['lineal', 'Abstand mit dem Lineal prüfen', true],
  ['maschinengeraeusche', 'Geräusche der Maschine deuten', false],
  ['zeitraffer', 'Zeitraffer', false],
  ['ueberlast', 'Funken und Überlast', false],
  ['entnehmen', 'Teil entnehmen', true],
  ['absaegen', 'Teil von der Stange sägen', false],
  ['ruestprotokoll', 'Rüstprotokoll', false],
  ['messplatz', 'Messplatz und Prüfprotokoll', true],
  ['oberflaeche', 'Oberflächen Ra', false],
  ['entscheiden', 'Teil verwenden oder Ausschuss', true],
  ['freigabe', 'Programm freigeben, Serie', true],
  ['butzen', 'Butzen nach dem Abstechen', false],
  ['zwei-spannungen', 'Zwei Spannungen mit Halbteil', true],
  ['crash', 'Crash, Reparatur und Zeitreise', false],
  // Auftrag
  ['fortschritt', 'Auftragsfortschritt an der Maschine', false],
  ['fortsetzen', 'Auftrag fortsetzen oder abbrechen', false],
  ['termin', 'Liefertermin, Eilzuschlag, Vertragsstrafe', false],
  ['versand', 'Versand', true],
  ['abnahme', 'Abnahme und Abrechnung', true],
  ['reklamation', 'Reklamation und Nachlieferung', false],
  // Pflege
  ['kss', 'Kühlschmierstoff', true],
  ['wartung', 'Wartung', false],
  ['stoerung', 'Störung', false],
] as const;

export type MechanicId = (typeof LIST)[number][0];

export interface Mechanic {
  id: MechanicId;
  label: string;
  practice: boolean;
}

export const MECHANICS: readonly Mechanic[] = LIST.map(([id, label, practice]) => ({ id, label, practice }));
