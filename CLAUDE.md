# CLAUDE.md – Regeln für SPANWERK

Das vollständige Spielkonzept steht in `docs/GAME_DESIGN.md`. Bei Fragen zu Inhalt, Zahlen oder Reihenfolge gilt das Konzept.

## Zusammenarbeit
- Der Entwickler ist Programmier-Anfänger. **Antworte immer auf Deutsch**, erkläre kurz, was du tust, und sag dazu, wie man es testet.
- Gearbeitet wird in kleinen Schritten nach den Meilensteinen M0–M10 (Konzept Abschnitt 21). Baue nur, was zum aktuellen Meilenstein gehört.
- Vor größeren Änderungen erst einen Plan zeigen und auf Freigabe warten.
- Commits nur auf Wunsch. Nach jedem funktionierenden Schritt (Prüfungen grün) aktiv anbieten, den Stand zu committen.
- Nichts ohne Rückfrage auf GitHub hochladen (push) oder veröffentlichen.

## Design-Säulen (Details: Konzept Abschnitt 2, bei jedem Feature prüfen)
1. Echtes Können lernen: Logik echter Dialogsteuerungen (Vorbild ShopTurn).
2. Programmieren bleibt Chefsache: Automation und Personal programmieren nie.
3. Fehler sind Lehrer: jeder Fehler wird erklärt, die Simulation warnt vorher.
4. Gemütlich statt hektisch: Druck über Liefertermine, nie über Reaktionszeit.
5. Alles aus Code: keine Bild- oder Audiodateien.

Vereinfachen ja, verfälschen nie.

## Technik
- TypeScript (strict), Vite, Phaser 4, Vitest. Phaser wird mit `import * as Phaser from 'phaser'` eingebunden.
- Befehle: `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`.
- Interne Auflösung **640 × 360**, `pixelArt: true`. Das Bild wird so weit hochskaliert, dass es das Fenster ausfüllt (16:9 bleibt, `computeZoom`). Kacheln 16 × 16, Figuren 16 × 32. Schrift intern nie kleiner als 8 px.
- `vite.config.ts` nutzt `base: './'`, damit der Build auf GitHub Pages läuft.

## Architektur
- `src/core/` und `src/cnc/` sind **reines TypeScript ohne Phaser**: Zeit, Wirtschaft, Aufträge, Personal, Speichern, CNC-Kern. Dieser Code muss ohne Grafik testbar sein.
- `src/scenes/` und `src/ui/` (Darstellung) lesen den Zustand des Kerns und schicken ihm Befehle. Spielregeln gehören nicht in Szenen.
- `src/art/`: Sprites als Pixelraster-Text plus Palette, beim Start zu Texturen gemalt (`createPixelTexture`).
- `src/audio/`: Sound und Musik über die Web-Audio-API (erst nach dem ersten Klick). Geräusche sind Daten: Neue Maschine, Werkzeugart, Zyklus oder Werkstoff bekommt ein Klangprofil in `src/data/soundProfiles.ts`, einmalige Geräusche stehen in `src/data/sounds.ts`.
- `src/data/`: Spielinhalte als Daten (Werkstoffe, Werkzeuge, Maschinen, Zyklen, Kunden, Teile, Texte), nicht im Code verstreut.
- Tests liegen in `tests/` als `*.test.ts`.

## Qualität
- Jeder Meilenstein bringt Tests für die neue Logik mit. Vor dem Abschluss müssen `npm run typecheck`, `npm test` und `npm run build` fehlerfrei laufen.
- Keine Fehler und Warnungen in der Browser-Konsole.
- Ziel: 60 FPS auf einem normalen Laptop, Ladezeit unter 5 Sekunden.
- CNC-Formeln (Drehzahl, Rautiefe, Hauptzeit, Schnittleistung, Taylor, Stückkosten) genau wie im Konzept umsetzen und mit den Beispielwerten aus dem Konzept testen.

## Inhalte & Recht
- Die Steuerung heißt **„DIALOG-T“**, nie SINUMERIK oder ShopTurn. Keine Logos, Symbole oder Bildschirmgrafiken des Originals nachbauen.
- Alle Firmen-, Kunden-, Händler- und Maschinennamen sind erfunden (siehe Konzept).
- Spieltexte auf Deutsch, Dezimalkomma und -punkt bei Eingaben beide annehmen.
- Mentor-Sprechblasen (Meister Heinz) höchstens drei Sätze.
- Tutorial: Jede neue Funktion bekommt eine eigene **Lektion bei Bedarf** (`need` mit Auslöser in `src/data/lessons/`), die Heinz erst anbietet, wenn die Funktion im Spiel gebraucht wird. Die feste Lektionsreihe nicht verlängern. Braucht eine Lektion Werkzeuge, kommt vor dem Programmieren `loadToolsStep` (zeigt das Laden unter OFS, wenn eins nur im Werkzeugwagen liegt).
