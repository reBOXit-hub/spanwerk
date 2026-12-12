# Spielkonzept SPANWERK – CNC-Werkstatt-Spiel

Nov 27, 2026 · @Aaron

## 1. Überblick

SPANWERK (Arbeitstitel) ist eine gemütliche 2D-Aufbausimulation: Du lernst dialoggeführtes CNC-Programmieren und machst aus einer Garage mit einer alten Drehmaschine eine automatisierte Lohnfertigung.

| Punkt | Festlegung |
| --- | --- |
| Arbeitstitel | SPANWERK (Alternativen: „Nullpunkt“, „Span & Spindel“) |
| Genre | Aufbau- und Wirtschaftssimulation mit Programmier-Puzzle und Lernspiel |
| Plattform | Browser-Spiel: lokal auf dem PC und online über GitHub Pages, später optional als Desktop-App |
| Grafik | 2D-Pixel-Art im Stil von Stardew Valley und RollerCoaster Tycoon, komplett im Code erzeugt |
| Zielgruppe | Azubis in der Zerspanung, Techniker- und Meisterschüler, Hobby-Zerspaner, Tycoon-Fans |
| Sprache | Deutsch, Englisch optional später |
| Spieldauer (Ziel) | Tutorial ca. 1 Stunde, Kampagne 20–40 Stunden, danach freies Spiel |

**Pitch:** Du übernimmst die Garagenwerkstatt deines Großonkels samt alter CNC-Drehmaschine. Meister Heinz aus der Nachbarschaft bringt dir die Steuerung bei. Du programmierst jedes Teil selbst, entscheidest, welche Aufträge du annimmst, und investierst das Geld in Werkzeuge, Maschinen, Automation und Personal.

**So nutzt du dieses Dokument:** Dieser Tab ist die Vorlage für Claude Code. Exportiere ihn als Markdown (Klick auf den Dokumentnamen → Export; exportiert wird nur der geöffnete Tab) und lege ihn im Projekt als `docs/GAME_DESIGN.md` ab. Alle Zahlen (Preise, Zeiten, Schnittwerte) sind Startwerte fürs Balancing. Wie du Claude Code installierst und damit arbeitest, steht im Tab Claude Code – Anleitung.

## 2. Design-Säulen

Fünf Regeln entscheiden bei jedem Feature, ob es ins Spiel passt.

1. **Echtes Können lernen.** Programmierung und Bedienung folgen der Logik echter dialoggeführter Drehsteuerungen, angelehnt an Siemens ShopTurn. Wer das Spiel beherrscht, findet sich an der echten Maschine schneller zurecht.
2. **Programmieren bleibt Chefsache.** Automation und Personal übernehmen das Fertigen, nie das Programmieren. Jedes neue Teil programmierst du selbst, auch im Lategame.
3. **Fehler sind Lehrer.** Crash, Ausschuss und Maßabweichung kosten Geld, werden aber immer erklärt. Die Simulation zeigt Fehler, bevor sie teuer werden.
4. **Gemütlich statt hektisch.** Beim Programmieren steht die Uhr still (einstellbar). Druck entsteht über Liefertermine, nie über Reaktionszeit.
5. **Alles aus Code.** Grafik, Sound und Musik erzeugt das Spiel selbst; es braucht keine Bild- oder Audiodateien.

Vereinfachen ist erlaubt, verfälschen nicht: Das Spiel zeigt manchmal weniger Parameter als eine echte Steuerung, aber nie falsche Zusammenhänge.

## 3. Spielablauf

Jeder Auftrag durchläuft denselben Kreislauf; das verdiente Geld fließt in bessere Ausstattung und macht den nächsten Durchlauf schneller.

&#91;embedded content: Kern-Kreislauf · 10 Schritte\]

Automation und Personal übernehmen nach und nach Einrichten, Fertigen und Liefern; das Programmieren bleibt immer bei dir.

| Schritt | Was du tust | Was du dabei lernst |
| --- | --- | --- |
| 1. Auftrag prüfen | Zeichnung, Menge, Termin und Preis ansehen; annehmen oder ablehnen | Zeichnungen lesen, Machbarkeit einschätzen |
| 2. Arbeitsvorbereitung | Werkstoff und Rohteilmaß wählen; Werkzeuge und Spannmittel wählen oder kaufen | Werkstoffkunde, Werkzeugauswahl |
| 3. Programmieren | Arbeitsschritte im Dialog-Editor anlegen, je Aufspannung ein Programm | Zyklen, Technologiedaten |
| 4. Simulieren | Programm in der 2D-Simulation prüfen, Kollisionen finden | Programmprüfung |
| 5. Einrichten | Rohteil spannen, Werkzeuge einsetzen und vermessen, Nullpunkt setzen | Rüsten |
| 6. Einfahren | Erstteil im Einzelsatz mit reduziertem Eilgang fahren | sicheres Einfahren |
| 7. Messen & Korrigieren | Erstteil messen, Verschleißkorrektur eintragen | Messtechnik, Korrekturwerte |
| 8. Fertigen | Restmenge fertigen: von Hand umspannen oder automatisiert | Fertigungsabläufe |
| 9. Liefern | Teile prüfen, verpacken, ausliefern; Geld und bessere Marktstellung erhalten | Qualität, Termintreue |
| 10. Investieren | Werkzeuge, Maschinen, Automation, Personal, Halle | Kalkulation |

### Zeit im Spiel

- Ein Arbeitstag im Einschichtbetrieb hat 10 Stunden (6 bis 16 Uhr) und dauert in der Werkstatt bei 1× etwa 8 Minuten Echtzeit; „Feierabend“ beendet ihn früher.
- Geschwindigkeiten: Pause, 1×, 2×, 4×. Nachts laufen nur automatisierte Maschinen weiter.
- An der Steuerung, in der Zeichnung und am PC steht die Zeit still (Einstellung, Standard: an); an der Maschine vergeht sie durch Handgriffe und echte Laufzeit. Reicht eine Arbeit über den Feierabend, geht sie am nächsten Morgen weiter.
- Verlässt man die Maschine, läuft nur ein eingefahrenes Programm bis zum Ende durch; sie ist dabei in der Werkstatt sichtbar in Bewegung. Solange es läuft, geht die Uhr bei 1× im Takt der Maschine (etwa 5× schneller als echt, bei 2× und 4× entsprechend schneller). Beim Einfahren hält sie an und wartet. Umspannen, Entnehmen und Messen macht man ohne Automation immer selbst.
- Bearbeitungszeiten berechnet das Spiel echt aus deinem Programm; die Spieluhr läuft nur schneller als die Echtzeit.

### Ein typischer Spieltag

1. Morgens liegen zwei Anfragen im E-Mail-Postfach. Du nimmst fünf Lagerbolzen für Hof Brinkmann an und lehnst die Titanwelle ab, weil dir das Werkzeug fehlt.
2. Du bestellst Rundstahl Ø 30 und kaufst eine Schlichtplatte mit kleinerem Eckenradius.
3. Im Editor programmierst du Seite 1 und Seite 2, simulierst und behebst eine Kollision mit dem Futter.
4. An der Maschine vermisst du die Werkzeuge, setzt den Nullpunkt und fährst das Erstteil im Einzelsatz ein.
5. Das Erstteil ist 0,04 mm zu dick. Du trägst die Verschleißkorrektur ein und fertigst die restlichen vier Teile.
6. Abends lieferst du aus, kassierst 240 € und verbesserst deine Marktstellung.

## 4. Story & Tutorial

Ein neues Spiel beginnt mit einer kurzen, überspringbaren Startsequenz: Brief des Großonkels Albert, Morgen vor der Garage, Heinz am Tor, die alte Bauer geht an. Danach führt Meister Heinz in acht Lektionen von den ersten Schritten bis zum bezahlten Auftrag.

### Startsituation

- Du erbst die Garagenwerkstatt deines Großonkels: eine CNC-Drehmaschine von 1994, Werkbank, Regal, Bandsäge, Büro-PC und 2.000 € Startkapital.
- Meister Heinz, pensionierter Zerspanungsmeister von nebenan, ist Mentor und Erklärer. Er hat für jede Lage einen Spruch („Früher haben wir das mit der Feile gemacht.“).
- Startwerkzeuge: HSS-Spiralbohrer Ø 6, 8 und 10 mm, ein Schrupp- und ein Schlicht-Drehmeißel mit Wendeschneidplatte (WSP), ein 3-mm-Abstecher und je zwei Ersatzplatten. Im Regal liegen ein paar Stangenreste.

### Tutorial-Lektionen

| Lektion | Inhalt | Lernziel |
| --- | --- | --- |
| 1 Rundgang | Werkstatt, Lager, Uhr, Tempo, Pause, Speichern | sich zurechtfinden |
| 2 Erster Span | Tür, Spannen, T S M, Achsen, Handrad, ankratzen, abheben, Planfläche von Hand, Not-Aus, zurück in die Werkstatt (noch ohne Programm) | die Maschine von Hand bedienen |
| 3 Einrichten | Werkzeuge mit dem Messtaster vermessen, OFS, Nullpunkt „Auto“ | einmessen |
| 4 Programmieren | Anschlagbolzen: Zeichnung, Programmkopf, Planen, Längsdrehen, Schruppen und Schlichten, Abstechen, Simulation | ein Programm schreiben |
| 5 Einfahren und Messen | Einzelsatz, Vorschubregler, Prüfpunkt, Lineal, Messplatz, Freigabe, Geräusche | sicher einfahren |
| 6 Zwei Spannungen | Distanzbolzen: Zyklen kopieren, Fase, Halbteil umspannen, ankratzen, Nullpunkt G54 neu setzen | beide Seiten fertigen |
| 7 Ein ganzer Auftrag | zwei Zaunpfosten-Kappen: E-Mail, ERP, Material, Serie, Weggehen, Versand, Abnahme | Geld verdienen, bekannt werden |
| 8 Feierabend | Übungszeichnungen, Ausblick, Feierabend | frei üben, den Tag abschließen |

### Lektionen bei Bedarf

Alles, was man nicht gleich am ersten Tag braucht, lernt man erst, wenn es drankommt. Sobald eine Funktion gebraucht wird, kommt Heinz und bietet die passende Lektion an („Zeig’s mir“ oder „Kann ich schon“). Läuft gerade eine Lektion, wartet das Angebot; bei „Kein Tutorial“ kommt keins. Im Pausenmenü lassen sich alle jederzeit starten. **Jede neue Funktion bekommt so eine eigene Lektion mit Auslöser.**

| Lektion | kommt, wenn … | Inhalt |
| --- | --- | --- |
| Nach einem Crash | es gekracht hat | Ursache, Zeitreise oder Reparatur, vorbeugen |
| Neues Werkzeug kaufen | eine Anfrage ein Werkzeug braucht, das fehlt | Machbarkeit, Schneidwerk Kuhn, Werkzeugwagen, unter OFS laden, vermessen |
| Material bestellen | für einen angenommenen Auftrag kein Material im Lager liegt | Bedarf bestellen, Stahlkontor Eisenmann, Express oder Standard |
| Bohren und Innendrehen | die erste Anfrage mit Bohrung kommt | Buchse: Bohren mittig, Entspänen, Bohrstange, Innenfase, Abstich durch die Bohrung |
| Gewinde drehen | die erste Anfrage mit Gewinde kommt | Gewindebolzen M12 zum Mitmachen: Außenform vorbereitet, Freistich DIN 76 und Gewinde selbst ergänzen, einfahren, mit dem Gewindelehrring prüfen (Gut-Seite ganz drauf, Ausschuss-Seite höchstens zwei Gänge) |
| Gewindebohren | die erste Anfrage mit kleinem Innengewinde kommt | Kernloch, Gewinde mittig |
| Konturdrehen | die erste Anfrage mit Kontur kommt | Kegelzapfen: „Neue Kontur“ mit Namen, darunter Abspanen schruppen und schlichten, Konturrechner, Freiwinkel |
| Konturen innen | die erste Anfrage mit Innenkontur kommt | Kontur mit Lage innen, Abspanen mit der Bohrstange |
| Stechen an der Kontur | die erste Anfrage mit Konturnut (schräge Flanken) kommt | freies Programm KNUT: Kontur der Nut, darunter Stechen schruppen und schlichten |
| Einstich | ein Teil eine Nut am Umfang hat | freies Programm anlegen, Einstichzyklus mit Feldprüfung, simulieren, Breite |
| Dickes Material | ein Auftrag oder das Programm an der Maschine dicker ist als der Spindeldurchlass Ø 45 (auch nach der Säge-Lektion) | Backentiefe 12 mm und ZI, Stücke sägen, im ERP reservieren, gesägtes Stück spannen |
| Bandsäge | man die Säge öffnet | Länge von ZA bis ZI, sägen, Reste |
| Verschleiß korrigieren | ein Außen-Ø am Messplatz messbar (ab 0,02 mm) gewandert ist | Verschleißkorrektur ΔX unter OFS |
| Platte wechseln | eine Schneide die Verschleißwarnung (80 %) erreicht oder bricht | Ecke drehen oder neue Platte, neu vermessen, Vorrat, Platten nachkaufen |
| Maschine pflegen | KSS oder Zustand knapp werden | KSS auffüllen, Wartung, Störung |
| Späne und Schrott | eine Spänewanne halb voll ist oder der Schrott sich lohnt | Balken „Späne“, Wannen am Spänecontainer leeren, an den Schrotthändler verkaufen |
| Zeit zum Wachsen | nach Kapitel 1 das Angebot der Bank da ist und man noch in der Garage sitzt | Bank-Mail, Großauftrag, Kredite, Halle kaufen, zweite Maschine, Stangenlader und Teilefänger |
| Baumodus | man umgezogen ist oder etwas noch nicht aufgestellt ist | „Bauen“, Ding anklicken und abstellen, Regeln fürs Aufstellen |
| Serie mit Stangenlader | auf einer Maschine mit Stangenlader und Teilefänger ein Auftrag liegt | einfahren, „Serie starten“, weggehen, Nachtschicht, Magazin, Stichprobe |

- **Werkzeuge laden:** Braucht eine Lektion ein Werkzeug, das nur im Werkzeugwagen liegt (etwa die von Heinz geschenkten), zeigt er vor dem Programmieren, wie es unter OFS → Werkzeugliste in den Revolver kommt. Im Zyklus wählbar ist jedes passende Werkzeug, auch aus dem Wagen (mit Warnung im Programm); in AUTO hält das Programm aber beim Werkzeugwechsel an, wenn das Werkzeug fehlt (Reset, laden, neu starten). Ist alles geladen, wird der Schritt übergangen.
- **Platz für Heinz:** Vor der Maschine bleibt die Sprechblase im Sichtfenster; Bildschirm und Bedientafel verdeckt sie nie. Der Bildschirm kommt ohne Scrollen aus: Bei offenen Eingaben weichen Handrad-Zeile und Auftragsfortschritt, in AUTO verschwinden fertige Sätze und der laufende steht oben.
- **Hilfestufen** (beim neuen Spiel gewählt, jederzeit änderbar): „Schritt für Schritt“ erklärt jeden Handgriff, markiert die passende Taste und zeigt alle Werte; „Normal“ nennt Ziel und Grund, der genaue Tipp kommt auf Wunsch oder nach 60 Sekunden; „Wenig“ nennt nur die Aufgaben. „Kein Tutorial“ legt gleich los, die Übungsprogramme T2 und T3 liegen dann fertig da.
- **Heinz** läuft in der Werkstatt mit und wartet dort, wo es weitergeht. An PC, Steuerung und Maschine spricht er als kleiner Avatar aus einer Sprechblase (höchstens drei Sätze). Wer zu arbeiten anfängt, sieht nur noch Aufgabe und nächsten Hinweis. Eine Taste (Vorgabe H) klappt ihn ein, an seinem Bild lässt sich die Blase verschieben.
- **Prüfung der Programme:** Heinz schaut auf jedes Feld und sagt, welches falsch ist und warum. Sinnvolle andere Werte (etwa mehr Vorschub) gelten auch.
- **Nie festhängen:** Ist man am falschen Ort oder liegt ein anderes Programm auf der Steuerung, zeigt Heinz erst den Weg. Geht eine Voraussetzung verloren (Rohteil weg, Crash), wird sie nachgeholt, dann geht es dort weiter. Schritte und Lektionen lassen sich überspringen und im Pausenmenü wiederholen.
- **Bewegungen zeigen:** An der Maschine zeigt ein Pfeil an der Schneide, wohin sie als Nächstes soll.
- **Ausschuss im Tutorial:** Passt ein Teil nicht zur Zeichnung (auch die Form wird geprüft, etwa ein Absatz zu viel), sagt Heinz warum, lässt es aussortieren und beginnt wieder bei Seite 1 mit allen Erklärungen.
- **Unterbrechen:** Verlässt man das Tutorial beim ersten Durchgang, steht am rechten Rand eine Karte wie bei einem Auftrag, und Heinz wartet in der Werkstatt: Ansprechen setzt die Lektion fort. Ist das Tutorial geschafft oder wiederholt man eine Lektion, ist er nicht mehr da.
- **Schonzeit:** Bis Lektion 7 kommen keine Anfragen, und Zeitreisen nach einem Crash sind frei.
- Nach den acht Lektionen der festen Reihe überreicht Heinz den „Spanführerschein“. Die Lektionen bei Bedarf zählen dafür nicht.
- Seit M7 gibt es zwei weitere Lektionen (früher T4 und T5): „Bohren und Innendrehen“ (Buchse) und „Konturdrehen“ (Kegelzapfen). Seit dem 07.12.2026 kommen sie wie Werkzeugkauf, Plattenwechsel und Verschleißkorrektur erst bei Bedarf.

