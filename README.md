# SPANWERK

Eine gemütliche 2D-Aufbausimulation im Browser: Du lernst dialoggeführtes CNC-Drehen und baust aus einer Garage mit einer alten Drehmaschine eine automatisierte Lohnfertigung auf.

Das komplette Spielkonzept steht in [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md).

## Starten

Voraussetzung: [Node.js](https://nodejs.org/) (Version 22 oder neuer).

```bash
npm install      # einmalig: Pakete installieren
npm run dev      # lokalen Server starten, dann http://localhost:5173 öffnen
npm test         # Tests ausführen
npm run build    # fertige Version nach dist/ bauen
```

## Technik

TypeScript, Vite, Phaser 4, Vitest. Alle Grafiken, Sounds und Musik werden im Code erzeugt. Das Spiel enthält keine Bild- oder Audiodateien.

## Hinweis

SPANWERK ist von dialoggeführten CNC-Steuerungen inspiriert, hat aber **keine Verbindung zur Siemens AG**. SINUMERIK und ShopTurn sind Marken der Siemens AG. Die Steuerung im Spiel heißt „DIALOG-T“ und ist frei erfunden. Alle Firmen-, Kunden- und Herstellernamen sind fiktiv. Die Schnittwerte im Spiel sind Spielwerte und keine Freigabe für echte Maschinen. Das Spiel ersetzt keine Ausbildung und keine Unterweisung an echten Maschinen.
