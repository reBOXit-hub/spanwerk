# CLAUDE.md – Regeln für SPANWERK

Das vollständige Spielkonzept steht in `docs/GAME_DESIGN.md`. Bei Fragen zu Inhalt, Zahlen oder Reihenfolge gilt das Konzept.

## Zusammenarbeit
- Der Entwickler ist Programmier-Anfänger. **Antworte immer auf Deutsch**, erkläre kurz, was du tust, und sag dazu, wie man es testet.
- Gearbeitet wird in kleinen Schritten nach den Meilensteinen M0–M10 (Konzept Abschnitt 21). Baue nur, was zum aktuellen Meilenstein gehört.
- Vor größeren Änderungen erst einen Plan zeigen und auf Freigabe warten.
- Commits nur auf Wunsch. Nichts ohne Rückfrage auf GitHub hochladen oder veröffentlichen.

## Design-Säulen (bei jedem Feature prüfen)
1. **Echtes Können lernen:** Bedienung und Programmierung folgen der Logik echter dialoggeführter Drehsteuerungen (Vorbild ShopTurn).
2. **Programmieren bleibt Chefsache:** Automation und Personal fertigen, programmieren aber nie.
3. **Fehler sind Lehrer:** Crash, Ausschuss und Maßfehler werden immer erklärt. Die Simulation zeigt Fehler, bevor sie teuer werden.
4. **Gemütlich statt hektisch:** Druck entsteht über Liefertermine, nie über Reaktionszeit. Im Editor steht die Zeit (einstellbar).
5. **Alles aus Code:** keine Bild- oder Audiodateien.

Vereinfachen ist erlaubt, verfälschen nicht: Das Spiel darf weniger Parameter zeigen, aber nie falsche fachliche Zusammenhänge.

## Technik
- TypeScript (strict), Vite, Phaser 4, Vitest. Phaser wird mit `import * as Phaser from 'phaser'` eingebunden.
- Befehle: `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`.
- Interne Auflösung **640 × 360**, `pixelArt: true`, nur **ganzzahlig** hochskalieren. Kacheln 16 × 16, Figuren 16 × 32. Schrift intern nie kleiner als 8 px.
- `vite.config.ts` nutzt `base: './'`, damit der Build auf GitHub Pages läuft.

## Architektur
- `src/core/` und `src/cnc/` sind **reines TypeScript ohne Phaser**: Zeit, Wirtschaft, Aufträge, Personal, Speichern, CNC-Kern. Dieser Code muss ohne Grafik testbar sein.
- `src/scenes/` und `src/ui/` (Darstellung) lesen den Zustand des Kerns und schicken ihm Befehle. Spielregeln gehören nicht in Szenen.
- `src/art/`: Sprites als Pixelraster-Text plus Palette, beim Start zu Texturen gemalt (`createPixelTexture`).
- `src/audio/`: Sound und Musik über die Web-Audio-API (erst nach dem ersten Klick).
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
