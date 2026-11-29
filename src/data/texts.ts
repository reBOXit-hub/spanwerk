/**
 * Hilfetexte zu den Parametern der Eingabemasken (Testbank M2).
 * Kurz halten: Sie stehen unter der Maske in einer Zeile von etwa zwei Sätzen.
 */
export const HEADER_HELP: Readonly<Record<string, string>> = {
  name: 'Programmname. Üblich: Zeichnungsnummer plus Seite, z. B. HB0042_S1.',
  workOffset: 'Nullpunktverschiebung. Dort liegt Z0, meist an der fertigen Planfläche.',
  blank: 'Zylinder oder Rohr. Auch für die 2. Spannung: Die Steuerung kennt die fertige Seite nicht, gespannt wird das Halbteil erst an der Maschine.',
  XA: 'Außendurchmesser des Rohteils. X-Werte sind immer Durchmesser!',
  XI: 'Innendurchmesser des Rohrs (nur bei Rohr).',
  ZA: 'Rohteilbeginn: So weit steht das Rohteil über Z0 hinaus, z. B. 1 mm Planaufmaß.',
  ZI: 'Rohteilende (absolut, negativ). Rohteillänge = ZA − ZI.',
  ZB: 'Bearbeitungsmaß: Hier beginnen die Spannbacken, weiter nach links darf kein Werkzeug. Ausspannlänge = Bearbeitungsmaß + ZA; „Nullpunkt Auto“ rechnet damit.',
  retract: 'Rückzug „einfach“: Nach jedem Schritt fährt das Werkzeug auf XRA und ZRA.',
  XRA: 'Rückzugsebene X (Ø). Muss größer als das Rohteil sein.',
  ZRA: 'Rückzugsebene Z. Muss vor dem Rohteil liegen.',
  XT: 'Werkzeugwechselpunkt X (Ø). Dort dreht der Revolver – weit weg vom Teil!',
  ZT: 'Werkzeugwechselpunkt Z.',
  SC: 'Sicherheitsabstand: So weit vor dem Material wechselt der Eilgang in den Vorschub.',
  S1: 'Drehzahlgrenze. Bei konstanter vc steigt n zur Mitte hin immer weiter – S1 bremst.',
};

export const ABSPANEN_HELP: Readonly<Record<string, string>> = {
  tool: 'Werkzeug (T). Klick oder Softkey „Werkzeug wählen“ öffnet die Liste. Schruppen mit dem 80°-Schrupper, Schlichten mit dem 35°-Schlichter.',
  edge: 'Schneide (D). Unsere Werkzeuge haben nur die Schneide 1.',
  F: 'Vorschub in mm pro Umdrehung. Größer = schneller, aber rauere Oberfläche.',
  speedMode: 'V = konstante Schnittgeschwindigkeit (G96), S = feste Drehzahl (G97).',
  V: 'Schnittgeschwindigkeit vc in m/min. Richtwert hängt von Werkstoff und Schneidstoff ab.',
  S: 'Feste Drehzahl in 1/min.',
  machining: '▽ Schruppen: viele Schnitte bis aufs Aufmaß. ▽▽▽ Schlichten: ein Schnitt auf Fertigmaß.',
  direction: 'Längs und Plan bearbeiten Flächen. Gerade fährt eine Fase; Abstechen trennt das Teil mit dem 3-mm-Werkzeug.',
  abstechen: 'Einfacher Abstich: radial bis zur Drehmitte. X0 ist der Außendurchmesser, Z0 die gewünschte Trennfläche.',
  gerade: 'Fährt eine Gerade zwischen den Punkten X0/Z0 und X1/Z1. So programmierst du im Tutorial zum Beispiel eine Fase.',
  X0: 'Startdurchmesser (Ø). Beim Planen liegt hier auch die Fase an Ecke 3: dann genau den Außen-Ø des Teils eingeben.',
  Z0: 'Start in Z: dort, wo das Material beginnt.',
  X1: 'Fertigdurchmesser (Ø). Beim Plandrehen bis zur Mitte: −2 × rε, z. B. −1,6.',
  Z1: 'Ende in Z (absolut). Hier entsteht die Schulter bzw. die Planfläche.',
  infeed: 'Zustellung D je Schnitt als RADIUSMASS. Ø 25 → Ø 20 sind 2,5 mm Radius.',
  UX: 'Schlichtaufmaß in X (Radiusmaß). Bleibt fürs Schlichten stehen.',
  UZ: 'Schlichtaufmaß in Z. Bleibt fürs Schlichten stehen.',
};