## 5. Aufträge & Kunden

Aufträge sind die Haupteinnahmequelle; ob sich einer lohnt, entscheidest du anhand der Auftragskarte, bevor du zusagst.

### Die Auftragskarte

| Feld | Beispiel |
| --- | --- |
| Kunde | Hof Brinkmann (Landwirtschaft) |
| Teil und Zeichnungsnummer | Lagerbolzen, HB-0042 |
| Werkstoff | C45, vorgegeben (manchmal „nach Wahl“) |
| Stückzahl | 5 |
| Liefertermin | Spieltag 6, 18:00 Uhr |
| Preis | 48 € pro Stück, Eilzuschlag +30 % bei Lieferung vor Tag 5 |
| Anforderungen | Ø 25 h7, Ra 1,6, sonst Allgemeintoleranz ISO 2768-m |
| Vertragsstrafe | −20 % bei Verspätung |
| Machbarkeit (nur Lernmodus) | „Dir fehlt ein Stechdrehmeißel.“ |

### Entscheidungen

- **Annehmen:** Der Auftrag landet im ERP und als Quest am Rand der Werkstatt. Im ERP bucht man ihn auf eine Maschine, auch mehrere Aufträge auf dieselbe, und bucht Material an die Maschine (nur der bestellte Werkstoff, beliebige Längen). Jeder gebuchte Auftrag mit passendem Werkstoff und Ø nimmt von diesem Material; Material und Maschine lassen sich im ERP ändern. Programmieren geht sofort, gespannt wird erst mit Material an der Maschine. Das Programm legt man dort über „Neu“ an und wählt dabei den Auftrag aus dem Zeichnungsverzeichnis; im Programm-Manager lässt er sich einem Programm neu zuordnen. Heinz sagt, wenn ein Werkzeug fehlt, und verweist auf den Händler.
- **An der Maschine:** Die Maschine arbeitet für den Auftrag des offenen Programms und nimmt das passende Material an der Maschine. Der Messplatz hat Platz für 6 Teile. Geht man weg und kommt wieder, kann man ihn fortsetzen oder abbrechen. Mit dem letzten verwendeten Teil ist er fertig: Das Spiel meldet Termin und Stückzahl, der Materialrest kommt ins Lager, die Maschine ist frei.
- **Fortschritt:** Die Quest in der Werkstatt hat eine Leiste mit einem Abschnitt je Zustand. Auf dem Bildschirm der Maschine stehen dieselben Zustände mit Zahlen: komplett fertig, am Messplatz, 1. Spannung, in der Maschine, noch offen, dazu Ausschuss.
- **Ablehnen:** keine Strafe. Wer einen Kunden oft ablehnt, bekommt von ihm seltener Anfragen.
- **Nachverhandeln** (ab „Gefragter Zulieferer“): Preis oder Termin ändern; der Erfolg hängt von Marktstellung und Kundenbeziehung ab.
- **Angebot schreiben** (ab Kapitel 3): Bei Anfragen kalkulierst du den Preis selbst und trittst gegen andere Betriebe an.
- **Zu spät oder fehlerhaft geliefert:** Vertragsstrafe, Reklamation, die Marktstellung sinkt deutlich.

Anfragen kommen jeden Morgen um 6 Uhr und gelten bis zum Ende des nächsten Tages; über der Büroecke wippt dann ein Briefumschlag. Die Auftragsquellen wachsen mit: E-Mail am Büro-PC, Telefon für Eilaufträge, Messe-Events für neue Kunden und Rahmenverträge mit wiederkehrenden Lieferungen.

### Versand und Abnahme

- Verschickt wird am Versandtisch, sobald das letzte Teil eines Auftrags fertig ist. Das Versenden kostet keine Zeit; es zählt der Tag, an dem man verschickt.
- Der Kunde prüft jedes Teil und bezahlt sofort, aber nur die guten. Eilzuschlag und Vertragsstrafe (−20 %) rechnen mit dem Wert der guten Teile.
- Schlechte Teile stehen mit Ist und Soll auf der Abnahme, und Heinz erklärt die Ursache. Am nächsten Morgen kommt eine Reklamation per E-Mail; in etwa 60 % der Fälle bestellt der Kunde die schlechten Teile zum gleichen Stückpreis nach. Eine Nachlieferung darf man absagen, ohne dass es als Ablehnung zählt.

### Kunden (alle Namen fiktiv)

| Kunde | Branche | Typische Teile | Anforderungen | Freischaltung (Punkte) |
| --- | --- | --- | --- | --- |
| Hof Brinkmann | Landwirtschaft | Bolzen, Buchsen, Ersatzteile | grobe Toleranzen, 1–5 Stück | Start |
| Tischlerei Tornow | Möbel und Innenausbau | Türanschläge, Stellfüße, Griffbolzen | einfache Teile, 2–6 Stück | Start |
| Spielplatzbau Lindqvist | Spielgeräte | Kettenbolzen, Seilköpfe, Achsen | robust, saubere Fasen, 2–6 Stück | Start |
| Bootswerft Haaken | Bootsbau | Klampenbolzen, Rollenachsen aus Alu und Messing | mittlere Toleranzen | 0,4 |
| Radladen Kettenblatt | Fahrradwerkstatt | Distanzstücke, Achsen aus Alu | mittlere Toleranzen, schöne Oberfläche | 1 |
| Modellbahnclub Spur 1 | Hobby | kleine Messingteile | kleine Durchmesser, saubere Kanten | 1 |
| Hausbrauerei Kupferkessel | Brauerei | Stößel und Stopfen aus Messing | glatte Dichtflächen | 1,4 |
| Orgelbau Reinholz | Musikinstrumente | Registerknöpfe, Wellenzapfen | feine Oberfläche, h9 | 2 |
| Pumpen-Sievers | Pumpen und Wassertechnik | Lagerbolzen, Wellenstümpfe | Passungen h9, Einstiche | 2 |
| Fördertechnik Obermaier | Förderanlagen | Zapfen und Spannwellen | Passungen, 4–10 Stück | 3,5 |
| Druckwerk Hydraulik | Hydraulik | Anschlussnippel, Gewindeteile | Dichtflächen Ra 0,8, 100–1.000 Stück | 3, Gewindedrehen |
| Armaturen Wasserlein | Sanitär | Messing-Drehteile | 5.000+ Stück, Stangenlader nötig | 4 |
| Medivia Implantate | Medizintechnik | Teile aus Titan und Edelstahl | enge Toleranzen, Prüfprotokoll, ISO 13485 | 5, Zertifikat |
| Skyline Aerotech | Luftfahrt | Präzisionsbuchsen | EN 9100, Erstmusterprüfbericht | 6, Zertifikat |
| Formula-Student-Team | Hochschule | Einzelteile mit kniffliger Geometrie | knappe Termine, Bonus auf die Marktstellung | Event |

Anfragen wechseln ab: nie zweimal hintereinander derselbe Kunde, wer sich lange nicht gemeldet hat, ist eher dran, und dasselbe Teil kommt erst wieder, wenn die anderen Teile des Kunden dran waren.

### Stückzahlen und Wiederholaufträge

- Die Mengen wachsen mit dem Fortschritt: ohne Automation 1–3 Stück, selten 4; danach Einzelteil (1–5), Kleinserie (10–50), Mittelserie (100–1.000), Großserie (5.000+), Rahmenvertrag (z. B. 500 Stück pro Monat über 6 Monate).
- Bestellt ein Kunde ein Teil erneut, nutzt du dein gespeichertes Programm aus der Programmbibliothek. Beim ersten Wiederholteil bietet Heinz die Lektion „Schon halb fertig“ an: altes Programm dem neuen Auftrag zuordnen, einfahren, fertigen. Mitarbeiter dürfen freigegebene Programme fahren, aber keine neuen schreiben.

## 6. Zeichnungen & Bauteile

Jedes Teil kommt als technische Zeichnung, die das Spiel aus Bauteildaten erzeugt; dieselben Daten prüfen am Ende, ob dein gefertigtes Teil passt.

### Zeichnungsansicht

- **Darstellung:** Seitenansicht mit Halbschnitt im Papier- oder Blaupausen-Look, Schriftfeld mit Kunde, Zeichnungsnummer, Werkstoff, Maßstab und Allgemeintoleranz.
- **Inhalte:** Durchmesser- und Längenmaße, Passungen (z. B. Ø 20 h7), Plus-minus-Toleranzen, Oberflächenangaben (Ra 3,2 / 1,6 / 0,8), Fasen, Radien, Gewinde (M10, M16 × 1,5), Freistiche (DIN 509 Form E und F, DIN 76).
- **Bedienung:** zoomen, verschieben, Maße anklicken. Im Lernmodus erklärt ein Klick das Symbol, etwa: „Ø 20 h7 heißt hier 19,979 bis 20,000 mm.“
- Die Zeichnung hängt während der Programmierung als gut lesbares Klemmbrett neben dem Arbeitsplan. Ein Klick öffnet sie groß; Mausrad oder Plus/Minus zoomen, Ziehen verschiebt den Ausschnitt. Kontur- und Programmierhinweise gibt es nur in Tutoriallektionen; später liest du die Maße direkt aus der technischen Zeichnung.

### Bauteildaten (Vorgabe für die Umsetzung)

- **Außenkontur:** Liste von Konturelementen (Gerade, Kreisbogen) mit Fasen und Radien an den Übergängen, Start am Werkstück-Nullpunkt.
- **Innenkontur:** Bohrungen und Innendrehkonturen.
- **Merkmale:** Einstiche, Freistiche, Gewinde; später Fräsmerkmale wie Schlüsselflächen, Querbohrungen und Nuten.
- **Prüfmerkmale:** Jedes tolerierte Maß ist ein eigenes Prüfmerkmal mit Sollwert, oberem und unterem Abmaß und empfohlenem Messmittel.
- **Metadaten:** Werkstoff, Stückzahlbereich, Schwierigkeit 1–10, benötigte Zyklen und Werkzeuge.

### Woher die Teile kommen

- **Handgemachte Teile** für Tutorial, Story-Aufträge und besondere Kunden.
- **Teilegenerator** für Zufallsaufträge: Er setzt fertigbare Teile aus Bausteinen zusammen (Zylinder, Absatz, Fase, Radius, Einstich, Gewinde, Bohrung), passend zur Schwierigkeit und zu deinen freigeschalteten Werkzeugen. Gleiche Schwierigkeit und gleicher Startwert ergeben dasselbe Teil. Fasen sitzen immer an beiden Enden; je schwieriger das Teil, desto öfter hat auch die Rückseite Absätze, Passungen oder einen Einstich. Bis M7 bestehen die Teile aus Absätzen, Fasen und Einstichen; im Zeichnungsgenerator gibt es sie auch als Übungsteile.
- **Teile als Datendateien (JSON):** So kannst du später eigene Teile ergänzen (Modding).

### Beispielteile nach Schwierigkeit

| Teil | Merkmale | Schwierigkeit |
| --- | --- | --- |
| Distanzbolzen | Zylinder, Fasen | 1 |
| Distanzhülse | Bohrung in der Drehmitte | 2 |
| Stufenbolzen | drei Absätze, Radius, h9 | 3 |
| Lagerbolzen | h7, Ra 1,6, Einstich für Sicherungsring | 4 |
| Gewindebolzen | M16 × 1,5, Gewindefreistich | 5 |
| Hydraulik-Nippel | Innen- und Außengewinde, Dichtkegel, Sechskant (gefräst) | 7 |
| Implantat-Buchse | Titan, ±0,01 mm, Prüfprotokoll | 9 |

## 7. Werkstoffe & Rohteile

Den Werkstoff gibt meist die Zeichnung vor; das Rohteilmaß wählst du selbst, und zu knapp oder zu großzügig kostet Geld.

| Werkstoff | Bezeichnung (Werkstoff-Nr.) | Zerspanbarkeit | vc Hartmetall in m/min | vc HSS in m/min | Besonderheit im Spiel |
| --- | --- | --- | --- | --- | --- |
| Automatenstahl | 11SMnPb30 (1.0718) | sehr gut | 200–300 | 40–60 | Tutorial-Material, kurze Späne |
| Baustahl | S235JR (1.0038) | gut | 180–260 | 30–40 | günstig, neigt zu Fließspänen |
| Vergütungsstahl | C45 (1.0503) | mittel | 150–220 | 20–30 | häufigster Kundenwerkstoff |
| Vergütungsstahl | 42CrMo4 (1.7225) | mittel bis schwer | 120–180 | 15–20 | höherer Werkzeugverschleiß |
| Edelstahl | X5CrNi18-10 (1.4301) | schwer | 120–180 | 10–15 | verfestigt sich, lange Späne |
| Automaten-Aluminium | EN AW-2007 | sehr gut | 300–800 | 60–120 | Aufbauschneide bei zu kleiner vc |
| Aluminium | EN AW-6082 | gut | 300–600 | 60–100 | weich, Gratbildung |
| Messing | CuZn39Pb3 (CW614N) | sehr gut | 200–400 | 50–100 | Serienliebling, Späne bringen Geld |
| Kunststoff | POM-C | gut | 200–400 | 100–150 | Wärme, Grat, Maß ändert sich |
| Titan | Ti6Al4V (3.7165) | sehr schwer | 40–80 | nicht geeignet | teuer, nur mit Kühlung, Endgame |

Die Schnittwerte sind Spiel-Richtwerte zum Balancing, angelehnt an übliche Herstellerangaben; sie sind keine Freigabe für echte Maschinen.

### Rohteil wählen

- **Formen:** Rundmaterial in beliebiger Länge bis 3 m, ohne Trennung in Stangen und Scheiben: Jedes Stück, auch ein schon gesägtes, lässt sich weiter sägen. Rohr und Sechskant später.
- **Lagerdurchmesser:** 10, 12, 16, 20, 25, 30, 32, 36, 40, 45, 50, 60, 70, 80, 100 mm.
- **Faustregel (Lernmodus):** Rohteil-Ø = größter Fertig-Ø + 2 bis 5 mm; Länge = Fertiglänge + 2 × Planaufmaß (je ca. 1 mm).
- **Zu klein:** Die Simulation meldet „Rohteil zu klein“, das Teil ist nicht fertigbar.
- **Zu groß:** mehr Materialkosten, längere Bearbeitung, mehr Verschleiß.
- **Falscher Werkstoff:** Der Kunde reklamiert, das Teil ist Ausschuss.

### Material einkaufen

Der Händler „Stahlkontor Eisenmann“ (fiktiv) rechnet nach Gewicht ab, und das Spiel rechnet dir das Gewicht vor:

```latex
m = \frac{\pi}{4} \cdot d^2 \cdot L \cdot \rho
```

Beispiel: Rundstahl Ø 30 mm wiegt bei ρ = 7,85 g/cm³ etwa 5,55 kg pro Meter.

- Lieferung sofort (+40 %), am nächsten Morgen (Normalpreis) oder als Großmenge (−15 %, 3 Tage).
- Die Säge am Materiallager zersägt jedes Stück; das kostet 2 min und 2 mm Schnittverlust je Schnitt. Reste ab 20 mm bleiben im Lager.
- Das Regal hat Platz für 24 lange Stücke (ab 500 mm). Zuschnitte kann man auch fertig kaufen (1,50 € je Stück Zuschlag); Großmenge gibt es ab 50 kg.
- Gekauft wird am Büro-PC im Browser. Das ERP zeigt Bestand, Einkaufsaufträge mit Lieferstand, Lieferungen und Konto; die Suche findet alle Werkstoffe und führt zum Händler.
- Späne sammelst du im Container und verkaufst sie als Schrott; Messingspäne bringen am meisten.

