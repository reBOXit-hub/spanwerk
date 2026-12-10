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

/** Hilfe in der Maske „Gewinde“ */
export const GEWINDE_HELP: Readonly<Record<string, string>> = {
  tool: 'Gewindedrehmeißel (T) mit 60°-Vollprofilplatte: außen für Bolzen, innen für Muttergewinde ab Bohrung Ø 12.',
  edge: 'Schneide (D). Die Gewindeplatte hat nur die Schneide 1.',
  position: 'außen: Gewinde am Bolzen. innen: Gewinde in einer Bohrung; die Bohrung muss vorher auf den Kern-Ø gedreht sein.',
  speed: 'Feste Drehzahl S in 1/min. Beim Gewinde nie konstante vc: Der Vorschub ist die Steigung, die Drehzahl muss fest bleiben. Etwa 70 % der Drehwerte.',
  P: 'Steigung P in mm: so weit wandert das Werkzeug je Umdrehung. Regelgewinde: M8 1,25, M10 1,5, M12 1,75. Ändern setzt H1 auf den Normwert.',
  X0: 'Nenn-Ø: außen der Außen-Ø des Bolzens (M10 → 10), innen der Nenn-Ø der Mutter. Gedreht wird der Bolzen etwas kleiner, etwa 0,1 × P.',
  Z0: 'Anfang des Gewindes, meist an der Planfläche. Der Zyklus läuft 2 × P davor an, damit der Vorschub steht.',
  Z1: 'Ende des Gewindes. Endet es an einer Schulter, braucht es dort einen Freistich (DIN 76), sonst fährt die Spitze in die Schulter.',
  H1: 'Gewindetiefe als Radiusmaß. Norm: außen 0,613 × P, innen 0,541 × P. Mit der Vollprofilplatte passt dann die Lehre.',
  cuts: 'Zahl der Schnitte bis zur vollen Tiefe. Der erste Schnitt darf die Platte nicht überlasten (etwa 0,35 mm).',
  infeedMode: 'degressiv: jeder Schnitt nimmt etwa gleich viel Span, die Zustellung wird kleiner. linear: gleiche Zustellung, der letzte Schnitt ist der schwerste.',
  idle: 'Leerschnitte auf voller Tiefe: glätten die Flanken, weil das Werkzeug unter Last etwas zurückfedert.',
};

/** Hilfe in der Maske „Freistich“ */
export const FREISTICH_HELP: Readonly<Record<string, string>> = {
  tool: 'Drehmeißel außen (T), am besten 35° oder 55°: Die spitze Platte kommt in den Auslauf. Der Schneidenradius darf nicht größer sein als der Radius im Freistich.',
  form: 'DIN 509 Form E: Freistich für einen Absatz, der geschliffen oder gepasst wird; Form F zusätzlich ein Stück in die Planschulter. DIN 76: Gewindefreistich, dort läuft der Gewindedrehmeißel aus.',
  X0: 'Ø, auf dem der Freistich sitzt; bei DIN 76 der Nenn-Ø des Gewindes. Die Maße (Tiefe, Breite, Radius) kommen aus der Norm.',
  Z0: 'Lage der Planschulter, an der der Freistich liegt.',
  P: 'Nur DIN 76: Steigung des Gewindes. Daraus folgen Breite, Radius und Grund-Ø dg = d − Δ (P 1,5: Δ 2,3).',
  F: 'Vorschub in mm/U. Der Freistich wird in einem Schnitt gedreht, also eher fein, etwa 0,05 bis 0,1.',
};

/** Hilfe in der Maske „Kontur“ (nur die Geometrie, ohne Werkzeug) */
export const KONTUR_HELP: Readonly<Record<string, string>> = {
  name: 'Name der Kontur, im Programm einmalig, etwa KEGEL oder KONTUR_1. Die Zyklen darunter beziehen sich auf sie.',
  position: 'Außen am Werkstück oder innen in der Bohrung. Danach richtet sich, welches Werkzeug die Zyklen darunter brauchen.',
  X0: 'Startpunkt der Kontur (Ø), meist an der Planfläche. Von hier fahren die Elemente Richtung Futter.',
  Z0: 'Startpunkt der Kontur in Z, meist 0 an der Planfläche.',
  elementKind: 'Gerade oder Kreisbogen. Konvex: nach außen gewölbt (Kuppe). Konkav: Hohlkehle.',
  elementX: 'Endpunkt des Elements als Ø. Leer lassen, wenn der Konturrechner ihn aus Z und dem Winkel A ausrechnen soll. Was er ausgerechnet hat, steht dann grau im Feld.',
  elementZ: 'Endpunkt in Z. Leer lassen, wenn er aus X und dem Winkel A folgt (z. B. Fase 45°: X eingeben, Z leer, A 45). Das Ergebnis steht grau im Feld.',
  elementA: 'Gerade: Winkel zur Z-Achse in Grad. Mit X zählt nur, wie steil es ist (45, −45 und 135 sind gleich). Nur mit Z: positiv wird der Ø größer, negativ kleiner. Kegel 1:10 sind 2,86°.',
  elementR: 'Kreisbogen: Radius in mm.',
  elementTransition: 'Übergang zum nächsten Element: Fase oder Radius an der Ecke (nur zwischen zwei Geraden), 0 = scharfe Ecke.',
};

