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
  abstechen: 'Abstich: radial bis zur Drehmitte. Ab XR dreht die Spindel nur noch mit SR, damit das Teil am Ende nicht wegfliegt.',
  gerade: 'Fährt eine Gerade zwischen den Punkten X0/Z0 und X1/Z1. So programmierst du im Tutorial zum Beispiel eine Fase.',
  X0: 'Startdurchmesser (Ø). Beim Planen liegt hier auch die Fase an Ecke 3: dann genau den Außen-Ø des Teils eingeben.',
  Z0: 'Start in Z: dort, wo das Material beginnt.',
  X1: 'Fertigdurchmesser (Ø). Beim Plandrehen bis zur Mitte: −2 × rε, z. B. −1,6.',
  Z1: 'Ende in Z (absolut). Hier entsteht die Schulter bzw. die Planfläche.',
  infeed: 'Zustellung D je Schnitt als RADIUSMASS. Ø 25 → Ø 20 sind 2,5 mm Radius.',
  position: 'außen: Drehmeißel am Außen-Ø. innen: Bohrstange in einer vorgebohrten Bohrung, X0 ist dann die Bohrung.',
  UX: 'Schlichtaufmaß in X (Radiusmaß). Bleibt fürs Schlichten stehen.',
  UZ: 'Schlichtaufmaß in Z. Bleibt fürs Schlichten stehen.',
};

/** Abweichende Hilfetexte, wenn der Abspanzyklus innen arbeitet */
export const ABSPANEN_INNEN_HELP: Readonly<Record<string, string>> = {
  tool: 'Bohrstange (T). Sie passt erst in eine Bohrung ab ihrem Mindest-Ø und reicht so tief, wie sie ausgespannt ist.',
  position: 'außen: Drehmeißel am Außen-Ø. innen: Bohrstange in einer vorgebohrten Bohrung, X0 ist dann die Bohrung.',
  X0: 'Ø der vorhandenen Bohrung (z. B. vom Spiralbohrer). Hier beginnt der erste Schnitt. Ecke 3 liegt an X0/Z1.',
  X1: 'Fertiger Innen-Ø, größer als X0. Ecke 1 ist die Kante an der Öffnung (X1/Z0), Ecke 2 die Innenecke am Absatz.',
  Z1: 'Tiefe des Innenabsatzes (absolut). Bis hier wird auf X1 aufgedreht.',
  infeed: 'Zustellung D je Schnitt als Radiusmaß, innen nach außen. Bohrstangen vertragen weniger als Drehmeißel.',
  UX: 'Schlichtaufmaß in X (Radiusmaß): Innen bleibt die Bohrung um 2 × UX kleiner fürs Schlichten.',
  direction: 'längs: Schnitte in Z in die Bohrung hinein. plan: Schnitte von der Bohrung radial nach außen.',
};

export const BOHREN_HELP: Readonly<Record<string, string>> = {
  tool: 'Bohrwerkzeug (T): Anbohrer 90° zum Anbohren und für kleine Fasen, Spiralbohrer 118° für die Bohrung, Senker 90° zum Anfasen.',
  edge: 'Schneide (D). Bohrwerkzeuge haben nur die Schneide 1.',
  F: 'Vorschub in mm pro Umdrehung. HSS-Spiralbohrer etwa 0,01 × Ø bis 0,02 × Ø, also bei Ø 10 etwa 0,1 bis 0,2.',
  speedMode: 'V = Schnittgeschwindigkeit am Werkzeug-Ø (die Drehzahl bleibt fest), S = feste Drehzahl.',
  V: 'Schnittgeschwindigkeit vc am Außen-Ø des Bohrers. HSS in Stahl etwa 20 bis 40 m/min, Hartmetall deutlich mehr.',
  S: 'Feste Drehzahl in 1/min. n = vc · 1000 / (π · Ø).',
  Z0: 'Planfläche, an der die Bohrung beginnt. Erst plandrehen, dann bohren.',
  depthMode: 'Anbohrer und Senker: Gib den Fasen-Ø ein, die Steuerung rechnet die Tiefe. Ein Spiralbohrer braucht die Tiefe Z1.',
  depthRef: 'Spitze: Z1 ist die Bohrerspitze. Schaft: bis Z1 voller Ø, die Spitze fährt um die Kegelhöhe tiefer.',
  Z1: 'Endtiefe (absolut). Im Sackloch bleibt unten der Kegel der Bohrerspitze stehen.',
  diameter: 'Fasen-Ø an der Planfläche. Der 90°-Kegel fährt so tief, bis er diesen Ø erreicht.',
  infeed: 'Zustellung D je Schritt, 0 = in einem Zug. Ohne Innenkühlung kommen Späne nur bis etwa 3 × Ø von allein heraus.',
  peck: 'Entspänen: ganz heraus, die Späne fallen heraus. Spanbruch: 1 mm zurück, die Späne brechen, bleiben aber im Loch.',
};