## 8. Werkzeuge & Werkzeugshop

Werkzeuge sind dein wichtigstes Kapital: Ohne passendes Werkzeug ist ein Merkmal nicht fertigbar, und jede Schneide verschleißt mit jeder Schnittminute.

### Startwerkzeuge

| Werkzeug | Ausführung | Einsatz |
| --- | --- | --- |
| Schrupp-Drehmeißel außen | WSP 80° rhombisch, Eckenradius 0,8 mm | Plandrehen, Längsdrehen schruppen |
| Schlicht-Drehmeißel außen | WSP 35° rhombisch, Eckenradius 0,4 mm | Schlichten, Konturen mit Freiwinkel |
| HSS-Spiralbohrer | Ø 6, 8 und 10 mm, Spitzenwinkel 118°, ohne Innenkühlung | Bohren in der Drehmitte |

### Sortiment im Shop

| Kategorie | Beispiele | Freischaltung |
| --- | --- | --- |
| Drehen außen | weitere Plattenformen (55°, 80°, rund), Eckenradien 0,2–1,2 mm | Start |
| Drehen innen | Bohrstangen zum Innendrehen | Start |
| Stechen und Abstechen | Stechdrehmeißel 3 mm, einfacher Abstich ab M2; erweiterte Abstich-/Stangenfunktionen | M2 sowie Kapitel 1 und 3 |
| Gewinde | Gewindedrehmeißel außen und innen, Maschinengewindebohrer M5–M12 | Kapitel 1 |
| Bohren | NC-Anbohrer 90°, HSS-Spiralbohrer 118° (Ø 5–12), Kegelsenker 90° (Ø 16, 20); später Hartmetallbohrer mit Innenkühlung, Reibahle | Start bis Kapitel 3 |
| Angetriebene Werkzeuge | Schaftfräser, Bohrer axial und radial, Gravierstichel | Kapitel 4 |
| Messmittel | siehe Abschnitt 11 | Start bis Kapitel 5 |
| Spannmittel | harte und weiche Backen, Spannzangen, Reitstockspitze | Start bis Kapitel 3 |

Werkzeuge verkauft „Schneidwerk Kuhn“. Artikel, deren Zyklus es noch nicht gibt, sind sichtbar, aber gesperrt. Händler und Marken im Shop sind fiktiv; Sonderangebote und ein Gebrauchtmarkt sorgen für Abwechslung.

### Werkzeugeigenschaften

- **Schneidstoff:** HSS, Hartmetall unbeschichtet oder beschichtet, Cermet, später CBN und PKD.
- **Plattenform und Eckenradius:** bestimmen, welche Konturen erreichbar sind und wie glatt die Oberfläche wird.
- **Spitzenwinkel der Bohrwerkzeuge:** Spiralbohrer 118°, Anbohrer und Kegelsenker 90°. Die Spitze ist in Maschine, OFS, Shop und Werkzeugwagen zu sehen; im Sackloch bleibt der Kegel stehen, ein Anbohrer oder Senker hinterlässt eine Fase. Spiralbohrer haben Spannuten nach DIN 338 (Ø 10: 87 mm); dahinter stecken Schaft und Spannzange.
- **Spanformer F / M / R** (Schlichten, Mittel, Schruppen): entscheidet, ob Späne brechen.
- **Einsatzbereich:** maximale Schnitttiefe, Vorschubbereich, Einstellwinkel, Schneidenlage.
- **Standzeit** in Schnittminuten und Zahl der nutzbaren Ecken je Platte (z. B. 2 oder 4).
- **Kosten:** Halter einmalig, Platten als Verbrauchsmaterial. Gekaufte Werkzeuge liegen sofort im Werkzeugwagen; jedes steckt nur in einer Maschine gleichzeitig. Platten wechselt man an der Maschine unter OFS aus dem Lager.

### Verschleiß

Die Standzeit sinkt stark mit steigender Schnittgeschwindigkeit. Das Spiel nutzt dafür die vereinfachte Taylor-Gleichung:

```latex
T = \left( \frac{C}{v_c} \right)^{1/n}
```

T ist die Standzeit in Minuten, vc die Schnittgeschwindigkeit in m/min; C und n hängen von Werkstoff und Schneidstoff ab (Hartmetall etwa n = 0,25). Mit n = 0,25 halbieren 20 % mehr vc ungefähr die Standzeit.

- Mit dem Verschleiß wandert das Maß (Außendurchmesser werden dicker), die Oberfläche wird rauer, das Schnittgeräusch ändert sich.
- Bei 100 % bricht die Schneide: Ausschuss, im schlimmsten Fall ein kleiner Crash.
- Gegenmittel: Ecke drehen, Platte wechseln, Verschleißkorrektur eintragen, später Schwesterwerkzeuge.

## 9. Maschinen

Du startest mit einer alten 2-Achs-Drehmaschine und arbeitest dich bis zur Doppelspindel-Maschine hoch; ein Fräszentrum folgt als Erweiterung.

| Maschine (fiktiv) | Ausstattung | Max. Ø × Drehlänge | Drehzahl | Spindelleistung | Revolver | Preis (Startwert) | Ab |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Bauer DL 180 (Bj. 1994) | X/Z, Handspannfutter, Tür von Hand, kein Späneförderer | 180 × 300 mm | 3.000 1/min | 7,5 kW | 8 Plätze | geerbt | Start |
| Bauer DL 200 (Bj. 2003, gebraucht) | X/Z, Hydraulikfutter, Stangenlader-Schnittstelle, kein Späneförderer | 200 × 350 mm | 3.500 1/min | 9 kW | 8 Plätze | 21.500 € | Kapitel 2 |
| Hanse Turn 160 (Bj. 2014, gebraucht) | X/Z, Hydraulikfutter, Späneförderer, Stangenlader-Schnittstelle, Spindeldurchlass Ø 42 | 160 × 250 mm | 5.000 1/min | 11 kW | 10 Plätze | 31.500 € | Kapitel 2 |
| Kraft TC 250 (Bj. 2009, gebraucht) | X/Z, Hydraulikfutter, Späneförderer, Schnittstelle für Stangenlader | 250 × 500 mm | 4.500 1/min | 15 kW | 12 Plätze | 38.000 € | Kapitel 2 |
| Kraft TC 250 M | dazu angetriebene Werkzeuge und C-Achse | 250 × 500 mm | 4.500 1/min | 15 kW | 12 Plätze | 95.000 € | Kapitel 4 |
| Kraft TC 250 MY | dazu Y-Achse für außermittiges Fräsen | 250 × 500 mm | 4.500 1/min | 15 kW | 12 Plätze | 140.000 € | Kapitel 4 |
| Duplex TT 65 | Haupt- und Gegenspindel, Y-Achse, Komplettbearbeitung | 200 × 400 mm | 5.000 1/min | 2 × 18 kW | 2 × 12 Plätze | 280.000 € | Ende Kapitel 4 |
| Kraft VMC 600 (Erweiterung) | 3-Achs-Fräszentrum mit eigener Dialogsteuerung fürs Fräsen | Verfahrweg 600 × 400 × 400 mm | 10.000 1/min | 15 kW | 24er-Magazin | 120.000 € | später |

### Maschinenwerte im Spiel

Die Spindelleistung begrenzt, wie viel du auf einmal zerspanen kannst; wird sie überschritten, rattert die Maschine oder die Spindel bleibt stehen.

```latex
P_c = \frac{a_p \cdot f \cdot v_c \cdot k_c}{60\,000}
```

Pc ist die Schnittleistung in kW, ap die Schnitttiefe in mm, f der Vorschub in mm/U, vc die Schnittgeschwindigkeit in m/min und kc die spezifische Schnittkraft in N/mm². Beispiel C45 mit ap = 3 mm, f = 0,3 mm/U, vc = 180 m/min und kc ≈ 2.000 N/mm²: Pc ≈ 5,4 kW, für die alte DL 180 schon nah am Limit.

- **Spannen:** Zwei Durchmesser zählen: der größte, den das Futter spannt (DL 180: 160 mm), und der Spindeldurchlass (DL 180: 45 mm). Bis zum Spindeldurchlass geht Material durch das Spindelrohr und steckt beliebig tief; Dickeres steckt höchstens so tief, wie die Backen breit sind.
- **Genauigkeit:** Alte Maschinen streuen stärker und wandern beim Warmlaufen (Wärmegang); neue halten engere Toleranzen.
- **Nebenzeiten:** Eilgang, Werkzeugwechsel und Spannen bestimmen, wie viel Zeit ohne Span vergeht.
- **Zustand 0–100 %:** sinkt mit Betriebsstunden und Crashs; Wartung (Öl, Filter, Schmierung) hält ihn hoch; unter 30 % drohen Ausfälle.
- **Maschinenpflege:** Eine KSS-Füllung reicht etwa 25 Maschinenstunden, eine Wartung etwa 80; gezählt wird nur Programmlaufzeit. Unter 40 % KSS steigen Verschleiß (leer 2,5-fach) und Rauheit (leer 1,6-fach). Unter 30 % Zustand bleibt die Maschine zufällig mit einer Störung stehen (0,05 bis 0,4 je Maschinenstunde); ein angehaltenes Programm läuft nach der Reparatur (120 €, 90 min, auch ins Minus) weiter. Auffüllen kostet bis 45 € und 15 min, warten bis 240 € und 60 min, je nachdem, wie viel fehlt. Crashs kosten 1 bis 20 % Zustand. Vor dem Programmstart warnt die Prüfliste.
- **Revolver:** Jedes Werkzeug braucht einen Platz; lange Bohrer und Bohrstangen können mit dem Futter kollidieren.
- **Aufstellung:** Platzbedarf in Kacheln, Stromanschluss und Druckluft sind Bauvoraussetzung.
- **Gebrauchtmarkt:** günstiger, aber mit unbekanntem Zustand; ein Probelauf vor dem Kauf deckt Mängel auf.

## 10. Die CNC-Steuerung „DIALOG-T“

Die fiktive Steuerung DIALOG-T (Arbeitsname) ist an Siemens ShopTurn angelehnt: Du programmierst mit ausfüllbaren Masken statt mit G-Code, und jeder Arbeitsschritt erscheint als Zeile im Arbeitsplan.

### 10.1 Bildschirm und Bedienfeld

- **Bildschirm:** Statuszeile (Betriebsart, Programm, Alarme), Arbeitsbereich (Arbeitsplan, Masken, Simulation), Softkeys unten (horizontal) und rechts (vertikal).
- **Maschinenansicht:** JOG und AUTO wechseln von der Steuerung vor die Maschine; man schaut durchs Fenster in den Arbeitsraum. Eine eigene Taste „Zur Maschine“ gibt es nicht.
- **Maschinensteuertafel:** Achstasten mit Eilgang, Handrad, NC-Start (grün), NC-Stopp (rot), Reset, Tür, Not-Aus und **ein** Drehregler für den Vorschub (0–120 %, wirkt auch auf den Eilgang). Die Drehzahl bestimmt immer das Programm, in JOG die Eingabe unter T, S, M. JOG, Einzelsatz, AUTO, Programm und Programm-Manager sind separate, kleinere quadratische Tasten.
- **Handrad:** elektronisch, Achse X oder Z wählbar, Schrittweiten 0,001 / 0,01 / 0,1 / 1 mm (X als Durchmesser).
- **Tür:** Bei offener Tür bewegt sich nichts: keine Achse, kein Handrad, kein Revolver; der Messtaster klappt ein und fährt nicht aus.
- **Revolver:** Alle Plätze sind zu sehen, belegte mit ihrem Werkzeug, freie mit Verschlussdeckel (Start: 3 von 8 belegt). Beim Werkzeugwechsel dreht er sich sichtbar.
- **Revolverplätze:** Beim Laden unter OFS wählt man den freien Platz selbst. Lange Werkzeuge (Bohrer, Bohrstangen) setzt man gegenüber den kurzen, dann kommen sie bei deren Bearbeitung nicht ins Futter. Die Trommel hat einen Radius von 90 mm; Plätze hinter der Spindelebene verschwinden hinter Futter und Werkstück, Bohrer und Bohrstange in der Bohrung verdeckt das Werkstück. Kühlmittel und Späne kommen bei ihnen aus der Bohrungsöffnung.
- **Blick in die Bohrung:** Stehen Bohrer oder Bohrstange in der Nahansicht an oder in der Bohrung, schwenkt die Kamera weich um 45° vor die Stirnseite. Man sieht Absätze, Wand und Bohrgrund; das Werkzeug ist in der Bohrung nur durch die Öffnung zu sehen.
- **Revolver schwenken:** Zwei Tasten (Rev. vor und zurück) holen in JOG die Werkzeuge der Reihe nach in Arbeitsstellung, auch bei ausgeklapptem Messtaster.
- **Ausspannung:** Unter OFS stellt man ein, wie weit ein Werkzeug aus dem Halter steht; danach wird neu vermessen. Zu kurz stößt der Halter an Werkstück oder Backen (die Simulation zeigt es), zu lang schwingt es: rauere Fläche, mehr Verschleiß, Bruchgefahr. Ruhig laufen Drehmeißel bis 30 mm, Stechklingen bis zum 10-Fachen ihrer Breite.
- **JOG-Softkeys:** T, S, M · Werkzeug vermessen · Werkstück vermessen. Unter T, S, M wählt man das Werkzeug im selben Fenster wie in den Zyklen, dazu Drehzahl S und Drehrichtung M3 oder M4 (S leer = nur Werkzeugwechsel). Ausgeschaltet wird die Spindel mit Reset. Die Werkzeuge schneiden mit M3; mit M4 bricht die Schneide beim Kontakt.
- **Bedienbereiche:** Maschine, Parameter (Werkzeugliste, Verschleiß, Nullpunkte), Programm, Programm-Manager, Diagnose.
- **Programm-Manager:** Über die separate Taste erreichbar. „Neu“ legt ein Programm an (zu einer Zeichnung oder frei, einfach zum Ausprobieren). Die Zeichnung kommt aus dem **Zeichnungsverzeichnis**, einem eigenen Fenster mit Vorschau: ganz oben und farbig die auf die Maschine gebuchten Aufträge (unterbrochene bleiben dort), darunter je Kunde ein Ordner mit erledigten Zeichnungen, die Tutorials und der Zeichnungsgenerator mit den Zufallszeichnungen zum freien Üben. Zeichnungen erscheinen erst, wenn ihr Auftrag einmal auf eine Maschine gebucht war; das Verzeichnis gehört zum Spielstand. Ordner und Unterordner (bis 4 Ebenen) sortieren die Programme, etwa nach Kunden; alles lässt sich öffnen, umbenennen, kopieren, verschieben und löschen. Die Tutorials T1–T3 liegen im Ordner `Tutorials`.
- **Werkzeugliste:** Platz, Typ, Name, Schneide D, Länge X und Z, Radius, Schneidenlage, Plattenwinkel, Verschleiß ΔX und ΔZ.
- **Hilfebild:** Jede Eingabemaske zeigt eine Skizze, die den gerade gewählten Parameter markiert.
- **Eingabe:** Maus und Tastatur; Dezimalpunkt und Dezimalkomma werden beide angenommen. Auswahlfelder öffnen eine große, gut lesbare Liste im Stil der Steuerung, die jeden Eintrag ganz zeigt und die aktuelle Wahl markiert (Klick oder Leertaste, ↑/↓, Enter, Esc).

### 10.2 Programmaufbau

Ein Programm ist ein Arbeitsplan aus Arbeitsschritten; eine Kontur und ihr Abspan-Schritt werden mit einer Klammer verkettet angezeigt. Je Aufspannung gibt es ein eigenes Programm (z. B. HB0042\_S1 und HB0042\_S2), mit Gegenspindel später ein gemeinsames.

Der erste Schritt ist immer der Programmkopf:

| Parameter | Bedeutung |
| --- | --- |
| Maßeinheit | mm |
| Nullpunktverschiebung | z. B. G54 |
| Rohteil | Zylinder oder Rohr, später Mehrkant (auch für die 2. Spannung; das Halbteil wählt man erst beim Spannen) |
| XA, XI | Außen- und Innendurchmesser des Rohteils |
| ZA, ZI | Aufmaß an der Planseite und Rohteilende |
| ZB | Bearbeitungsgrenze vor dem Futter |
| Rückzug | einfach, erweitert oder alle, mit den Rückzugsebenen XRA und ZRA |
| XT, ZT | Werkzeugwechselpunkt |
| SC | Sicherheitsabstand |
| S1 | Drehzahlgrenze für konstante Schnittgeschwindigkeit |