/** Hilfe in der Maske „Abspanen Kontur“ */
export const KONTUR_ABSPANEN_HELP: Readonly<Record<string, string>> = {
  tool: 'Drehmeißel außen (T). Fällt die Kontur Richtung Futter ab, braucht es eine spitze Platte (35°, 55°) oder die Rundplatte, sonst schneidet die Nebenschneide hinein.',
  machining: '▽ Schruppen: Schnitte parallel zur Achse mit Zustellung D, Aufmaß UX/UZ bleibt stehen, zuletzt ein Schnitt entlang der Kontur. ▽▽▽ Schlichten: ein Schnitt entlang der Kontur.',
  XA: 'Rohteil-Ø an dieser Stelle: Von hier aus wird geschruppt.',
  infeed: 'Zustellung D je Schruppschnitt als Radiusmaß.',
  UX: 'Schlichtaufmaß in X (Radiusmaß), bleibt fürs Schlichten stehen.',
  UZ: 'Schlichtaufmaß in Z.',
};

/** Hilfe in der Maske „Gewinde mittig“ */
export const GEWINDEBOHREN_HELP: Readonly<Record<string, string>> = {
  tool: 'Gewindebohrer (T), Maschinengewindebohrer HSS-E für Sacklöcher: Die ersten 2,5 Gänge sind angeschrägt (Anschnitt).',
  edge: 'Schneide (D). Der Gewindebohrer hat nur die Schneide 1.',
  speed: 'Feste Drehzahl S in 1/min. HSS-E verträgt in Stahl nur etwa 5 bis 15 m/min: M8 etwa 400 1/min.',
  P: 'Steigung: Sie kommt vom Gewindebohrer (M8 1,25, M10 1,5). Der Vorschub je Umdrehung ist genau die Steigung.',
  Z0: 'Planfläche, an der das Gewinde beginnt.',
  Z1: 'Ende des vollen Gewindes. Die Spitze fährt mit dem Anschnitt 2,5 Gänge tiefer: Das Kernloch (Ø ≈ Nenn-Ø − P) muss mindestens so tief sein, besser noch einen halben Gang mehr.',
};

/** Hilfe in der Maske „Stechen Kontur“ */
export const KONTUR_STECHEN_HELP: Readonly<Record<string, string>> = {
  tool: 'Stechmeißel (T). Er darf nicht breiter sein als die Nut an ihrem Grund. Schräge Flanken und Radien fährt er beim Schlichten mit den Ecken nach.',
  machining: '▽ Schruppen: Einstiche nebeneinander bis zur Kontur, Aufmaß UX/UZ bleibt stehen, zuletzt die Flanken mit Aufmaß. ▽▽▽ Schlichten: die Kontur von beiden Seiten zum Grund hin.',
  XA: 'Rohteil-Ø an der Nut: Von hier aus wird eingestochen.',
  infeed: 'Größte Tiefe je Stich (Radiusmaß). Dazwischen zieht der Meißel kurz zurück, dann brechen die Späne. 0 = in einem Zug bis zum Grund.',
  UX: 'Schlichtaufmaß in X (Radiusmaß), bleibt fürs Schlichten stehen.',
  UZ: 'Schlichtaufmaß in Z an den Flanken.',
  F: 'Vorschub in mm/U. Beim Stechen ist die ganze Schneide im Eingriff, darum wenig: etwa 0,05 bis 0,12.',
};

/** Hilfe in der Maske „Kontur“, wenn sie innen liegt */
export const KONTUR_INNEN_HELP: Readonly<Record<string, string>> = {
  X0: 'Startpunkt der Kontur an der Öffnung (Ø), meist der größte Ø innen.',
};

/** Hilfe in der Maske „Abspanen Kontur“ an einer Innenkontur */
export const KONTUR_ABSPANEN_INNEN_HELP: Readonly<Record<string, string>> = {
  tool: 'Bohrstange (T). Sie passt erst ab ihrer Mindestbohrung, und fällt die Kontur zum Grund hin nach außen ab, braucht es Freiwinkel wie außen.',
  XA: 'Ø der vorhandenen Bohrung: Von hier aus wird nach außen geschruppt.',
};