Das Programmende kann „Wiederholen“ auslösen; damit läuft im Stangenbetrieb Teil für Teil durch.

### 10.3 Arbeitsschritte (Zyklen)

| Menü | Arbeitsschritt | Wofür | Wichtige Parameter | Ab |
| --- | --- | --- | --- | --- |
| Drehen → Abspannen | Planen, Längsdrehen, außen oder innen | Planflächen und zylindrische Absätze schruppen oder schlichten, innen mit der Bohrstange in einer vorgebohrten Bohrung; Fasen/Radien an drei Stellen (Umschalten durch Klick auf Fase/Radius, 0 = keine) | Lage (außen/innen), Bearbeitung, Richtung, X0, Z0, X1, Z1, Zustellung, Aufmaß, drei Fasen-/Radiusstellen | T2, innen M7 |
| Drehen → Abstich | Abstechen | Teil abtrennen; X1, X2 und Z0 genügen, Z1 wird nicht eingegeben; zwei Fasen-/Radiusstellen. Üblich ist konstante vc (etwa 70 % der Drehwerte); ab dem Ø XR dreht die Spindel nur noch mit SR, damit sie zur Mitte hin nicht hochdreht und das Teil nicht weggeschleudert wird (Tutorial: vc 150, XR 3, SR 500). XR = 0 heißt keine Reduzierung. | X1, X2, Z0, XR, SR, Vorschub, Schnittgeschwindigkeit oder Drehzahl | M2 |
| Drehen → Einstich | Einstechen | Nut mit definierter Breite B; vier Fasen-/Radiusstellen. B darf nicht kleiner als die Schneidenbreite sein. | X1, X2, Z0, B, Vorschub, Schnittgeschwindigkeit oder Drehzahl | M2 |
| Drehen → Gewinde | Gewinde | metrische Längsgewinde außen und innen (Kegel- und Plangewinde später); nur feste Drehzahl | Steigung P, Nenn-Ø X0, Z0/Z1, Gewindetiefe H1, Zahl der Schnitte NR, Zustellung degressiv/linear, Leerschnitte NN | M7 |
| Drehen → Freistich | Freistich | DIN 509 Form E und F, Gewindefreistich DIN 76-A; Maße aus der Norm | Form, Ø X0, Planschulter Z0, bei DIN 76 die Steigung | M7 |
| Kontur drehen → Neue Kontur | Kontur | nur die Geometrie, eigener Satz ohne Werkzeug: Kegel, Radien, Absätze, Nuten; außen oder innen, ohne Hinterschnitt | Name (eindeutig, bis 12 Zeichen), Lage, Start X0/Z0, Elemente (Gerade mit Winkel A, Kreis konvex/konkav mit R), Fase/Radius als Übergang | M7, eigener Satz seit 07.12.2026 |
| Kontur drehen → Abspanen | Abspanen an der Kontur | schruppt achsparallel mit Aufmaß (dann ein Schnitt entlang der Kontur) oder schlichtet entlang der Kontur; außen mit dem Drehmeißel, innen mit der Bohrstange | Werkzeug, Bearbeitung, Rohteil-Ø XA, D, UX, UZ | M7 |
| Kontur drehen → Stechen | Stechen an der Kontur | Nuten mit schrägen Flanken oder Radien: schruppen sticht nebeneinander bis zur Kontur plus Aufmaß und fährt die Flanken mit Aufmaß nach, schlichten fährt die Kontur von beiden Seiten zum Grund; nur außen, der Stechmeißel darf nicht breiter sein als der Grund | Stechmeißel, Bearbeitung, XA, Tiefe je Stich D (0 = in einem Zug), UX, UZ | 07.12.2026 |
| Bohren | Bohren mittig (mit Anbohrer, Spiralbohrer oder Senker); Gewinde mittig (Gewindebohrer); später Zentrieren, Tieflochbohren, Reiben | Bohrungen, Fasen und Innengewinde bis M12 in der Drehachse | Bohren: Z0, Tiefe Z1 (Bezug Spitze oder Schaft) oder Fasen-Ø, Zustellung D, Entspänen oder Spanbruch. Gewinde mittig: Gewindebohrer, S, P, Z0, Z1 (Ende des vollen Gewindes) | M7 bis Kapitel 2 |
| Fräsen | Tasche, Zapfen, Mehrkant, Nut, Gravur, Konturfräsen | Fräsen mit angetriebenen Werkzeugen | Lage, Maße, Zustellung, Gleich- oder Gegenlauf | Kapitel 4 |
| Simulation | Programm prüfen (auch vor der Maschine erreichbar) | Werkzeugbahn und Spannmittel vor dem Fertigen kontrollieren | Aufspannung, Werkzeug, Schnittdaten | T2 |
| Diverses | Unterprogramm, Wiederholen, Gegenspindel, Stangenvorschub | Ablauf und Automation | je Funktion | Kapitel 3 und 4 |

Die noch nicht freigeschalteten Haupt- und Untergruppen sind deaktiviert dargestellt. Eine Bearbeitung, die hinter die im Programmkopf gesetzte Z-Bearbeitungsgrenze ZB reicht, wird als Fehler gemeldet.

Namen und Parameter orientieren sich an Lehrunterlagen zu ShopTurn ([Siemens SCE: ShopTurn-Grundlagen](https://www.automation.siemens.com/sce-static/learning-training-documents/additional/cnc/sce-700-020-cnc-shopturn-basics-r1508-de.pdf), [Siemens: Stechen und Stechdrehen](https://static.dc.siemens.com/cnc4you/tips-n-tricks/SINUMERIK-live/sinumerik-live-stechdrehen-laengsdrehen-cnc4you-de.pdf), [Nachwuchsstiftung: ShopTurn-Handbuch, Leseprobe](https://shop.nachwuchsstiftung-maschinenbau.de/media/pdf/65/17/25/978_3_942817_63_9_SIN_Operate_ShopTurn_Hand_Lese.pdf)). Ohne angetriebene Werkzeuge bohrt die Startmaschine nur in der Drehmitte; außermittige Bohrungen brauchen C-Achse und angetriebene Werkzeuge.

**Innendrehen:** Im Abspanzyklus wählt ein Dropdown die Lage außen oder innen. Innen ist X0 der Ø der vorhandenen Bohrung und X1 der größere Fertig-Ø; Kante 1 liegt an der Bohrungsöffnung (X1/Z0), Kante 2 in der Innenecke am Absatz, Kante 3 am Übergang zur kleineren Bohrung (X0/Z1). Längs schneidet in Z in die Bohrung hinein, plan radial von der Bohrung nach außen. Maske, Hilfebild und Vorschau zeigen die Bohrung im Schnitt. Gedreht wird mit einer Bohrstange (Schneidenlage 2, WSP 55°): Sie passt erst ab einer Mindestbohrung (Ø 8 ab Ø 10, Ø 12 ab Ø 16), reicht so tief, wie sie ausgespannt ist, und läuft ruhig bis etwa 3 × Schaft-Ø. Ohne Vorbohrung stößt der Schaft an, zu kurz ausgespannt der Halter. Der Verschleiß macht innen die Bohrung kleiner; vermessen wird X am unteren Knopf des Messtasters. Die Backen spannen außen, innen darf man auch hinter ZB drehen.

**Bohren mittig:** Der Bohrer fährt vom Sicherheitsabstand vor Z0 im Vorschub bis zur Endtiefe. Z1 gilt für die Spitze oder für den Schaft (bis Z1 voller Ø, die Spitze fährt um die Kegelhöhe tiefer). Beim Anbohrer und Senker kann man statt der Tiefe den Fasen-Ø an der Planfläche eingeben; die Steuerung rechnet die Tiefe aus dem Spitzenwinkel. Mit der Zustellung D bohrt der Zyklus in gleich großen Stücken und fährt dazwischen ganz heraus (Entspänen) oder nur 1 mm zurück (Spanbruch). Ohne Innenkühlung kommen die Späne nur bis etwa 3 × Ø am Stück heraus: Die Programmprüfung warnt, in Simulation und Maschine verklemmen sie sonst und der Bohrer bricht. Spanbruch bricht die Späne nur, aus dem Loch holt sie erst das Entspänen. vc gilt am Werkzeug-Ø, die Drehzahl bleibt beim Bohren fest; die Schnittleistung ist Pc = f · vc · D · kc / 240000.

**Fasen und Radien:** Sie gehören zum Zyklus und entstehen beim Schlichten wie beim Schruppen (dort mit Aufmaß). Sie gehen vom programmierten Durchmesser aus: beim Planen Ecke 3 an X0/Z1, beim Stechen an X1. Liegt die Fase dadurch neben dem Werkstück oder gibt es die Ecke nicht, warnt die Programmprüfung und nennt den richtigen Wert. Der Abstecher fährt ab dem Sicherheitsabstand im Vorschub an, ein paar Hundertstel Übermaß sind kein Crash.

### 10.4 Technologie und Lernmechaniken

Die Technologiedaten entscheiden über Zeit, Verschleiß und Qualität; das Spiel rechnet mit echten Formeln und zeigt die Folgen sofort.

Drehzahl aus der Schnittgeschwindigkeit:

```latex
n = \frac{v_c \cdot 1000}{\pi \cdot d}
```

Bei vc = 200 m/min an Ø 20 mm ergibt das etwa 3.183 1/min. Beim Plandrehen zur Mitte wächst n immer weiter; deshalb braucht konstante Schnittgeschwindigkeit eine Drehzahlgrenze (S1).

Theoretische Rautiefe:

```latex
R_t \approx \frac{f^2}{8 \cdot r_\varepsilon} \cdot 1000
```

Rt in µm, f in mm/U, rε (Eckenradius) in mm. Mit f = 0,1 mm/U und rε = 0,4 mm ergibt das etwa 3,1 µm; doppelter Vorschub vervierfacht die Rautiefe.

Hauptzeit je Schnitt:

```latex
t_h = \frac{L}{n \cdot f}
```

th in min, L Vorschubweg in mm. Mit L = 50 mm, n = 2.000 1/min und f = 0,25 mm/U dauert ein Schnitt 0,1 min, also 6 s.

Mittenrauwert im Spiel: Ra ≈ Rt / 4, mal Faktoren für Werkstoff, zu kleine Schnittgeschwindigkeit (bis 2,5), Verschleiß (bis 1,8), Kühlung und Ausspannung über 3 × Ø. Mit f = 0,1 mm/U und rε = 0,4 mm ergibt das etwa Ra 0,8; die Maschine schafft höchstens Ra 0,3. Unbearbeitetes Material hat Ra 12,5.

Folgen im Spiel:

- **Spanform:** Falscher Spanformer oder zu kleiner Vorschub erzeugt Wirrspäne, die sich ums Teil wickeln; du musst sie von Hand entfernen, sonst gibt es Kratzer.
- **Rattern:** Zu große Auskraglänge oder Schnitttiefe hinterlässt sicht- und hörbare Ratterspuren; die Oberfläche fällt durch.
- **Schneidenradiuskorrektur:** Ohne Korrektur werden Fasen und Radien verzerrt; die Messung zeigt die Abweichung.
- **Aufbauschneide:** Zu kleine Schnittgeschwindigkeit in Alu und Stahl verschlechtert die Oberfläche.
- **Kühlschmierstoff:** wirkt auf Standzeit, Oberfläche und Spänefarbe; Titan ohne Kühlung zerstört die Schneide.
- **Durchmesserprogrammierung:** X-Werte sind Durchmesser; der Radius-Denkfehler ist der Klassiker im Tutorial.

### 10.5 G-Code-Ansicht (optional)

- Ein Schalter zeigt den Arbeitsplan als vereinfachten DIN/ISO-Code (G0, G1, G2/G3, G95/G96, M3/M4).
- Für Profis später: kleine G-Code-Rätsel und ein freier DIN-Editor als Herausforderung.

## 11. Einrichten, Einfahren & Messen

Vor jedem neuen Teil richtest du die Maschine ein; ein sauber eingefahrenes und gemessenes Erstteil entscheidet, ob die Serie gelingt.

### Einrichtablauf

1. JOG drücken: Man steht vor der Maschine (von Hand bedienen geht auch ohne Programm; Einschalten und Referenzpunkt kommen später).
2. Spannmittel wählen: harte Backen fürs Rohteil, weiche Backen für die zweite Aufspannung (müssen erst ausgedreht werden), Spannzange für kleine Durchmesser. Spanndruck einstellen: Zu niedrig, und das Teil rutscht oder fliegt heraus; zu hoch, und dünne Rohre werden unrund.
3. Rohteil spannen: Tür auf, Futter anklicken und das Material mit einem Schieber bis zur gewünschten Ausspannlänge bewegen. Stangenmaterial liegt in der Spindel und schaut etwas heraus. Gesägte Stücke und Halbteile werden nur eingelegt, ohne Ausspannlänge: Sie liegen hinten am Anschlag im Spindelrohr an, der einmal auf die Länge aus dem Programm gestellt wird. Als Hilfe steht die Länge aus dem Programm dabei (Bearbeitungsmaß ZB plus Planaufmaß ZA). Faustregel ohne Reitstock: höchstens 3 × Durchmesser.
   Zur Auswahl steht nur, was für den Auftrag daliegt: Stange (lang genug für mehrere Teile), gesägtes Stück, und Halbteile erst, wenn welche aus der 1. Spannung da sind. Ein gewähltes Halbteil zeigt gleich seine wirkliche Form.
4. Werkzeuge in den Revolver setzen und in der Werkzeugliste anlegen.
5. Werkzeuge vermessen: mit dem ausklappenden Messtaster, einem Würfel mit drei Knöpfen (oben X außen, rechts Z, unten X für Innenwerkzeuge). Man stellt die Schneide von Hand vor den Knopf (höchstens 2 mm neben der Mitte und 15 mm entfernt), wählt die Achse und drückt NC-Start: Die Maschine fährt mit Messvorschub dagegen, misst und hebt ab. Ohne gewählte Achse sind alle noch fehlenden Knöpfe leicht markiert und mit X bzw. Z beschriftet, mit gewählter Achse zeigt ein kräftiger Pfeil den Knopf; in der Nahansicht ist nur das Werkzeug am Taster zu sehen. Ein kleiner Pfeil zeigt den Knopf, die Steuerung und Heinz sagen, ob die Schneide richtig steht. Von Hand lässt sich der Taster nicht berühren, im Eilgang wird er beschädigt. Bohrwerkzeuge (Anbohrer, Spiralbohrer, Senker) sitzen axial in einer Spannzange in der Drehmitte: Länge X ist 0, vermessen wird nur Z am Knopf rechts; ihre Ausspannung liegt fest. Nach einem Plattenwechsel oder Crash neu vermessen. Ungemessene Werkzeuge liegen zufällig um 0,2 bis 1,5 mm daneben.
6. Werkstück-Nullpunkt setzen: bei der Stange mit **Auto** (Backenvorderkante plus Bearbeitungsmaß ZB). Bei der zweiten Seite oder einem gesägten Stück **manuell**: Werkzeug und Drehzahl wählen, mit dem Handrad an die Planfläche kratzen und das Aufmaß eingeben (steht noch 0,2 mm, dann 0,2). In der Serie gilt der Nullpunkt weiter, weil das nächste Teil am selben Anschlag sitzt. Einmal für ein Programm gesetzt, gilt er auch später als gesetzt (wird gespeichert). Passt die Spannung vielleicht nicht mehr (anders ausgespannt, ZB geändert), kommt nur ein Hinweis, der den Start nicht aufhält. Hat ein anderes Programm dieselbe Verschiebung überschrieben, warnt NC-Start einmal. Im Tutorial gilt immer G54: Nach dem Umspannen wird der Nullpunkt neu gesetzt. Mehrere Nullpunktverschiebungen (G55 …) kommen erst in einem späteren Fortgeschrittenen-Tutorial.
7. Programm wählen und simulieren.
8. Einfahren: AUTO, Einzelsatz an, Vorschubregler herunter. Vor dem ersten Schnitt jedes Werkzeugs hält die Maschine am **Prüfpunkt**. Zum Nachmessen: NC-Stopp (hält auch die Spindel an), Tür auf, Lineal mit der Maus ans Teil halten; Soll (Steuerung) und Ist (Lineal) stehen nebeneinander; dann Tür zu und NC-Start oder Reset. 1S schaltet den Einzelsatz ein, erst dann gibt es die Tasten Halt 1 (nach jedem Satz) und Halt 2 (nach jedem Zyklus).
9. Nach dem Abstechen fällt das Teil in die Späne; kurz vor der Mitte bricht es ab und behält einen kleinen Butzen. Der zählt nicht zur Länge, muss am fertigen Teil aber weg: Meist ist darum eine zweite Aufspannung nötig, in der die Rückseite geplant und gefast wird (bei T2 darf er bleiben). Die Kontur am Stangenende bleibt erhalten und ist beim nächsten Teil wieder zu sehen. Ein nicht abgestochenes Teil lässt sich nur herausziehen, wenn dahinter höchstens 6 mm oder der halbe Durchmesser Stange steckt. Sonst ergänzt man den Abstich und lässt das Programm noch einmal laufen, oder man sägt es ab (10 min). Tür öffnen, der Zeiger wird zur Hand, Teil herausnehmen, am Messplatz messen und entscheiden (verwenden oder Ausschuss).
10. Mit dem ersten verwendeten Teil ist das Programm freigegeben. In der Serie läuft es ohne Halt durch; ohne Automation wird jedes Teil von Hand herausgenommen und neu gespannt. Gespannt wird direkt nach dem Herausnehmen, gemessen (freiwillig) auch, während das nächste Teil läuft.

Zwei Welten: Die Simulation kennt nur, was die Steuerung glaubt (Werkzeuglängen, Nullpunkt). An der Maschine zählt, was wirklich stimmt. Darum findet erst das Einfahren falsche Längen und Nullpunkte.

**Späne und Funken:** Späne haben die Farbe des Werkstoffs. Über der Grenze von Schnittgeschwindigkeit, Vorschub, Schnitttiefe oder Spindelleistung werden sie zu Funken, der Verschleiß steigt stark; ab 160 % bricht die Schneide. Jede Überlast nennt Zyklus, Werkzeug, Wert und Grenze; kurze Berührungen an einer Schulter zählen nicht.

**Zeit und Geld:** Beim Überlegen steht die Uhr. Handlungen kosten feste Zeit (Startwerte: spannen 5, Werkzeug vermessen 4, Nullpunkt 1 bis 3, entnehmen 1 min, je Maß 0,5 min), dazu die echte Laufzeit und 10 s je Halt. Nach einem Crash muss nur das Werkzeug neu vermessen werden, mit dem es passiert ist; erst wenn Futter und Revolver beschädigt sind, alle. Bohrer und Bohrstangen brechen im Eilgang selbst, statt den Revolver zu verstellen. Geld kosten nur Schäden: Platte und Halter sind kaputt und müssen nachgekauft werden (Platte etwa 15 €, Werkzeug etwa 100 €), Revolver 350 € und 1 Arbeitstag, Futter 700 € und 2–3 Tage; bis 30 % Vorschub eine Stufe milder. Zeit und Schäden werden sofort auf Uhr und Konto gebucht; das Rüstprotokoll listet sie auf.

### Messen & Qualität

| Messmittel | Auflösung | Geeignet für | Preis (Startwert) |
| --- | --- | --- | --- |
| Messschieber | 0,02 mm (digital 0,01 mm) | Allgemeintoleranzen, ±0,1 mm | Start |
| Bügelmessschraube 0–25 und 25–50 mm | 0,01 mm (fein 0,001 mm) | Passungen IT7 bis IT9 | 90 € |
| Innenmessschraube | 0,01 mm | Bohrungen bis H7 | 250 € |
| Grenzlehrdorn, Grenzrachenlehre | Gut/Ausschuss | schnelle Serienprüfung | 60 € je Maß |
| Gewindelehrdorn, Gewindelehrring | Gut/Ausschuss | Gewinde | 80 € |
| Koordinatenmessmaschine | 0,001 mm | Prüfprotokolle, Zertifikate | 60.000 € |

- **Messen als Minispiel:** Das Teil liegt am Messplatz. Jedes Merkmal hat eine Nummer; ein Klick auf Nummer, Merkmal oder Protokollzeile oder „Nächstes Maß“ setzt den Messschieber an und zeigt, ob das Maß in der Toleranz liegt. Nonius-Training später.
- **Messunsicherheit:** Das Messmittel muss deutlich genauer sein als die Toleranz (Faustregel: höchstens ein Zehntel davon). Wer eine h7-Passung mit dem Messschieber prüft, trifft Fehlentscheidungen.
- **Oberflächen** (Mantel- und Planflächen) erfasst der Messplatz automatisch, ohne eigene Messung; sie stehen mit Soll und Ist im Protokoll. Ob ein Teil gut ist, hängt nur an Maßen und Oberflächen, nicht daran, wie es entstanden ist.
- **Absätze und Einstiche:** Ein Klick auf eine Schulter misst die Absatzlänge, ein Klick in den Einstich Breite oder Grund-Ø. Seite 2 wird in der Lage der Zeichnung gemessen.
- **Eine, zwei oder mehr Spannungen:** Programme wissen davon nichts. Nach dem Messen schlägt Heinz anhand der Form vor (Butzen, Längenaufmaß, fehlende Merkmale hinten, raue Rückseite), ob das Teil fertig ist oder noch eine Spannung braucht. Entschieden wird frei: „komplett fertig“ zählt es zum Auftrag (dann gilt die ganze Zeichnung), „Neu spannen, umdrehen“ legt es mit der Rückseite vorn bereit, „Neu spannen, gleiche Seite“ mit derselben Seite vorn (anders spannen, etwa kürzer). Das geht nach jeder Spannung, also auch in eine 3. Das Teil merkt sich Lage und Zahl der Spannungen; gemessen wird immer in der Lage der Zeichnung, und die Simulation rechnet mit dem weggelegten Teil. Das Programm für die nächste Spannung wählt man selbst.
- **Aufmaß für die 2. Spannung:** Nach der ersten ist das Teil um das Aufmaß länger. Das Protokoll weist es eigens aus (Zwischenmaß, Fertigmaß, gemessenes Aufmaß); der gemessene Wert erscheint beim Ankratzen. Zu kurz ist ein Teil hier erst, wenn es auch als fertiges Teil zu kurz wäre; wenig oder kein Aufmaß ist nur ein gelber Hinweis. Die Steuerung kennt das Halbteil nicht: Im Programmkopf steht auch für Seite 2 ein Zylinder oder Rohr, damit rechnen Simulation und Sollwerte. An der Maschine zählt das wirkliche Teil; der Nullpunkt entscheidet, wie viel abgeplant wird.
- **Form:** Neben den Prüfmaßen wird die ganze Kontur mit der Zeichnung verglichen. Fehlt irgendwo mehr als 0,45 mm am Radius oder steht am fertigen Teil zu viel, ist es Ausschuss, und Heinz nennt die Stelle.
- **Prüfprotokoll:** Ist-Werte je gemessenem Merkmal mit Ampel. Man darf auch ungemessen bestätigen; schlechte Teile, die so durchrutschen, führen später zu Qualitätsmeldungen.
- **Übermaß** lässt sich nacharbeiten (Schlichtschnitt wiederholen), **Untermaß** ist Ausschuss.
- **Serie:** Prüfplan (jedes n-te Teil), später eine Regelkarte, die den Maßverlauf durch Werkzeugverschleiß zeigt.

**Verschleißkorrektur, Beispiel:** Soll Ø 20 h7 (19,979–20,000 mm), gemessen Ø 20,040 mm. Ziel ist die Toleranzmitte 19,990 mm, also trägst du ΔX = −0,05 mm (Durchmesserwert) ein.

### Crash & Fehler

| Fehler | Typische Ursache | Folge (Startwerte) |
| --- | --- | --- |
| Eilgang ins Material | falscher Nullpunkt, falsche Werkzeuglänge, Startpunkt im Rohteil | Werkzeugbruch, Revolver verstellt, 1–3 Tage Reparatur |
| Kollision mit dem Futter | ZB zu knapp, Ausspannlänge zu kurz | schwerer Schaden an Futter und Revolver |
| Werkzeugbruch | zu viel Schnitttiefe oder Vorschub, verschlissene Schneide | Werkzeug verloren, Teil Ausschuss |
| Teil fliegt aus dem Futter | Spanndruck zu niedrig, Spannlänge zu kurz | Schaden an der Tür, Sicherheitswarnung |
| Spindel überlastet | Schnittleistung über Maschinenleistung | Stillstand, Rattern |
|  |  |  |

- Die Simulation färbt Kollisionen rot und listet Warnungen, bevor du startest.
- Beim Einfahren kannst du jederzeit NC-Stopp drücken; ein knapp verhinderter Crash bringt einen Lernerfolg statt einer Strafe.
- Nach einem Crash zeigt Meister Heinz den Satz, der ihn ausgelöst hat, und erklärt den Fehler.
- Im Lernmodus machen drei „Zeitreisen“ pro Kapitel einen Crash rückgängig.

## 12. Serienfertigung & Automatisierung

Anfangs stehst du bei jedem Teil an der Maschine; mit Automation, Personal und weiteren Maschinen läuft die Fertigung zunehmend ohne dich, das Programmieren aber nie.

### Von Hand fertigen (Start)

- Pro Teil: Rohteil spannen, NC-Start, warten, Tür öffnen, Teil entnehmen, auf weiche Backen umspannen, Seite 2 starten, entnehmen, entgraten, ablegen.
- Deine Spielfigur läuft dafür zur Maschine; Umspannen ist ein kurzes Timing-Minispiel (im Komfortmodus abschaltbar).
- Jede Maschine hat eine Signalleuchte: Grün = läuft, Gelb = wartet auf dich, Rot = Störung.
- Die Statistik stellt Maschinenzeit und Bedienzeit gegenüber; so siehst du, wann sich Automation lohnt.

### Automation

| Ausbau | Wirkung | Voraussetzung | Preis (Startwert) |
| --- | --- | --- | --- |
| Späneförderer | Späne musst du nicht mehr von Hand entfernen | Maschine ab TC 250 | 6.000 € |
| Teilefänger | fängt abgestochene Teile auf | Abstich | 3.000 € |
| Stangenlader | schiebt Stangen automatisch nach, Seite 1 läuft mannlos | Stangenschnittstelle, Spannzange | 25.000 € |
| Werkzeugmessarm | vermisst Werkzeuge per Knopfdruck | Maschine ab TC 250 | 8.000 € |
| Schwesterwerkzeuge | wechselt bei Standzeitende auf ein gleiches Werkzeug | freie Revolverplätze | 2.000 € (Softwareoption) |
| Messsteuerung | misst im Prozess und korrigiert Verschleiß automatisch | Messtaster | 15.000 € |
| Beladeroboter mit Wendestation | belädt Futterteile und wendet sie für Seite 2 | Roboterzelle, Platz | 90.000 € |
| Doppelspindel-Maschine | Komplettbearbeitung mit automatischer Übergabe | Kauf der Duplex TT 65 | siehe Abschnitt 9 |

### Mitarbeiter

| Rolle | Aufgaben | Lohn (Startwert) |
| --- | --- | --- |
| Maschinenbediener | beladen, umspannen, entgraten, Platten wechseln | 22 €/h |
| Einrichter | rüstet die Maschine nach deinem Programm und vermisst Werkzeuge | 28 €/h |
| Prüfer | misst, schreibt Prüfprotokolle, führt den Prüfplan | 26 €/h |
| Lagerist | sägt Material, lagert ein, versendet | 19 €/h |
| Azubi | lernt mit, ist günstig, macht Fehler | 6 €/h |
| Vertrieb | bringt bessere Aufträge, verhandelt Preise | 30 €/h |

- Jeder Mitarbeiter hat Tempo, Sorgfalt, Erfahrung und Motivation; Motivation hängt an Lohn, Pausenraum, Kaffeemaschine und Überstunden.
- Schichtbetrieb mit 1, 2 oder 3 Schichten; nachts mannlos nur mit Späneförderer plus Stangenlader oder Roboter („Geisterschicht“).
- Mitarbeiter fahren nur freigegebene Programme aus deiner Programmbibliothek und schreiben nie neue (Design-Säule 2).

### Mehrere Maschinen

Ab Kapitel 2 stehen mehrere Maschinen in der Halle, und jede braucht ihr eigenes eingerichtetes Programm. Eine Plantafel im Büro verteilt Aufträge auf die Maschinen und zeigt, wann jede wieder frei ist.

## 13. Werkstatt-Aufbau

Die Werkstatt baust du auf einem Kachelraster aus; kurze Wege und eine kluge Anordnung sparen jeden Spieltag Zeit.

| Ausbaustufe | Fläche in Kacheln | Platz für | Kosten (Startwert) |
| --- | --- | --- | --- |
| Garage | 10 × 8 | 1 Maschine, Materiallager, Werkbank, Werkzeugwagen, Büroecke, Versandtisch | Start |
| Kleine Halle | 24 × 16 | 3 Maschinen, Büro, Messplatz | 30.000 € |
| Große Halle | 40 × 24 | 8 Maschinen, Messraum, Pausenraum | 120.000 € |
| Gewerbepark | 2 Hallen und Hof | 15 und mehr Maschinen, Roboterzellen | 400.000 € |

### Objekte

- **Fertigung:** Maschinen, Bandsäge, Entgratplatz, Teilewäsche.
- **Lager und Logistik:** Stangenregal, Werkzeugschrank, Verpackungs- und Versandtisch, Spänecontainer.
- **Qualität:** Messtisch, später klimatisierter Messraum mit Koordinatenmessmaschine.
- **Personal:** Büro mit PC, Pausenraum, Kaffeemaschine, Umkleide.
- **Technik:** Kompressor, Stromverteiler, Kühlschmierstoff-Station.
- **Deko:** Pflanzen, Poster, Kaffeemaschine, Radio (spielt die Spielmusik), Span, die Werkstattkatze (streunt herum und lässt sich streicheln).

### Bau-Modus

- Platzieren, drehen, verschieben und verkaufen auf einem einblendbaren Raster.
- Laufwege müssen frei bleiben; Mitarbeiter suchen sich den kürzesten Weg.
- Späne und Kühlschmierstoff-Pfützen machen Wege rutschig und senken die Motivation; ein Besen hilft, später ein Reinigungsroboter.

## 14. Wirtschaft & Fortschritt

Geld, Marktstellung und Wissen sind die drei Fortschrittswährungen: Geld kauft Ausstattung, eine bessere Marktstellung bringt bessere Kunden, Wissen schaltet neue Zyklen frei.

### Geld

- **Einnahmen:** Aufträge, Eilzuschläge, Schrottverkauf von Spänen, Verkauf gebrauchter Maschinen.
- **Ausgaben:** Material, Wendeschneidplatten, Strom, Miete, Löhne, Wartung, Reparaturen, Kreditzinsen.
- **Finanzierung:** Kredit bei der Hausbank oder Leasing für teure Maschinen.

### Kalkulation

Ob sich ein Auftrag lohnt, zeigt die Stückkostenrechnung; die Rüstzeit verteilt sich auf die Menge, darum werden große Serien pro Stück billiger.

```latex
K_{Stk} = K_{Mat} + \left( \frac{t_r}{m} + t_e \right) \cdot k_M + K_{Wz}
```

K\_Mat = Materialkosten je Stück, t\_r = Rüstzeit in min, m = Menge, t\_e = Stückzeit in min, k\_M = Maschinenstundensatz in €/min, K\_Wz = Werkzeugkosten je Stück.

Beispiel: 2,50 € Material, 60 min Rüsten, 20 Stück, 4 min Stückzeit, 60 €/h (1 €/min) und 0,40 € Werkzeug ergeben 9,90 € pro Stück. Bei 200 Stück sinken die Kosten auf 7,20 €.

Ab Kapitel 1 rechnet ein Kalkulations-Assistent im Büro vor; ab Kapitel 3 schreibst du Angebote selbst.

### Marktstellung und Zertifikate

- Die Marktstellung hat Stufen mit Namen: Neu am Markt (0), Geheimtipp im Ort (0,4), Zuverlässige Werkstatt (1), Gefragter Zulieferer (2), In der Region bekannt (3,5), Etablierter Fertiger (5), Überregional gefragt (6,5), Geschätzter Spezialist (8), Renommiertes Unternehmen (9,5). Gezeigt werden Stufe und Fortschrittsbalken, die Punkte (0 bis 10) rechnet das Spiel im Hintergrund.
- Sie steigt mit pünktlichen, fehlerfreien Lieferungen und sinkt durch Verspätung und Reklamation; zusätzlich gibt es eine Beziehung je Kunde.
- Startwerte je Lieferung: alles gut und pünktlich +0,2, alles gut, aber zu spät −0,2, mit schlechten Teilen −0,1 und bis zu −0,4 je nach Anteil (bei Verspätung weitere −0,2). Zehn saubere Aufträge ergeben also 2 Punkte.
- Erreichen die Punkte die Schwelle eines neuen Kunden, meldet der sich an einem der nächsten Morgen als Erster. Fallen sie wieder darunter, fragt er nicht mehr an.
- Zertifikate öffnen neue Branchen: ISO 9001 (Messraum, Prüfer, Prüfprotokolle), ISO 13485 (Medizintechnik), EN 9100 (Luftfahrt). Jedes Zertifikat endet mit einem Audit-Event.

### Kapitel

| Kapitel | Titel | Schwerpunkt | Abschlussziel |
| --- | --- | --- | --- |
| 0 | Die alte Garage | Tutorial T1–T6 | Spanführerschein |
| 1 | Erste Kunden | Einzelteile, Kontur, Bohren, Einstich, Freistich, Gewinde | 10 Aufträge, Gefragter Zulieferer |
| 2 | Wachsen | Kredit, eigene Halle, zweite Maschine, Stangenlader, Teilefänger, erste Serie | erste Serie (250 Distanzhülsen) geliefert |
| 3 | Serienfertigung | Abstich, Stangenlader, Teilefänger, Schichtbetrieb, Angebote | erster Rahmenvertrag |
| 4 | Komplettbearbeitung | angetriebene Werkzeuge, C- und Y-Achse, Fräszyklen, Doppelspindel | Hydraulik-Nippel in Serie |
| 5 | Präzision | Titan, enge Toleranzen, Messraum, Zertifikate | ISO 13485 oder EN 9100 |
| Frei | Endlosspiel | Sandbox, Rahmenverträge, Firmenwert | eigener Highscore |

### Wissen und Erfolge

- **Wissenskarten:** Beim ersten Kontakt mit einem Begriff oder Zyklus wird ein Lexikoneintrag frei; manche Zyklen brauchen vorher eine bestandene Wissensfrage.
- **Erfolge**, zum Beispiel: „Erster Span“, „Crashtest“ (erster Crash), „Nullfehler“ (100 Teile ohne Ausschuss), „Geisterschicht“ (erste mannlose Nacht), „Spanbrecher“ (perfekte Spanform), „Messkünstler“ (h6 mit der Messschraube getroffen).

## 15. Lernsystem & Schwierigkeitsgrade

Das Spiel bringt dir CNC-Wissen in kleinen Schritten bei, und du wählst, wie streng es Fehler bestraft.

### Lernreihenfolge

1. Koordinatensystem, Nullpunkte und Durchmesserprogrammierung
2. Gerade und Kreis
3. Abspanen
4. Kontur und Konturrechner
5. Bohren in der Drehmitte
6. Einstich und Freistich
7. Gewinde
8. Abstich und Stangenbetrieb
9. Fräsen mit C- und Y-Achse
10. Gegenspindel und Komplettbearbeitung

### Hilfen

- **Meister Heinz:** Sprechblasen mit höchstens drei Sätzen; im Lernmodus kommt nach 60 Sekunden Stillstand ein Tipp.
- **CNC-Lexikon** im Pausenmenü: Begriffe, Formeln und Zyklen mit Hilfebildern; Einträge schalten sich beim ersten Kontakt frei.
- **Hilfebild** in jeder Zyklusmaske.
- **Fehleranalyse** nach jedem Crash und jedem Ausschussteil.
- **Werkzeugschein:** optionale Wissensfragen (Multiple Choice) vor neuen Zyklen; wer besteht, bekommt Rabatt im Shop.

### Schwierigkeitsgrade

| Einstellung | Lernmodus | Standard | Meister |
| --- | --- | --- | --- |
| Tipps | ausführlich und automatisch | auf Anfrage | aus |
| Toleranzen | doppelt so großzügig | wie Zeichnung | wie Zeichnung |
| Crash | 3 Zeitreisen je Kapitel, halbe Kosten | volle Kosten | volle Kosten, längere Ausfälle |
| Zeit im Editor | steht | steht | läuft weiter |
| Messen | digitale Anzeige | Skala ablesen | Skala mit stärkerer Streuung |
| Speichern | jederzeit | jederzeit | nur Autosave am Tagesende |

Stand M5: Der Schwierigkeitsgrad steuert Schadenskosten, Ausfallzeit, Zeitreisen, Tipps und (Meister) das Speichern. Toleranzen, Zeit im Editor und Messen folgen später.

Das Spiel ersetzt keine Ausbildung und keine Unterweisung an echten Maschinen; es soll Lust darauf machen und das Verständnis vertiefen.

## 16. Grafik & Art Direction

Das Spiel sieht aus wie ein warmes Pixel-Art-Indiegame, und jede Grafik entsteht im Code, ohne Bilddateien.

### Stil

- **Vorbilder:** Stardew Valley für Draufsicht, warme Farben und Gemütlichkeit; RollerCoaster Tycoon für die wuselige Detailsimulation.
- **Perspektive:** Werkstatt in Draufsicht mit leichter 3/4-Neigung. Ein Isometrie-Raster ist bewusst nicht geplant, weil es im Code schwerer sauber zu zeichnen ist.
- **Auflösung:** interne Bildgröße 640 × 360 Pixel (16:9), so weit hochskaliert, dass das Bild das Fenster an zwei Rändern ganz ausfüllt, ohne Weichzeichnen. Das Seitenverhältnis bleibt immer gleich.
- **Raster:** Kacheln 16 × 16 Pixel, Figuren 16 × 32 Pixel.
- **Palette:** etwa 32 Farben: warmes Holz, Beton, Maschinengrün und -grau, Warngelb, Kühlmittel-Türkis. Späne haben die Farbe ihres Werkstoffs (Stahl silbrig-blau, Messing gold, Alu hell, Titan mit Anlauffarben).

### Ansichten

| Ansicht | Darstellung | Besonderheiten |
| --- | --- | --- |
| Werkstatt | Draufsicht mit Spielfigur, Maschinen, Mitarbeitern | Tag-Nacht-Licht durch die Fenster, Staub im Lichtstrahl, Signalleuchten |
| Maschinenraum | große Seitenansicht in die Maschine | Futter, Werkstück, Revolver, Kühlmittelstrahl; Späne als Partikel; das Werkstück wird live abgetragen |
| Steuerung | Pixel-Bedienfeld der fiktiven Steuerung | gut lesbare Pixelschrift, Softkeys, Drehschalter, Handrad |
| Zeichnung | technische Zeichnung im Papier-Look | saubere Vektorlinien statt Pixel, weil Maße lesbar bleiben müssen |
| Menüs | animierte Werkstattszene im Hintergrund | Titel als Pixel-Schriftzug |
|  |  |  |

### Erzeugung im Code

- Sprites sind kleine Pixelraster mit Farbpalette im Quellcode; beim Start erzeugt das Spiel daraus Texturen.
- Animationen: Laufzyklen (4 Richtungen × 4 Bilder), Bewegungsunschärfe der Spindel, blinkende Signalleuchten.
- Licht, Partikel (Späne, Funken, Kühlmittel, Rauch) und Bildschirmwackeln beim Crash entstehen per Code.
- Simulation und Zeichnung sind Vektorgrafik, berechnet aus den Bauteildaten.
- Lesbarkeit geht vor Stil: Zahlen und Maße sind nie kleiner als 8 Pixel Schrifthöhe (intern). Beschriftungen nutzen eine technische Normschrift vom Rechner (DIN-Art, mit Ersatzschriften), Zahlen eine Festbreitenschrift; Tasten sehen aus wie echte Tastenkappen.

## 17. Sound & Musik

Sounds und Musik erzeugt das Spiel live über die Web-Audio-Schnittstelle des Browsers, also ebenfalls ohne Audiodateien.

### Geräusche

| Ereignis | Klang und was er verrät |
| --- | --- |
| Spindel läuft hoch | ansteigender Motorton; die Tonhöhe folgt der Drehzahl, beim Plandrehen mit konstantem vc steigt sie zur Mitte hin |
| Schnitt | gefiltertes Rauschen; die Lautstärke folgt der Belastung, Alu klingt hell, Stahl rau, Edelstahl kreischend |
| Rattern | brummendes Wummern als Warnsignal für eine schlechte Oberfläche |
| Spanbruch | feines Knistern bei richtigem Spanformer |
| Revolver schaltet | mechanisches Klack-Klack |
| Eilgang | Surren der Servomotoren; Tonhöhe und Lautstärke folgen der Geschwindigkeit |
| Kühlmittel | Plätschern; ein fast leerer Tank blubbert nur noch |
| Verschleiß | stumpfe Platten pfeifen und zischen |
| Überlast | prasselnde Funken, der Motor brummt tiefer |
| Maschinenzustand | vernachlässigte Lager knacken und rumpeln |
| Futter spannt | hydraulisches Zischen |
| Alarm und Crash | Piepen, Metallknall, kurzer Moment Stille |
| Oberfläche | Softkey-Klick, Kasse bei Lieferung, E-Mail-Ton oder Telefon bei neuem Auftrag |

**Dynamisch:** Dauergeräusche werden laufend aus den echten Werten der Maschine nachgestellt (Drehzahl, vc, Schnitttiefe, Vorschub, Schnittleistung, Verschleiß, Ausspannung, Werkstoff, Verfahrgeschwindigkeit, Füllstand, Zustand). Im Zeitraffer bleibt die Tonhöhe echt. Spindelhochlauf und -auslauf gibt es nur im Ton; Anzeige und Zeiten ändern sich nicht. Spanformer gibt es noch nicht, das Knistern hängt an Werkstoff, Vorschub und Schnitttiefe.

**Erweitern:** Jedes Geräusch ist ein Dateneintrag. Neue Maschinen, Zyklen, Werkzeugarten und Werkstoffe bekommen ein Klangprofil in `src/data/soundProfiles.ts`: Schichten, deren Lautstärke, Tonhöhe und Filter über Kennlinien an den Werten aus `src/audio/soundInputs.ts` hängen. Was fehlt, klingt neutral, und ein Test meldet es. Jede Maschine hat eine eigene Stimme; in der Werkstatt hört man sie je nach Entfernung und Seite.

**Klangprobe:** Mit `?klang` an der Adresse öffnet sich eine Seite mit Reglern für alle Werte, allen Einzelgeräuschen und Stücken.

### Musik

- Chiptune und Lo-Fi aus einem kleinen Sequenzer im Code: Melodie, Bass und Schlagzeug aus Oszillatoren und Rauschen.
- Stücke: Titelmusik, Werkstatt am Tag, Werkstatt in der Nacht, Programmier-Fokus (ruhig), Erfolgs-Jingle, Crash-Jingle.
- Das Radio auf der Werkbank wechselt mit Mausklick oder R den Sender: Radio Feierabend (Lo-Fi, ab 15 Uhr das Nachtstück), Welle 8 Bit (Chiptune), Werkstatt-Blues, aus. Beim Programmieren läuft immer das ruhige Fokus-Stück, außer das Radio ist aus.
- Laufen Maschinen laut, wird die Musik automatisch leiser; nach einem Crash ist es gut eine Sekunde still.
- Browser erlauben Ton erst nach dem ersten Klick; das Spiel startet darum mit „Klicken zum Starten“.
- Notlösung: Klingt ein Code-Sound nicht gut genug, lassen sich freie CC0-Sounds einbinden und in den Credits nennen.

## 18. Menüs, Speichern & Einstellungen

Startmenü, Pausenmenü, Speicherstände mit Autosave und ein vollständiges Einstellungsmenü gehören schon zur ersten spielbaren Demo.

### Startmenü

Abend in der Werkstatt als Pixelszene: Die Maschine dreht, Späne fliegen, Heinz trinkt Kaffee, die Katze döst, hinter dem Fenster wird es Nacht. Ein Drehmeißel dreht den Schriftzug frei, die Wand hinter der Maschine folgt der Maus ein paar Pixel. In der Maschine entsteht aus der Stange immer wieder ein Teil: schruppen, abstechen, nachschieben.

- Weiterspielen (letzter Stand, mit Firmenname und Tag)
- Neues Spiel, eine Frage je Seite: Firmenname, Hilfe im Tutorial, Schwierigkeitsgrad, wie oft von selbst gespeichert wird, Überblick
- Spiel laden: alle Stände in einer Liste, der neueste oben
- Optionen
- Credits
- später: CNC-Lexikon; Beenden (nur in der Desktop-Version)

### Pausenmenü (Esc, an der Steuerung „☰ Menü“)

Weiterspielen, Speichern, Spiel laden, Tutorial (Lektionen beginnen oder wiederholen, Hilfestufe), Optionen (mit Tastenbelegung), Zum Hauptmenü. Solange es offen ist, steht die Spielzeit still.

### Speichern

| Funktion | Festlegung |
| --- | --- |
| Manuelle Speicherplätze | 5, mit Vorschau: Firmenname, Spieltag, Uhrzeit, Geld, Schwierigkeitsgrad, Spielzeit |
| Autosave | jeden Spieltag um 6 Uhr, zusätzlich im Abstand, den man beim neuen Spiel wählt (nur morgens, 2, 5, 10 oder 20 min Echtzeit, in den Optionen änderbar), und vor Käufen ab 250 €; 3 rotierende Plätze |
| Schnellspeichern | Strg + S, eigener Platz |
| Aktueller Stand | liegt immer griffbereit im Browser („Weiterspielen“), auch beim Schließen des Fensters. Wer ein anderes Spiel beginnt oder lädt, findet den alten Stand in einem automatischen Platz wieder |
| Speicherort | Browser-Speicher (IndexedDB, notfalls localStorage); in der Desktop-Version später eine Datei |
| Export und Import | Spielstand als .json-Datei sichern und auf einen anderen PC übertragen |
| Versionierung | Jeder Spielstand trägt eine Versionsnummer (jetzt 2); Stände aus M4 werden beim Laden umgewandelt |
| Inhalt | Firma, Schwierigkeitsgrad, Spielzeit, Zeit, Geld, Marktstellung, Lager, Aufträge, Zeichnungen, Programmbibliothek, Werkzeuge und Nullpunkte, Pflege, Tutorial und der ganze Zustand der Maschine: gespanntes Teil, Teil in den Spänen, Teil am Messplatz, Halbteile, Freigaben, offener Crash |

Läuft beim Speichern gerade ein Programm, wird der Stand von vor NC-Start gesichert. Im Schwierigkeitsgrad Meister speichert das Spiel nur von selbst. Browserdaten können beim Löschen des Verlaufs verschwinden; der Export ist deshalb die eigentliche Sicherung. Einstellungen werden getrennt vom Spielstand gespeichert.

### Einstellungen

| Bereich | Optionen |
| --- | --- |
| Grafik | Vollbild, Teilchen (viele, wenige, aus; Funken bei Überlast bleiben sichtbar), Wackeln und Zittern, Licht und Tageszeit |
| Ton | Lautstärke für Gesamt, Musik, Maschinen, Werkstatt und Büro, Tasten und Menüs; alles stumm; Radiosender |
| Spiel | Autosave-Abstand, Tipps von Heinz, Hilfe im Tutorial, Texttempo |
| Steuerung | Tastenbelegung, getrennt für Werkstatt und Maschine, je Aktion zwei frei wählbare Tasten |
| Barrierefreiheit | Signalleuchte mit Zeichen, weniger Blinken |
| später | Handrad-Schrittweiten, Sprache, Schriftgröße |

## 19. Steuerung (Tastatur & Maus)

Gespielt wird mit Maus und Tastatur; die CNC-Steuerung lässt sich komplett per Mausklick bedienen, Tastenkürzel machen sie schneller. Die Tabelle zeigt die Vorgaben; in den Optionen lassen sich fast alle Tasten frei belegen, streng getrennt nach Werkstatt und Maschine (`src/core/keys.ts`).

| Taste | Funktion |
| --- | --- |
| W, A, S, D oder Pfeiltasten | Spielfigur bewegen |
| E oder Mausklick | hingehen und benutzen (Maschine, Regal, PC) |
| Mausrad | zoomen |
| rechte Maustaste ziehen | Kamera verschieben |
| Leertaste | Zeit anhalten oder fortsetzen |
| R | Radio: nächster Sender |
| 1 bis 3 (Werkstatt) | Spielgeschwindigkeit 1×, 2×, 4× |
| B | Bau-Modus |
| Tab | Auftragsbuch |
| Esc | Fenster schließen oder Pausenmenü |
| H | Heinz’ Sprechblase ein- und ausklappen |
| 1 bis 8 (Steuerung) | horizontale Softkeys |
| Umschalt + 1 bis 8 (Steuerung) | vertikale Softkeys |
| Pfeiltasten, + und − (Maschine) | Achsen, Handrad |
| Enter, Leertaste, Rücktaste, T (Maschine) | NC-Start, NC-Stopp, Reset, Tür |
| J, A, S, M, P, O (Maschine) | JOG, AUTO, 1S, PM, PRG, OFS |
| Enter | Eingabe übernehmen (fest) |
| Strg + S | Schnellspeichern |

Die F-Tasten bleiben frei, weil der Browser sie selbst nutzt (F5 lädt die Seite neu, F11 schaltet Vollbild). Gamepad-Unterstützung ist für später vorgesehen.

## 20. Technisches Konzept

SPANWERK wird ein Browser-Spiel in TypeScript; so läuft es lokal auf dem PC und kostenlos online über GitHub Pages, ganz ohne eigenen Server.

| Baustein | Wahl | Warum |
| --- | --- | --- |
| Plattform | Browser (HTML5) | läuft auf jedem PC, lokal und auf GitHub Pages |
| Sprache | TypeScript | Tippfehler und falsche Datentypen fallen früher auf als in reinem JavaScript |
| Build-Werkzeug | [Vite](https://vite.dev/guide/static-deploy) | schneller lokaler Server (`npm run dev`) und fertiger Build für GitHub Pages |
| 2D-Engine | [Phaser 4](https://phaser.io/download/phaser4) | ausgereifte 2D-Engine mit Szenen, Kamera, Partikeln, Sound und Pixel-Art-Modus |
| Oberfläche | Phaser oder HTML/CSS-Overlay im Pixel-Look | Masken mit vielen Eingabefeldern sind in HTML einfacher |
| Tests | Vitest | prüft CNC-Rechnungen, Simulation und Speichern automatisch |
| Speichern | IndexedDB plus JSON-Export | große Spielstände, Sicherung als Datei |
| Desktop-Version (optional) | Electron oder Tauri | später eine .exe für Windows |

&#91;embedded content: Architektur · Kern, Darstellung, Daten, Spielstand\]

Die Darstellung schickt nur Befehle und zeichnet den Zustand; alle Regeln stecken im Kern und lassen sich ohne Grafik testen.

### Grundregeln der Architektur

- Die Spiellogik („Kern“) ist reines TypeScript ohne Phaser: Zeit, Wirtschaft, Aufträge, Personal, CNC und Speichern. So lässt sie sich ohne Grafik testen.
- Die Darstellung (Szenen und Oberfläche) liest den Zustand des Kerns und schickt ihm Befehle.
- Alle Spielinhalte liegen als Datendateien vor: Werkstoffe, Werkzeuge, Maschinen, Zyklen, Kunden, Teile und Texte.

### Der CNC-Kern

1. **Programm-Modell:** Programmkopf und Arbeitsschritte als Daten.
2. **Zyklus-Generator:** erzeugt aus jedem Arbeitsschritt die Werkzeugbahn (Eilgang, Gerade, Kreisbogen) mit Vorschub und Drehzahl.
3. **Simulator:** bewegt die Werkzeugschneide samt Eckenradius entlang der Bahn und trägt Material ab. Drehteile sind rotationssymmetrisch, darum reicht ein 2D-Profil (Radius über Z, außen und innen).
4. **Prüfer:** erkennt Kollisionen (Eilgang im Material, Halter, Futter) und berechnet Zeiten, Schnittleistung und Verschleiß.
5. **Messung:** vergleicht das Ist-Profil mit der Sollkontur der Zeichnung und liefert Messwerte je Prüfmerkmal.
6. **Fräsen (später):** vereinfachte, merkmalsbasierte Prüfung statt einer vollen 3D-Simulation.

### Ordnerstruktur (Vorschlag)

```text
spanwerk/
├─ docs/GAME_DESIGN.md     dieses Konzept als Markdown
├─ CLAUDE.md               Regeln für Claude Code
├─ src/
│  ├─ core/     Zeit, Wirtschaft, Aufträge, Personal, Speichern
│  ├─ cnc/      Programm-Modell, Zyklen, Simulator, Messung
│  ├─ scenes/   Menü, Werkstatt, Maschinenraum, Steuerung
│  ├─ ui/       Fenster, Masken, Pixelschrift
│  ├─ art/      Sprites und Paletten als Code
│  ├─ audio/    Sound-Synthese und Musik-Sequenzer
│  └─ data/     Werkstoffe, Werkzeuge, Maschinen, Teile, Texte
├─ tests/
└─ .github/workflows/deploy.yml   automatische Veröffentlichung
```

### Qualitätsziele

- 60 Bilder pro Sekunde auf einem normalen Laptop, Ladezeit unter 5 Sekunden.
- Keine Fehlermeldungen in der Browser-Konsole.
- Jeder Meilenstein bringt Tests für die neue Logik mit.

## 21. Entwicklungsplan

Gebaut wird in elf Meilensteinen; nach M5 gibt es eine spielbare Demo mit Tutorial, Menüs und Speichern.

| Meilenstein | Inhalt | Fertig, wenn … |
| --- | --- | --- |
| M0 Projektstart | Vite, TypeScript und Phaser einrichten, leere Szene, Git, GitHub-Repo, GitHub Pages | das leere Spiel lokal und online startet |
| M1 CNC-Kern | Programmkopf, Zyklus Abspanen, Werkzeugbahn, 2D-Materialabtrag, Tests | ein Testprogramm das richtige Profil erzeugt und alle Tests grün sind |
| M2 Zeichnung & Prüfung | Bauteildaten, Programm-Manager für T1–T3, dauerhaftes Klemmbrett mit Zoom/Verschieben, genaues Simulationsprofil, Messung, einfacher Abstich, T2 und T3 mit Umspannen | T2 und T3 spielbar sind und die Messwerte stimmen |
| M3 Maschine bedienen | Maschinenansicht, JOG, Handrad, Messtaster, Nullpunkt, Einzelsatz, Vorschubregler, Crash, Messplatz mit Prüfprotokoll, Serie von Hand | ein fehlerhaftes Programm crasht und ein richtiges sauber einfährt |
| M4 Werkstatt | Draufsicht, Spielfigur, Zeit, Aufträge per E-Mail, ERP, Lager, Einkauf, Geld, Versand, Maschinenpflege | ein Auftrag von der E-Mail bis zur Lieferung durchläuft |
| M5 Menüs, Speichern, Tutorial | Startmenü, Pausenmenü, Einstellungen, Speicherplätze, Autosave, Export und Import, Startsequenz, Tutorial in acht Lektionen | Speichern, Neuladen und Import ohne Verlust klappen und das Tutorial ohne Vorwissen durchspielbar ist (Demo-Stand) |
| M6 Sound & Musik | Synth-Geräusche, Musik-Sequenzer, Lautstärke-Kanäle | jedes Ereignis aus Abschnitt 17 hörbar ist |
| M7 Mehr Zyklen | Kontur, Bohren, Einstich, Freistich, Gewinde, Verschleiß (Ecke drehen); weiche Backen gestrichen | Tutorial (10 Lektionen) und Kapitel 1 komplett spielbar sind |
| M8 Serie & Automation | Mitarbeiter, Abstich, Teilefänger, Stangenlader, mehrere Maschinen, Bau-Modus | eine Serie von 500 Teilen mannlos durchläuft |
| M9 Fräsen & Gegenspindel | angetriebene Werkzeuge, C- und Y-Achse, Fräszyklen, Doppelspindel | der Hydraulik-Nippel komplett fertigbar ist |
| M10 Feinschliff | Balancing, Kapitel 2–5, Erfolge, Optik, optional Desktop-Version | ein Testspieler die Kampagne ohne Hilfe durchspielt |

### Stand M4 (29.11.2026)

Branch `m4-werkstatt`, nichts davon ist auf GitHub hochgeladen. M4 läuft in sechs Schritten; nach jedem Schritt wird getestet, dann auf Wunsch committet.

| Schritt | Inhalt | Stand |
| --- | --- | --- |
| 1 Werkstatt | Draufsicht, Spielfigur, Objekte, Uhr und Geld, Wechsel zur Maschine, Signalleuchte, Katze und Kleinkram | fertig |
| 2 Lager und Einkauf | Büro-PC, Material- und Werkzeughändler, Sägen, Bestände, Platten | fertig |
| 3 Oberfläche und Teile | Ra, Absätze und Einstiche, Teilegenerator, neue Teile mit Fasen und Merkmalen auf beiden Seiten | fertig |
| 4 Aufträge | E-Mails, WerkPlan ERP (Material reservieren, Maschine freigeben), Quests, Fortsetzen/Abbrechen, Material an der Maschine, halbe Teile je Auftrag | fertig |
| – Überarbeitungen | Butzen, Stangenende mit Kontur, Absägen, Werkzeug-Ausspannung, Simulation an der Maschine, Zeichnungsverzeichnis, 1. Spannung/komplett fertig, Nullpunkt je Programm, Einlegen gegen Anschlag | fertig |
| 5 Versand, Geld, Marktstellung | Versenden, Abnahme und Abrechnung, Marktstellung, Reklamation und Nachlieferung, neue Kunden | fertig |
| 6 Maschinenpflege | KSS, Maschinenzustand, Störungen, Werkbank, Tipps von Heinz | fertig |

**Schritt 5 – Versand (fertig):** Am Versandtisch verschickt man fertige Aufträge; ein Paket wippt darüber, solange einer wartet. Das ERP hat dafür die Liste „Lieferungen“, die Marktstellung steht oben neben dem Geld. Regeln in Abschnitt 5 „Versand und Abnahme“ und 14 „Ruf“. Werte in `src/data/shipping.ts`, Logik in `src/core/shipping.ts`, `Game.shipOrder` und `OrderBook.sendComplaints`, Anzeige in `src/ui/shippingViews.ts`. Bewusst noch nicht dabei: Beziehung je Kunde, Teillieferung, Stornieren angenommener Aufträge.

**Schritt 6 – Maschinenpflege (fertig):** KSS und Zustand stehen als Balken über der Maschine, gepflegt wird an der Werkbank; Meister Heinz gibt in der Werkstatt Tipps. Regeln in Abschnitt 9 „Maschinenpflege“. Werte in `src/data/upkeep.ts`, Logik in `src/cnc/upkeep.ts`, Tipps in `src/core/tips.ts`, Anzeige in `src/ui/upkeepView.ts`.

**M4 ist damit fertig:** Ein Auftrag läuft von der E-Mail bis zur Lieferung durch (Test in `tests/upkeep.test.ts`). Rechenzeit in der Werkstatt etwa 1,1 ms je Bild (95 % unter 1,5 ms, für 60 Bilder pro Sekunde sind 16,7 ms erlaubt).

**Später:** Tageslänge anpassen (bewusst aufgeschoben), Maschinenhändler und Jobportal (M8), Beziehung je Kunde, Teillieferung, Stornieren.

Wo was steht: Aufträge `src/core/orders.ts`, Zusammenspiel `src/core/game.ts`, Zeichnungen `src/core/drawings.ts` und `src/ui/drawingDirectory.ts`, Maschine `src/cnc/machineSession.ts`, Messen `src/cnc/inspection.ts`, Büro `src/ui/pcBrowser.ts` und `orderViews.ts`, Werkstatt `src/scenes/WorkshopScene.ts`.

### Stand M5 (29.11.2026)

**M5 ist fertig** (auf dem Branch `m4-werkstatt`, nicht hochgeladen). Was gilt, steht in den Abschnitten 4 (Startsequenz, Tutorial), 15 (Schwierigkeitsgrad) und 18 (Menüs, Speichern, Einstellungen).

- **Speichern:** Format und Prüfung `src/core/save.ts`, Maschine `src/cnc/machineState.ts` mit `MachineSession.saveState/restoreState`, Plätze und Dateien `src/core/saveSlots.ts`, Browser-Speicher `src/ui/saveStore.ts` und `gameStorage.ts`, Programmbibliothek `src/core/programStore.ts`.
- **Menüs:** `src/ui/menu.ts` (Haupt- und Pausenmenü), `src/scenes/TitleScene.ts`, `IntroScene.ts`, `flow.ts` (Szenenwechsel), `src/ui/playSession.ts` (Pause, Tutorial, Schnellspeichern über allen Ansichten).
- **Tutorial:** Ablauf `src/core/tutorial.ts`, Programmprüfung `src/core/programTasks.ts`, Lektionen `src/data/lessons/`, Sprechblase `src/ui/tutorialOverlay.ts`, Markierungen `src/ui/tutorialMarks.ts`, Heinz in der Werkstatt `src/core/companion.ts`, Grafik `src/art/heinzSprites.ts`.
- **Verständlichkeit:** `src/data/mechanics.ts` listet jede eingebaute Mechanik. Ein Test schlägt fehl, wenn eine in keiner Lektion vorkommt oder nur erklärt statt ausgeführt wird. Wer etwas Neues einbaut, trägt es dort ein und ergänzt eine Lektion. Ein automatischer Spieler (`tests/tutorial.test.ts`) spielt alle Lektionen in allen drei Hilfestufen bis zum bezahlten Auftrag durch; ein zweiter Test folgt beim Antasten, Ankratzen und Planen nur den Hinweisen.
- **Dabei behoben:** Beim Herausnehmen eines Halbteils galt seine schon fertige Planfläche als gesägt (Ra 12,5). Dadurch wurde jedes Auftragsteil mit zwei Spannungen abgelehnt.
- **Rechenzeit** je Bild: Hauptmenü 0,1 ms, Werkstatt 0,1 ms, Maschine 0,2 ms (nur der Spielcode, ohne Zeichnen der Grafikkarte).

**Überarbeitung nach dem ersten Durchspielen (30.11.2026):** Bild füllt das Fenster, Tastenbelegung, neues Spiel in Schritten, Marktstellung statt Ruf, Messtaster mit drei Knöpfen (`src/cnc/probe.ts`), größere Anzeige für S und F, sichtbar drehendes Werkstück, Bedientasten, Formprüfung (`src/cnc/inspection.ts`), zehn Kunden mit 40 Teilen, Lektionen 2 bis 7 überarbeitet. Beim Planen knapp über die Mitte bleibt keine lange Nadel mehr stehen; bis zur Mitte gilt kein Aufmaß UX. Fertige Programme im Tutorial müssen genau die verlangten Zyklen haben, die Reihenfolge ist nur dort vorgeschrieben, wo sie zählt (schruppen vor schlichten derselben Fläche, abstechen zuletzt).

**Konturen (07.12.2026, wie an echten Dialogsteuerungen):** Die Kontur ist ein eigener Satz mit Namen. Abspan- und Stechzyklen an ihr stehen direkt darunter und beziehen sich auf die nächste Kontur darüber; weitere Konturzyklen dazwischen zählen mit (Schruppen und Schlichten an derselben Kontur). Steht ein anderer Zyklus dazwischen, meldet die Prüfung „Konturreferenz fehlt“: Dann lässt sich weder simulieren noch starten. Im Arbeitsplan verbindet eine Klammer die Kontur mit ihren Zyklen. Die Vorschau zeigt die Kontur am Werkstück, beim Zyklus dazu seine Schnittbahnen. Alte Spielstände mit dem früheren Kontur-Zyklus werden beim Laden in Kontur + Abspanen geteilt. Teile mit **Konturnut** (Nut mit schrägen Flanken, Breite oben gemessen, Flanken als Formprüfpunkte) fragen Kunden ab Tag 7 an.

**Korrekturen 03.12.2026:** Im Tutorial wird erst geschruppt, die Planfläche vor dem Mantel (so nimmt das Planen einen zu weit ausgespannten Überstand weg), danach geschlichtet; die Folge der Schlichtschnitte ist frei (Korrektur vom 07.12.2026: nicht schruppen, schlichten und wieder schruppen). 0,2 mm Aufmaß für die 2. Spannung, Distanzbolzen dort nur 10 mm ausgespannt (ZB −10), immer Nullpunkt G54. Erledigt der Spieler eine Aufgabe schon während eines Lesetexts oder vorher, geht das Tutorial von selbst weiter. Einstich und Abstich sind zwei eigene Zyklen mit eigenen Softkeys; der Abstich hat die Drehzahlreduzierung XR/SR. Im Programm-Manager gibt es Kopieren, Ausschneiden, Einfügen und Löschen; ein doppelter Name schlägt wie im Explorer „NAME(1)“ vor.

### Stand M7 (05.12.2026)

**M7 ist fertig** (ohne weiche Backen, die hat der Entwickler gestrichen). Schritte 1–4 (Bohrwerkzeuge, Bohren mittig, Auswahllisten, Innendrehen) kamen vorher; am Stück danach:

- **Bohrungen in Teilen:** Teile haben eine Innenkontur (`bore`), Prüfmaße Bohrungs-Ø, Tiefe und Innenfase. Die Zeichnung zeigt sie im Halbschnitt (oben schraffiert). Gemessen wird mit Innenschnäbeln und Tiefenstange (Tiefe auf der Bodenfläche, nicht in der Eckenrundung). Durch eine Bohrung abgestochen bleibt kein Butzen. Formprüfung auch innen.
- **Konturdrehen** (`src/cnc/contour.ts`): Elemente Gerade, Kreis konvex/konkav, Fase oder Radius zwischen zwei Geraden; Konturrechner ergänzt X oder Z aus dem Winkel A. Schruppen achsparallel mit Aufmaß und einem Schnitt entlang der Kontur, Schlichten mit Schneidenradiuskorrektur. Freiwinkel: Abfall Richtung Futter höchstens 87° − Plattenwinkel − 2° (Rundplatte 40°), sonst Fehler. Rundplatte Ø 12 im Shop.
- **Freistich** DIN 509 Form E/F (bis Ø 18 R0,6 × 0,2, darüber R1 × 0,2) und Gewindefreistich DIN 76-A (Maße je Steigung), Werte in `src/data/norms.ts`.
- **Gewinde** metrisch 60°, außen und innen, längs: Steigung P, Tiefe H1 (Norm 0,613 · P bzw. 0,541 · P), Schnitte degressiv oder linear, Leerschnitte, nur feste Drehzahl. Die Vollprofilplatte hat den Normradius plus so viel, dass die Normtiefe den Flanken-Ø in die Mitte von 6g legt (wie bei den Herstellern). In der Simulation kerbt die Spitze das Profil je Umdrehung einmal (Abstand = Steigung). Geprüft wird mit dem Lehrring: Ist ist der Flanken-Ø, eine falsche Steigung lässt die Lehre nicht drauf.
- **Ecke drehen** (OFS → Werkzeugverschleiß): 80°/55° 4 Ecken, 35° 2, Rundplatte 6, Stech- und Gewindeplatten 2. Kostet keine Platte, danach neu vermessen.
- **Tutorial:** Lektion 9 „Bohren und Innendrehen“ (Buchse, Heinz schenkt die Bohrstange Ø 8), Lektion 10 „Konturdrehen“ (Kegelzapfen) mit Freiwinkel, Gewinde/Freistich und Ecke drehen. Der Spanführerschein kommt nach Lektion 10.
- **Kapitel 0/1:** Anzeige oben („Kapitel 1 · 3/10 Aufträge“). Kapitel 1 ist geschafft mit 10 gelieferten Aufträgen und „Gefragter Zulieferer“; Heinz gratuliert per E-Mail. Kunden fragen Bohrungen ab Tag 3 an, Gewinde mit Freistich ab Tag 4, Konturen ab Tag 5, innen gedrehte Absätze ab Tag 6, dicke Scheiben über den Spindeldurchlass hinaus (Deckscheibe HB-0090 Ø 48, Anschlagscheibe TT-1061 Ø 56) ab Tag 6 (`src/data/chapters.ts`); der erste Auftrag jeder Art kommt garantiert. Neue Kundenteile und Merkmale im Teilegenerator (Kennung `gen:Stufe:Startwert:bgk`).
- **Klang:** eigenes Profil „gewinde“.
- **Nachtrag (Wunsch des Entwicklers):** Maschinengewindebohrer M5–M12 (HSS-E, Sackloch, Anschnitt 2,5 Gänge) und Kernlochbohrer Ø 4,2 / 6,8 / 8,5 / 10,2 im Shop. Zyklus **„Bohren → Gewinde mittig“**: synchron mit der Steigung bis Z1 (Ende des vollen Gewindes; die Spitze fährt den Anschnitt tiefer), mit Spindelumkehr heraus, nur feste Drehzahl, P muss zum Gewindebohrer passen. Vorher prüft die Simulation das Kernloch (mindestens D1 = D − 1,0825 · P, voller Ø bis zur Spitze); sonst Warnung und beim Lauf Bruch des Gewindebohrers. Teile mit Innengewinde (Zeichnung: Kernloch breit, Nenn-Ø schmal im Schnitt, „M8, 12 tief“) werden mit dem **Gewindelehrdorn** (6H) geprüft. **Konturdrehen innen** mit der Bohrstange (gespiegelt gerechnet, XA = vorhandene Bohrung, Freiwinkel wie außen); Teile mit Innenkegel. Kunden: gebohrte Innengewinde ab Tag 5, Innenkonturen ab Tag 7, gedrehte Innengewinde (z. B. M16 × 1,5) ab Tag 8. Teilegenerator-Merkmal `t` = Gewindebohrung.

### Stand M8, Teil 1 (12.12.2026): Wachsen

Der Entwickler hat am 12.12.2026 den Beginn von M8 am Stück freigegeben (ohne Plan, „wie du es für richtig hältst“). Gebaut:

- **Späne und Schrott:** Beim Drehen wird das zerspante Volumen gezählt (Fläche im Halbschnitt mal Umfang an der Schneide) und mit der Dichte zu kg. Ohne Späneförderer landet es in der Spänewanne der Maschine (DL 180: 25 kg, Balken „Späne“ ab halb voll); ist sie voll, startet kein Programm mehr. Am **Spänecontainer** (neuer Platz in der Werkstatt) leert man die Wannen (8 min je Maschine) und verkauft Späne und Stückschrott (Ausschuss, abgetrennte Ringe, Stangenreste) an **Recycling Brockmann**: Preise je Werkstoffgruppe in `src/data/scrap.ts` (Stahlspäne 0,12 €/kg, Messing 3,40 €/kg), 15 € Abholpauschale. Logik `src/core/scrap.ts`.
- **Mehrere Maschinen:** `Game.machines` hält jede Maschine mit eigener Session (Werkzeuge, Nullpunkte, Pflege), eigenem Material und eigenem Auftrag. `game.session` ist die aktive Maschine, an der man zuletzt stand; Aufträge merken sich ihre Maschine (`machineId`), im ERP bucht man auf eine bestimmte. Laufende Programme aller Maschinen gehen mit der Uhr mit. Die Steuerung gehört zur Maschine: Geht man an eine andere, beginnt sie neu. Werkzeugwagen, Werkbank und Werkzeughändler fragen, für welche Maschine.
- **Maschinenbörse Nord** (Büro-PC): drei Gebrauchte zum Vergleichen (Bauer DL 200, Hanse Turn 160, Kraft TC 250) mit Baujahr, Zustand, Ø × Länge, Spindeldurchlass, Drehzahl, Leistung, Revolver, Futter, Späneförderer, Spänewanne, Stangenlader-Schnittstelle, Strom, Stellfläche und Preis; neue Maschinen (TC 250 M/MY, Duplex TT 65, VMC 600) als Vorschau. Jede kommt mit der Grundausstattung an Werkzeugen, unvermessen. Daten `src/data/machines.ts`, eigene Klangprofile in `soundProfiles.ts`.
- **Automation:** drei Stangenlader (Hanse Kurzlader KL 42, Lademeister SL 65, SL 80 Pro) mit Stangen-Ø, Stangenlänge, Magazin, Nachschiebe- und Wechselzeit und Platzbedarf; dazu der Teilefänger als Zubehör. Späneförderer zum Nachrüsten, Werkzeugmessarm, Messsteuerung und Beladeroboter als Vorschau. Daten `src/data/automation.ts`.
- **Serie** (`MachineSession.toggleSeries`): nur mit Stangenlader und Teilefänger, eingefahrenem Programm, Abstich und gespannter Stange. Nach jedem Abstich fängt der Teilefänger das Teil (es zählt gleich beim Auftrag, mit seinen wahren Maßen), der Lader schiebt auf dieselbe Ausspannlänge nach (Nullpunkt bleibt) und holt bei Bedarf die nächste Stange aus dem Magazin; Reste gehen in den Schrott. Schluss ist bei der Stückzahl, leerem Magazin, voller Wanne, gebrochener Schneide oder Störung. Ohne Späneförderer hält die Serie zum Feierabend an, mit Förderer läuft sie nachts weiter („Geisterschicht“). Die Softkeys „Serie“ und „Stichprobe“ stehen in AUTO; eine Stichprobe aus dem Fänger wird gemessen, Ausschuss nimmt sie wieder aus dem Auftrag. Ohne Bediener wird ein gleiches Serienteil nicht jedes Mal neu gerechnet, sondern wiederholt; alle 50 Teile wird wieder genau gerechnet, damit der Verschleiß wirkt.
- **Hausbank** (Lindentaler Gewerbebank, `src/data/bank.ts`, `src/core/finance.ts`): Betriebsmittelkredit (8,9 %, 1 Jahr, bis 10.000 €), Investitionskredit (5,9 %, 5 Jahre, bis 60.000 €, ab „Gefragter Zulieferer“) und nach Kapitel 1 das **Expansionsdarlehen** (1,9 %, 10 Jahre, Rahmen 250.000 €, nur mit Kauf einer Halle der Bank-Tochter). Annuität mit gleicher Rate je Arbeitstag (250 im Jahr), morgens um 6 abgebucht; Sondertilgung senkt die Rate.
- **Immobilien** (Lindental Gewerbeimmobilien, `src/data/properties.ts`): Werkstatt Am Mühlbach 3 (14 × 8, 40 kW, 22 €/Tag, 89.000 €), Gewerbehof Lindenstraße 7 (16 × 8, 55 kW, 31 €/Tag, 124.000 €), Halle Industriering 12 (18 × 8, 80 kW, 44 €/Tag, 158.000 €); größere Hallen als Vorschau. Der Stromanschluss begrenzt, wie viele Maschinen und Lader hineinpassen. Mit dem Angebot zahlt das Darlehen den ganzen Kaufpreis; beim Kauf zieht man sofort um.
- **Baumodus** (`src/core/layout.ts`, Knopf „Bauen“): Ding anklicken, an einer grünen Stelle abstellen, Esc legt zurück; die Uhr steht. Regeln: innerhalb der Halle, nichts übereinander, Eingang frei, jeder Platz erreichbar, vor jeder Maschine ein freier Bedienplatz, zwischen Maschinen hintereinander zwei Reihen. Ein Stangenlader steht links an seiner Maschine. Was keinen Platz findet, steht in der Liste „Noch aufzustellen“.
- **Kapitel 2 „Wachsen“:** Nach 10 Aufträgen und „Gefragter Zulieferer“ gratuliert Heinz und rät zum Wachsen; am Morgen danach kommen das Angebot der Bank und eine Serienanfrage von **Hydraulik Kornelsen** (neuer Kunde, nur Serien): 250 Distanzhülsen KH-0250 aus 11SMnPb30, in einer Spannung von der Stange Ø 20 (hintere Fase im Abstich, durch die Bohrung ohne Butzen), Termin in 12 Tagen, Anfrage 5 Tage gültig, Serienpreis halb so hoch wie bei Einzelteilen. Kapitel 2 endet mit der ersten gelieferten Kornelsen-Serie. Hat die Werkstatt Lader und Fänger, fragen alle Kunden größere Mengen an.
- **Lektionen bei Bedarf:** Späne und Schrott, Zeit zum Wachsen, Baumodus, Serie mit Stangenlader (`src/data/lessons/needGrowth.ts`); Heinz gibt in der Werkstatt Tipps zu voller Wanne, angehaltener Serie und dem Angebot der Bank.

**Noch offen in M8:** Mitarbeiter, Schichtbetrieb, Plantafel, Verkauf von Maschinen, Gebrauchtmarkt mit Probelauf, Drehen von Dingen im Baumodus, Teillieferung einer Serie, die Serie von 500 Teilen als Abschlussziel.

### Stand M6 (30.11.2026)

**M6 ist fertig.** Was gilt, steht in Abschnitt 17 (Geräusche, Musik) und 18 (Einstellungen „Ton“).

- **Kern ohne Web Audio, mit Tests (`tests/audio.test.ts`):** Klangwerte aus der Maschine `src/audio/machineModel.ts`, Kennlinien `curve.ts`, Beobachter `watchers.ts` (erkennen Tür, Futter, Revolver, Crash, Post, Geld …), Notenschrift `score.ts`, Rauschen `noise.ts`.
- **Web Audio:** Klangerzeugung `synth.ts`, Maschinenstimme `machineVoice.ts`, Mischpult und Musik `engine.ts`, Tonmeister `director.ts`; Verbindung zum Spiel `src/ui/soundscape.ts`, Klangprobe `src/ui/soundLab.ts`. Oberflächen melden ein Geräusch mit `cue('…')` an.
- **Daten:** Einzelgeräusche `src/data/sounds.ts`, Klangprofile `soundProfiles.ts`, Instrumente `instruments.ts`, Stücke und Radio `songs.ts`.
- **Tutorial:** Radio in Lektion 1, Geräusche deuten in Lektion 5.
- **Rechenzeit** je Bild 0,2 ms (95 % unter 0,5 ms). Pegel sind gemessen und abgeglichen; ob es gut klingt, entscheidet das Ohr.

Nach jedem Meilenstein: selbst spielen, Feedback an Claude geben, Stand committen und auf GitHub hochladen. Passende Prompts für jeden Meilenstein stehen im Tab Claude Code – Anleitung.

## 22. Rechtliches, offene Fragen & Ideen

Das Spiel nutzt nur eigene, erfundene Namen und Grafiken; Siemens, SINUMERIK und ShopTurn dienen allein als fachliches Vorbild.

### Rechtliches

- SINUMERIK und ShopTurn sind Marken der Siemens AG. Im Spiel heißt die Steuerung anders (Arbeitsname „DIALOG-T“), und Logos, Symbole oder Bildschirmgrafiken des Originals werden nicht nachgebaut.
- Alle Firmen-, Kunden- und Herstellernamen im Spiel sind erfunden.
- Die README auf GitHub stellt klar: inspiriert von dialoggeführten CNC-Steuerungen, keine Verbindung zu Siemens.
- Schnittwerte sind Spielwerte und keine Freigabe für echte Maschinen.
- Das ist keine Rechtsberatung; wer das Spiel später verkaufen will, sollte Namen und Marken prüfen lassen.

### Offene Fragen

- [ ] Endgültiger Spielname
- [ ] Bleibt das Spiel kostenlos, oder soll es später verkauft werden (z. B. auf Steam)?
- [ ] Öffentliches oder privates GitHub-Repository, und welche Lizenz bekommt der Code?
- [ ] Englische Übersetzung zum Start oder später?
- [ ] Fräszentrum als eigenes Kapitel oder als späteres Update?

### Ideen für später

- Fräszentrum mit eigener Dialog-Programmierung fürs Fräsen
- Langdrehautomat für kleine Präzisionsteile
- Reverse-Engineering-Aufträge: Der Kunde schickt ein Musterteil statt einer Zeichnung, und du misst selbst
- Teile-Editor und eigene Teile als JSON (Modding)
- Wochen-Challenges mit Bestenliste, etwa um die kürzeste Stückzeit
- Desktop-Version und Steam-Veröffentlichung

## Quellen

- [Siemens SCE: CNC-Programmierung mit ShopTurn, Grundlagen (PDF)](https://www.automation.siemens.com/sce-static/learning-training-documents/additional/cnc/sce-700-020-cnc-shopturn-basics-r1508-de.pdf)
- [Siemens: Stechen, Stechdrehen und Längsdrehen mit SINUMERIK Operate (PDF)](https://static.dc.siemens.com/cnc4you/tips-n-tricks/SINUMERIK-live/sinumerik-live-stechdrehen-laengsdrehen-cnc4you-de.pdf)
- [Nachwuchsstiftung Maschinenbau: SINUMERIK Operate ShopTurn, Leseprobe (PDF)](https://shop.nachwuchsstiftung-maschinenbau.de/media/pdf/65/17/25/978_3_942817_63_9_SIN_Operate_ShopTurn_Hand_Lese.pdf)
- [Phaser 4: Versionen (aktuell v4.2.1 vom Juli 2026)](https://phaser.io/download/phaser4)
- [Vite: Statische Seiten veröffentlichen, mit GitHub Pages](https://vite.dev/guide/static-deploy)
- [GitHub Docs: Was ist GitHub Pages?](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
