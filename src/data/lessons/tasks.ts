import type { FieldTask, ProgramTask, StepTask } from '../../core/programTasks';
import { findPart } from '../parts';

/**
 * Programmieraufgaben der Lektionen: Anschlagbolzen, Distanzbolzen und die Zaunpfosten-Kappe.
 * Reihenfolge im Tutorial: erst schruppen, die Planfläche vor dem Mantel (steht das Teil zu weit heraus, nimmt
 * das Planen den Überstand weg, bevor längs geschruppt wird), danach schlichten. Wie die Schlichtschnitte
 * aufeinander folgen, ist egal; nur nicht schruppen, schlichten und dann wieder schruppen.
 */

const tool = (id: string, why: string): FieldTask => ({ key: 'tool', label: 'T (Werkzeug)', value: id, why });
const f = (key: string, label: string, value: number, why: string, min = value, max = value): FieldTask => ({ key, label, value, min, max, why });

const ROUGH = tool('SCHRUPPER_80', 'der Schrupper mit der 80°-Platte verträgt tiefe Schnitte');
const FINE = tool('SCHLICHTER_35', 'der Schlichter hat den kleinen Eckenradius für glatte Flächen');
const CONST_V: FieldTask = { key: 'speedMode', label: 'V / S', value: 'V', why: 'mit V bleibt die Schnittgeschwindigkeit an jedem Durchmesser gleich' };

/** Planen, erst grob: lässt 0,1 mm auf der Planfläche stehen */
function faceRough(XA: number, ZA: number): StepTask {
  return {
    id: 'plan-schruppen', label: 'Planen schruppen', kind: 'plan', machining: 'schruppen',
    fields: [
      ROUGH,
      f('F', 'F (Vorschub)', 0.25, 'zum Schruppen sind 0,15 bis 0,35 mm je Umdrehung üblich', 0.15, 0.35),
      CONST_V,
      f('speed', 'V (Schnittgeschwindigkeit)', 220, 'für diesen Stahl passen etwa 180 bis 280 m/min', 150, 280),
      f('X0', 'X0 (Start-Ø)', XA + 2, `der Schnitt beginnt außerhalb des Rohteils, also über Ø ${XA}`, XA, XA + 8),
      f('Z0', 'Z0 (Start Z)', ZA, 'hier beginnt das Material, so viel steht das Rohteil über Z0 hinaus', ZA, ZA + 1),
      // Z1 vor X1: Sonst steht kurz eine riesige Schnitttiefe da und die Vorschau meldet einen Crash
      f('Z1', 'Z1 (Ende Z)', 0, 'Z0 ist die fertige Planfläche'),
      f('X1', 'X1 (Fertig-Ø)', -1.6, 'ein Stück über die Mitte hinaus, −2 × Eckenradius 0,8, sonst bleibt ein Zapfen stehen', -3, -0.8),
      f('infeed', 'D (Zustellung)', 1, 'so viel nimmt jeder Schnitt weg', 0.3, 2.5),
      f('UZ', 'UZ (Aufmaß Z)', 0.1, 'das bleibt fürs Schlichten stehen', 0.05, 0.4),
    ],
  };
}

function turnRough(XA: number, X1: number, Z1: number, reach: string): StepTask {
  return {
    id: 'laengs-schruppen', label: `Ø ${X1} schruppen`, kind: 'laengs', machining: 'schruppen',
    fields: [
      ROUGH,
      f('F', 'F (Vorschub)', 0.25, 'zum Schruppen sind 0,15 bis 0,35 mm je Umdrehung üblich', 0.15, 0.35),
      CONST_V,
      f('speed', 'V (Schnittgeschwindigkeit)', 220, 'für diesen Stahl passen etwa 180 bis 280 m/min', 150, 280),
      f('X0', 'X0 (Start-Ø)', XA, 'das ist der Durchmesser des Rohteils', XA, XA + 2),
      f('Z0', 'Z0 (Start Z)', 0, 'der Absatz beginnt an der Planfläche', 0, 1),
      f('X1', 'X1 (Fertig-Ø)', X1, `die Zeichnung verlangt Ø ${X1}, und X ist immer ein Durchmesser`),
      f('Z1', 'Z1 (Ende Z)', Z1, reach, Z1 - 1, Z1 + 1),
      f('infeed', 'D (Zustellung)', 1.5, 'so tief geht ein Schnitt, gemessen am Radius', 0.5, 3),
      f('UX', 'UX (Aufmaß X)', 0.2, 'das bleibt fürs Schlichten stehen', 0.1, 0.5),
    ],
  };
}

function faceFine(XA: number, ZA: number): StepTask {
  return {
    id: 'plan-schlichten', label: 'Planen schlichten', kind: 'plan', machining: 'schlichten',
    fields: [
      FINE,
      f('F', 'F (Vorschub)', 0.1, 'kleiner Vorschub, glatte Fläche', 0.05, 0.16),
      CONST_V,
      f('speed', 'V (Schnittgeschwindigkeit)', 240, 'beim Schlichten darf es schneller drehen', 160, 290),
      f('X0', 'X0 (Start-Ø)', XA + 2, `der Schnitt beginnt außerhalb des Rohteils, also über Ø ${XA}`, XA, XA + 8),
      f('Z0', 'Z0 (Start Z)', ZA, 'hier beginnt das Material', 0.1, ZA + 1),
      f('Z1', 'Z1 (Ende Z)', 0, 'Z0 ist die fertige Planfläche'),
      f('X1', 'X1 (Fertig-Ø)', -0.8, 'bis knapp über die Mitte, −2 × Eckenradius 0,4', -2, -0.4),
    ],
  };
}

function turnFine(X0: number, X1: number, Z1: number, reach: string, chamfer = 0): StepTask {
  return {
    id: 'laengs-schlichten', label: chamfer > 0 ? `Ø ${X1} schlichten mit Fase` : `Ø ${X1} schlichten`, kind: 'laengs', machining: 'schlichten',
    fields: [
      FINE,
      f('F', 'F (Vorschub)', 0.1, 'kleiner Vorschub, glatte Fläche', 0.05, 0.16),
      CONST_V,
      f('speed', 'V (Schnittgeschwindigkeit)', 240, 'beim Schlichten darf es schneller drehen', 160, 290),
      f('X0', 'X0 (Start-Ø)', X0, 'hier steht das Material vor dem Schnitt', Math.min(X0, X1), X0 + 6),
      f('Z0', 'Z0 (Start Z)', 0, 'der Absatz beginnt an der Planfläche'),
      f('X1', 'X1 (Fertig-Ø)', X1, `die Zeichnung verlangt Ø ${X1}`),
      f('Z1', 'Z1 (Ende Z)', Z1, reach, Z1 - 1, Z1 + 1),
      ...(chamfer > 0
        ? [
            { key: 'edge0Mode', label: 'Kante 1', value: 'chamfer', why: 'die Zeichnung zeigt eine Fase und keinen Radius' } satisfies FieldTask,
            f('edge0Value', 'Kante 1 (Fase)', chamfer, `die Zeichnung verlangt vorne eine Fase von ${String(chamfer).replace('.', ',')} × 45°`),
          ]
        : []),
    ],
  };
}

function partOff(X1: number, Z0: number, why: string): StepTask {
  return {
    id: 'abstechen', label: 'Abstechen', kind: 'abstechen', machining: null,
    fields: [
      tool('ABSTECHER_3', 'der Abstecher hat eine 3 mm breite Schneide'),
      f('F', 'F (Vorschub)', 0.08, 'Abstechen geht langsam, 0,05 bis 0,1 mm je Umdrehung', 0.04, 0.1),
      { ...CONST_V, why: 'mit V bleibt die Schnittgeschwindigkeit gleich, solange der Ø kleiner wird' },
      f('speed', 'V (Schnittgeschwindigkeit)', 150, 'die schmale Klinge verträgt weniger als beim Drehen, etwa 140 bis 210 m/min', 140, 210),
      f('X1', 'X1 (Außen-Ø)', X1, 'von hier taucht der Abstecher ein, nicht kleiner als das Material', X1 - 8, X1 + 2),
      f('X2', 'X2 (Ziel-Ø)', 0, 'bis zur Mitte, dann fällt das Teil ab', -1, 0),
      f('Z0', 'Z0 (Kante)', Z0, why),
      f('XR', 'XR (Ø Reduzierung)', 3, 'ab diesem Ø dreht die Spindel langsamer, sonst würde sie zur Mitte hin hochdrehen', 2, 6),
      f('SR', 'SR (reduz. Drehzahl)', 500, 'mit 500 1/min fliegt das Teil zum Schluss nicht weg', 300, 800),
    ],
  };
}

/** Anschlagbolzen: Ø 20 × 30 aus Ø 25, nur eine Spannung */
export const BOLT: ProgramTask = {
  partId: 'anschlagbolzen',
  header: [
    f('XA', 'XA (Außen-Ø)', 25, 'so dick ist die Stange im Lager'),
    f('ZA', 'ZA (Rohteilbeginn)', 1, '1 mm Aufmaß zum Planen', 0.5, 2),
    f('ZB', 'ZB (Bearbeitungsmaß)', -38, 'hier fangen die Backen an, 30 mm Teil plus 3 mm Abstecher plus etwas Luft', -60, -36),
  ],
  steps: [
    faceRough(25, 1),
    turnRough(25, 20, -34, '30 mm Bolzen, 3 mm für den Abstecher und 1 mm Luft'),
    faceFine(25, 1),
    turnFine(25, 20, -34, '30 mm Bolzen, 3 mm für den Abstecher und 1 mm Luft'),
    partOff(25, -30, 'der Bolzen ist 30 mm lang, hier ist seine Rückseite'),
  ],
};

/** Distanzbolzen: Ø 20 × 40, Fasen an beiden Enden */
export const SPACER_1: ProgramTask = {
  partId: 'distanzbolzen',
  header: [
    f('XA', 'XA (Außen-Ø)', 25, 'so dick ist die Stange im Lager'),
    f('ZA', 'ZA (Rohteilbeginn)', 1, '1 mm Aufmaß zum Planen', 0.5, 2),
    f('ZB', 'ZB (Bearbeitungsmaß)', -48, 'hier fangen die Backen an, der Abstecher braucht davor noch Platz', -70, -46),
  ],
  steps: [
    faceRough(25, 1),
    turnRough(25, 20, -45, '40,2 mm Teil, 3 mm für den Abstecher und etwas Luft'),
    faceFine(25, 1),
    turnFine(25, 20, -45, '40,2 mm Teil, 3 mm für den Abstecher und etwas Luft', 1),
    partOff(25, -40.2, '40 mm laut Zeichnung und 0,2 mm Aufmaß für die zweite Seite'),
  ],
};

/** Rückseite: 0,2 mm planen, die Fase an der Außenkante macht derselbe Zyklus */
function backSide(partId: string, X: number, ZB: number, zbWhy: string, chamfer: number): ProgramTask {
  // Das Halbteil ist so lang wie das fertige Teil plus 0,2 mm Aufmaß; mit ZA 0,2 endet es bei −Länge
  const length = -Math.min(...(findPart(partId)?.outline ?? [{ z: 0 }]).map((p) => p.z));
  const text = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
  return {
    partId,
    header: [
      { key: 'workOffset', label: 'Nullpunkt', value: 'G54', why: 'wir nehmen immer G54 und setzen den Nullpunkt nach dem Umspannen neu' },
      f('XA', 'XA (Außen-Ø)', X, 'so dick ist das Teil jetzt'),
      f('ZA', 'ZA (Rohteilbeginn)', 0.2, '0,2 mm Aufmaß sind noch abzuplanen', 0.1, 0.5),
      f('ZI', 'ZI (Rohteilende)', -length, `das Halbteil ist ${text(length + 0.2)} mm lang: von ZA 0,2 bis ZI −${text(length)}, sonst rechnet die Simulation mit einem anderen Rohteil`, -length - 0.3, -length + 0.3),
      f('ZB', 'ZB (Bearbeitungsmaß)', ZB, zbWhy, ZB - 3, ZB + 3),
    ],
    steps: [
      {
        id: 'rueckseite', label: 'Rückseite planen mit Fase', kind: 'plan', machining: 'schlichten',
        fields: [
          FINE,
          f('F', 'F (Vorschub)', 0.1, 'kleiner Vorschub, glatte Fläche', 0.05, 0.16),
          CONST_V,
          f('speed', 'V (Schnittgeschwindigkeit)', 220, 'für diesen Stahl passen etwa 180 bis 280 m/min', 150, 290),
          f('X0', 'X0 (Start-Ø)', X, `genau der Durchmesser des Teils: An dieser Kante sitzt die Fase`),
          f('Z0', 'Z0 (Start Z)', 0.2, 'so viel Aufmaß steht noch', 0.1, 1),
          f('Z1', 'Z1 (Ende Z)', 0, 'Z0 ist die fertige Rückseite'),
          f('X1', 'X1 (Fertig-Ø)', -0.8, 'bis knapp über die Mitte, dann ist auch der Butzen weg', -2, -0.4),
          { key: 'edge2Mode', label: 'Kante 3', value: 'chamfer', why: 'die Zeichnung zeigt eine Fase und keinen Radius', names: { chamfer: 'Fase', radius: 'Radius' } },
          f('edge2Value', 'Kante 3 (Fase)', chamfer, `die Außenkante X0/Z1 bekommt die Fase von ${String(chamfer).replace('.', ',')} × 45°`),
        ],
      },
    ],
  };
}

export const SPACER_2: ProgramTask = backSide('distanzbolzen', 20, -10, '10 mm schauen heraus, das reicht zum Planen und für die Fase, und der Rest sitzt fest in den Backen', 1);

/** Zaunpfosten-Kappe HB-0008: Ø 28 × 18 aus S235JR Ø 30, Fasen an beiden Enden */
export const CAP_1: ProgramTask = {
  partId: 'hb-0008',
  header: [
    f('XA', 'XA (Außen-Ø)', 30, 'so dick ist die Stange, die du an die Maschine gebucht hast'),
    f('ZA', 'ZA (Rohteilbeginn)', 1, '1 mm Aufmaß zum Planen', 0.5, 2),
    f('ZB', 'ZB (Bearbeitungsmaß)', -26, 'hier fangen die Backen an, der Abstecher braucht davor noch Platz', -45, -24),
  ],
  steps: [
    faceRough(30, 1),
    turnRough(30, 28, -23, '18,2 mm Teil, 3 mm für den Abstecher und etwas Luft'),
    faceFine(30, 1),
    turnFine(30, 28, -23, '18,2 mm Teil, 3 mm für den Abstecher und etwas Luft', 1),
    partOff(30, -18.2, '18 mm laut Zeichnung und 0,2 mm Aufmaß für die zweite Seite'),
  ],
};

export const CAP_2: ProgramTask = backSide('hb-0008', 28, -9, 'das Teil ist nur 18,2 mm lang, rund 9 mm schauen heraus und der Rest steckt in den Backen', 1);

/** Bohrstange Ø 8: dreht Bohrungen ab Ø 10 innen */
const BAR = tool('BOHRSTANGE_8', 'die Bohrstange Ø 8 passt ab Bohrung Ø 10 hinein');

/** Lektion 9: Buchse Ø 22 × 20, Bohrung Ø 10 durch, innen Absatz Ø 14 × 6 mit Fase */
export const BUSH: ProgramTask = {
  partId: 'buchse',
  header: [
    f('XA', 'XA (Außen-Ø)', 25, 'so dick ist die Stange im Lager'),
    f('ZA', 'ZA (Rohteilbeginn)', 1, '1 mm Aufmaß zum Planen', 0.5, 2),
    f('ZB', 'ZB (Bearbeitungsmaß)', -30, 'hier fangen die Backen an: 20 mm Buchse, der Abstecher und Platz für die Bohrerspitze', -45, -28),
  ],
  steps: [
    faceRough(25, 1),
    turnRough(25, 22, -24, '20 mm Buchse, 3 mm für den Abstecher und 1 mm Luft'),
    faceFine(25, 1),
    turnFine(25, 22, -24, '20 mm Buchse, 3 mm für den Abstecher und 1 mm Luft', 1),
    {
      id: 'bohren', label: 'Bohren Ø 10 durch', kind: 'bohren', machining: null,
      fields: [
        tool('BOHRER_10', 'die Zeichnung verlangt eine Bohrung Ø 10, der Spiralbohrer bohrt genau seinen Ø'),
        f('F', 'F (Vorschub)', 0.15, 'HSS-Bohrer etwa 0,01 bis 0,02 × Ø, bei Ø 10 also 0,1 bis 0,2', 0.1, 0.2),
        CONST_V,
        f('speed', 'V (Schnittgeschwindigkeit)', 50, 'HSS verträgt in diesem Stahl nur 40 bis 60 m/min', 40, 60),
        f('Z0', 'Z0 (Planfläche)', 0, 'gebohrt wird von der fertigen Planfläche aus'),
        { key: 'depthMode', label: 'Tiefe', value: 'tiefe', why: 'beim Spiralbohrer gibt man die Tiefe Z1 ein', names: { tiefe: 'Tiefe Z1', durchmesser: 'Fasen-Ø' } },
        { key: 'depthRef', label: 'Bezug', value: 'schaft', why: 'bis Z1 soll der volle Ø reichen, die Spitze fährt noch tiefer', names: { spitze: 'Spitze', schaft: 'Schaft' } },
        f('Z1', 'Z1 (Endtiefe)', -24, 'durch die 20 mm Buchse und den Abstich, sonst bleibt beim Abstechen eine Wand stehen', -26, -23.5),
        f('infeed', 'D (Zustellung)', 10, 'ohne Innenkühlung höchstens 3 × Ø am Stück, dann entspänen', 5, 15),
        { key: 'peck', label: 'Zwischen', value: 'entspaenen', why: 'nur ganz heraus fallen die Späne aus dem Loch', names: { entspaenen: 'Entspänen', spanbruch: 'Spanbruch' } },
      ],
    },
    {
      id: 'innen-schruppen', label: 'Innen Ø 14 schruppen', kind: 'laengs', machining: 'schruppen', position: 'innen',
      fields: [
        BAR,
        f('F', 'F (Vorschub)', 0.1, 'die dünne Bohrstange verträgt nur wenig Vorschub', 0.05, 0.15),
        CONST_V,
        f('speed', 'V (Schnittgeschwindigkeit)', 200, 'innen etwas langsamer als außen', 150, 260),
        f('X0', 'X0 (Bohrungs-Ø)', 10, 'innen ist X0 die vorhandene Bohrung'),
        f('Z0', 'Z0 (Start Z)', 0, 'der Absatz beginnt an der Planfläche'),
        f('X1', 'X1 (Innen-Ø)', 14, 'die Zeichnung verlangt innen Ø 14'),
        f('Z1', 'Z1 (Ende Z)', -6, 'der Absatz ist 6 mm tief'),
        f('infeed', 'D (Zustellung)', 1, 'die Bohrstange Ø 8 schafft etwa 1 mm je Schnitt', 0.4, 1),
        f('UX', 'UX (Aufmaß X)', 0.1, 'das bleibt fürs Schlichten stehen', 0.05, 0.3),
        f('UZ', 'UZ (Aufmaß Z)', 0.1, 'das bleibt fürs Schlichten stehen', 0.05, 0.3),
      ],
    },
    {
      id: 'innen-schlichten', label: 'Innen Ø 14 schlichten mit Fase', kind: 'laengs', machining: 'schlichten', position: 'innen',
      fields: [
        BAR,
        f('F', 'F (Vorschub)', 0.08, 'kleiner Vorschub, glatte Bohrung', 0.04, 0.12),
        CONST_V,
        f('speed', 'V (Schnittgeschwindigkeit)', 220, 'beim Schlichten darf es schneller drehen', 150, 280),
        f('X0', 'X0 (Bohrungs-Ø)', 10, 'innen ist X0 die vorhandene Bohrung'),
        f('Z0', 'Z0 (Start Z)', 0, 'der Absatz beginnt an der Planfläche'),
        f('X1', 'X1 (Innen-Ø)', 14, 'die Zeichnung verlangt innen Ø 14'),
        f('Z1', 'Z1 (Ende Z)', -6, 'der Absatz ist 6 mm tief'),
        { key: 'edge0Mode', label: 'Kante 1', value: 'chamfer', why: 'an der Öffnung sitzt eine Fase', names: { chamfer: 'Fase', radius: 'Radius' } },
        f('edge0Value', 'Kante 1 (Fase)', 0.5, 'die Zeichnung verlangt an der Bohrung 0,5 × 45°'),
      ],
    },
    partOff(25, -20, 'die Buchse ist 20 mm lang, hier ist ihre Rückseite'),
  ],
};

/** Kontur-Element als Prüffelder: X und Z, Übergang als Radius */
function element(k: number, X: number, Z: number, why: string, radius = 0): FieldTask[] {
  return [
    f(`e${k}X`, `E${k} X`, X, why),
    f(`e${k}Z`, `E${k} Z`, Z, why),
    ...(radius > 0
      ? [
          { key: `e${k}tMode`, label: `E${k} Übergang`, value: 'radius', why: 'die Zeichnung zeigt in der Ecke einen Radius', names: { chamfer: 'Fase', radius: 'Radius' } } satisfies FieldTask,
          f(`e${k}tValue`, `E${k} Radius`, radius, `R${radius} in der Ecke laut Zeichnung`),
        ]
      : []),
  ];
}

/** Die Kontur des Kegelzapfens: Kegel Ø 12 → 16, Zylinder bis −18, Hohlkehle R2, Schulter auf Ø 22 */
function coneElements(): FieldTask[] {
  return [
    f('elementCount', 'Elemente', 4, 'Kegel, Zylinder, Schulter und der Absatz Ø 22: vier Geraden'),
    ...element(1, 16, -10, 'der Kegel geht von Ø 12 an der Planfläche auf Ø 16 bei Z −10'),
    ...element(2, 16, -18, 'der Zylinder Ø 16 endet an der Schulter bei Z −18', 2),
    ...element(3, 22, -18, 'die Schulter geht senkrecht hoch auf Ø 22'),
    ...element(4, 22, -31, '28 mm Teil, 3 mm für den Abstecher'),
  ];
}

/** Lektion Konturdrehen: Kegelzapfen, eine Kontur, daran geschruppt und geschlichtet */
export const CONE: ProgramTask = {
  partId: 'kegelzapfen',
  header: [
    f('XA', 'XA (Außen-Ø)', 25, 'so dick ist die Stange im Lager'),
    f('ZA', 'ZA (Rohteilbeginn)', 1, '1 mm Aufmaß zum Planen', 0.5, 2),
    f('ZB', 'ZB (Bearbeitungsmaß)', -34, 'hier fangen die Backen an: 28 mm Zapfen, der Abstecher und etwas Luft', -50, -33),
  ],
  steps: [
    faceRough(25, 1),
    {
      id: 'kontur', label: 'Kontur', kind: 'kontur', machining: null,
      fields: [
        f('X0', 'X0 (Start-Ø)', 12, 'die Kontur beginnt an der Planfläche mit dem kleinen Kegel-Ø 12'),
        f('Z0', 'Z0 (Start Z)', 0, 'die Kontur beginnt an der fertigen Planfläche'),
        ...coneElements(),
      ],
    },
    {
      id: 'kontur-schruppen', label: 'Abspanen Kontur schruppen', kind: 'konturabspanen', machining: 'schruppen',
      fields: [
        ROUGH,
        f('F', 'F (Vorschub)', 0.25, 'zum Schruppen sind 0,15 bis 0,35 mm je Umdrehung üblich', 0.15, 0.35),
        CONST_V,
        f('speed', 'V (Schnittgeschwindigkeit)', 220, 'für diesen Stahl passen etwa 180 bis 280 m/min', 150, 280),
        f('XA', 'XA (Rohteil-Ø)', 25, 'von der Stange Ø 25 aus wird geschruppt'),
        f('infeed', 'D (Zustellung)', 1.5, 'so tief geht ein Schnitt, gemessen am Radius', 0.5, 3),
        f('UX', 'UX (Aufmaß X)', 0.2, 'das bleibt fürs Schlichten stehen', 0.1, 0.4),
        f('UZ', 'UZ (Aufmaß Z)', 0.1, 'das bleibt fürs Schlichten stehen', 0.05, 0.3),
      ],
    },
    {
      id: 'kontur-schlichten', label: 'Abspanen Kontur schlichten', kind: 'konturabspanen', machining: 'schlichten',
      fields: [
        FINE,
        f('F', 'F (Vorschub)', 0.1, 'kleiner Vorschub, glatte Fläche', 0.05, 0.16),
        CONST_V,
        f('speed', 'V (Schnittgeschwindigkeit)', 240, 'beim Schlichten darf es schneller drehen', 160, 290),
      ],
    },
    faceFine(25, 1),
    partOff(25, -28, 'der Zapfen ist 28 mm lang, hier ist seine Rückseite'),
  ],
};

/** Lektion „Einstich“: eine Nut in einem freien Programm (ohne Zeichnung, Rohteil Ø 25), erst schruppen, dann schlichten */
const GROOVE_TOOL = tool('ABSTECHER_3', 'das Stechwerkzeug ist 3 mm breit und sticht gerade ins Material');
const GROOVE_PLACE = [
  f('X1', 'X1 (Außen-Ø)', 25, 'die Nut beginnt am Rohteil-Ø 25'),
  f('X2', 'X2 (Grund-Ø)', 20, 'so tief geht die Nut, X ist immer ein Durchmesser'),
  f('Z0', 'Z0 (Kante)', -10, 'die rechte Kante der Nut liegt 10 mm hinter der Planfläche'),
  f('B', 'B (Breite)', 4, 'die Nut ist 4 mm breit und damit breiter als die 3-mm-Schneide'),
];
export const GROOVE: ProgramTask = {
  partId: '',
  header: [],
  steps: [
    {
      id: 'einstich', label: 'Einstich schruppen', kind: 'einstechen', machining: 'schruppen',
      fields: [
        GROOVE_TOOL,
        f('F', 'F (Vorschub)', 0.08, 'beim Stechen ist die Schneide ganz im Eingriff, darum wenig Vorschub', 0.04, 0.15),
        ...GROOVE_PLACE,
        f('infeed', 'D (Tiefe je Stich)', 0, '2,5 mm tief schafft der Stecher in einem Zug', 0, 2.5),
        f('UX', 'UX (Aufmaß Grund)', 0.2, 'das bleibt am Grund fürs Schlichten stehen', 0.1, 0.3),
        f('UZ', 'UZ (Aufmaß Wände)', 0.2, 'das bleibt an beiden Wänden stehen; 4 − 2 · 0,2 = 3,6 mm, die Schneide passt noch hinein', 0.1, 0.3),
      ],
    },
    {
      id: 'einstich-schlichten', label: 'Einstich schlichten', kind: 'einstechen', machining: 'schlichten',
      fields: [
        GROOVE_TOOL,
        f('F', 'F (Vorschub)', 0.05, 'beim Schlichten wenig Vorschub, dann werden Wände und Grund glatt', 0.03, 0.1),
        ...GROOVE_PLACE,
      ],
    },
  ],
};

/** Lektion „Stechen an der Kontur“: Nut mit 45°-Flanken in einem freien Programm (Rohteil Ø 25) */
export const CONTOUR_GROOVE: ProgramTask = {
  partId: '',
  header: [],
  steps: [
    {
      id: 'kontur', label: 'Kontur der Nut', kind: 'kontur', machining: null,
      fields: [
        f('X0', 'X0 (Start-Ø)', 25, 'die Nut beginnt oben am Rohteil-Ø 25'),
        f('Z0', 'Z0 (Start Z)', -8, 'die rechte obere Kante der Nut liegt 8 mm hinter der Planfläche'),
        f('elementCount', 'Elemente', 3, 'rechte Flanke, Grund und linke Flanke: drei Geraden'),
        ...element(1, 19, -11, 'die rechte Flanke fällt unter 45° auf den Grund Ø 19: 3 mm tief, 3 mm nach links'),
        ...element(2, 19, -15, 'der Grund ist 4 mm breit'),
        ...element(3, 25, -18, 'die linke Flanke steigt unter 45° wieder auf Ø 25'),
      ],
    },
    {
      id: 'stechen-schruppen', label: 'Stechen Kontur schruppen', kind: 'konturstechen', machining: 'schruppen',
      fields: [
        tool('ABSTECHER_3', 'der Stechmeißel ist 3 mm breit und passt in den 4 mm breiten Grund'),
        f('F', 'F (Vorschub)', 0.08, 'beim Stechen ist die ganze Schneide im Eingriff, darum wenig Vorschub', 0.04, 0.12),
        f('XA', 'XA (Rohteil-Ø)', 25, 'eingestochen wird vom Rohteil-Ø 25 aus'),
        f('UX', 'UX (Aufmaß X)', 0.1, 'das bleibt am Grund fürs Schlichten stehen', 0.05, 0.3),
        f('UZ', 'UZ (Aufmaß Z)', 0.1, 'das bleibt an den Flanken fürs Schlichten stehen', 0.05, 0.3),
      ],
    },
    {
      id: 'stechen-schlichten', label: 'Stechen Kontur schlichten', kind: 'konturstechen', machining: 'schlichten',
      fields: [
        tool('ABSTECHER_3', 'derselbe Stechmeißel fährt die Flanken mit seinen Ecken nach'),
        f('F', 'F (Vorschub)', 0.05, 'zum Schlichten noch feiner', 0.03, 0.08),
      ],
    },
  ],
};

/** Gewindebolzen M12 × 1,75: Vor dem Gewinde wird der Bolzen etwas unter Nenn-Ø gedreht (6g: 11,70 bis 11,97) */
export const THREAD_MAJOR = 11.85;

/** Freistich DIN 76 für den Gewindebolzen */
const UNDERCUT: StepTask = {
  id: 'freistich', label: 'Freistich DIN 76', kind: 'freistich', machining: null,
  fields: [
    FINE,
    f('F', 'F (Vorschub)', 0.08, 'die spitze Platte fährt die Form des Freistichs ab, darum wenig Vorschub', 0.04, 0.12),
    CONST_V,
    f('speed', 'V (Schnittgeschwindigkeit)', 180, 'etwas weniger als beim Schlichten, etwa 120 bis 240 m/min', 120, 240),
    { key: 'form', label: 'Form', value: 'DIN76', why: 'am Ende eines Gewindes sitzt ein Gewindefreistich nach DIN 76', names: { DIN76: 'DIN 76', E: 'DIN 509-E', F: 'DIN 509-F' } },
    f('X0', 'X0 (Ø am Freistich)', 12, 'bei DIN 76 ist das der Nenn-Ø des Gewindes, also 12'),
    f('Z0', 'Z0 (Planschulter)', -18, 'die Schulter zum Ø 20 liegt bei Z −18'),
    f('P', 'P (Steigung)', 1.75, 'M12 hat die Regelsteigung 1,75 mm, daraus folgen die Maße des Freistichs'),
  ],
};

/** Außengewinde M12 × 1,75 */
const THREAD: StepTask = {
  id: 'gewinde', label: 'Gewinde M12', kind: 'gewinde', machining: null,
  fields: [
    tool('GEWINDE_A60', 'der Gewindedrehmeißel hat die 60°-Spitze für metrische Gewinde'),
    f('speed', 'S (Drehzahl)', 800, 'beim Gewinde fährt die Achse mit voller Steigung, darum lieber langsam, etwa 400 bis 1500 1/min', 400, 1500),
    f('P', 'P (Steigung)', 1.75, 'M12 hat die Regelsteigung 1,75 mm'),
    f('X0', 'X0 (Nenn-Ø)', 12, 'der Nenn-Ø von M12'),
    f('Z0', 'Z0 (Anfang)', 0, 'das Gewinde beginnt an der Planfläche', 0, 2),
    f('Z1', 'Z1 (Ende)', -14, 'das Gewinde endet im Freistich, der von Z −11,9 bis −18 reicht', -16, -12.5),
    f('H1', 'H1 (Gewindetiefe)', 1.07, 'nach ISO ist die Tiefe außen 0,613 × P, bei 1,75 also 1,07 mm', 1.04, 1.1),
    f('cuts', 'NR (Schnitte)', 12, 'die Gewindeplatte verträgt nur etwa 0,3 mm je Schnitt, bei 1,07 mm Tiefe also rund 12 Schnitte', 10, 16),
    { key: 'infeedMode', label: 'Zustellung', value: 'degressiv', why: 'degressiv nimmt jeder Schnitt gleich viel Span, die Zustellung wird kleiner', names: { degressiv: 'degressiv', linear: 'linear' } },
    f('idle', 'NN (Leerschnitte)', 1, 'ein Leerschnitt auf voller Tiefe glättet die Flanken', 0, 2),
  ],
};

/** Lektion „Gewinde drehen“: Gewindebolzen M12 aus Ø 25. Die Außenform bereitet Heinz vor, Freistich und Gewinde schreibt der Spieler. */
export const THREAD_BOLT: ProgramTask = {
  partId: 'gewindebolzen',
  header: [
    f('XA', 'XA (Außen-Ø)', 25, 'so dick ist die Stange im Lager'),
    f('ZA', 'ZA (Rohteilbeginn)', 1, '1 mm Aufmaß zum Planen', 0.5, 2),
    f('ZB', 'ZB (Bearbeitungsmaß)', -34, 'hier fangen die Backen an: 28 mm Bolzen, 3 mm Abstecher und etwas Luft', -50, -33),
  ],
  steps: [
    faceRough(25, 1),
    { ...turnRough(25, 20, -32, '28 mm Bolzen, 3 mm für den Abstecher und 1 mm Luft'), id: 'schruppen-20' },
    { ...turnRough(20, THREAD_MAJOR, -18, 'der Gewindezapfen ist 18 mm lang'), id: 'schruppen-12', label: `Ø ${THREAD_MAJOR} schruppen` },
    faceFine(25, 1),
    { ...turnFine(20, THREAD_MAJOR, -18, 'der Gewindezapfen ist 18 mm lang', 1), id: 'schlichten-12' },
    {
      ...turnFine(25, 20, -32, '28 mm Bolzen, 3 mm für den Abstecher und 1 mm Luft'),
      id: 'schlichten-20',
      fields: turnFine(25, 20, -32, '28 mm Bolzen, 3 mm für den Abstecher und 1 mm Luft').fields.map((x) => (x.key === 'Z0' ? f('Z0', 'Z0 (Start Z)', -18, 'der Ø 20 beginnt an der Schulter') : x)),
    },
    UNDERCUT,
    THREAD,
    partOff(25, -28, 'der Bolzen ist 28 mm lang, hier ist seine Rückseite'),
  ],
};

/** Was Heinz vorbereitet: alles außer Freistich und Gewinde */
export const THREAD_PREPARED: ProgramTask = { ...THREAD_BOLT, steps: THREAD_BOLT.steps.filter((t) => t.kind !== 'freistich' && t.kind !== 'gewinde') };

/**
 * Lektion „Konturen innen“: Innenkegel in einem freien Programm (Rohteil Ø 25 ab ZA 1). Erst bohren,
 * dann die Kontur in der Bohrung, darunter Abspanen mit der Bohrstange, schruppen und schlichten.
 */
export const INNER_CONE: ProgramTask = {
  partId: '',
  header: [],
  steps: [
    {
      id: 'bohren', label: 'Bohren Ø 10', kind: 'bohren', machining: null,
      fields: [
        tool('BOHRER_10', 'erst braucht die Bohrstange Platz: Sie passt ab Bohrung Ø 10 hinein'),
        f('F', 'F (Vorschub)', 0.15, 'HSS-Bohrer etwa 0,01 bis 0,02 × Ø, bei Ø 10 also 0,1 bis 0,2', 0.1, 0.2),
        CONST_V,
        f('speed', 'V (Schnittgeschwindigkeit)', 50, 'HSS verträgt in diesem Stahl nur 40 bis 60 m/min', 40, 60),
        f('Z0', 'Z0 (Planfläche)', 1, 'geplant wird in dieser Übung nicht: Das Rohteil beginnt bei ZA 1'),
        { key: 'depthMode', label: 'Tiefe', value: 'tiefe', why: 'beim Spiralbohrer gibt man die Tiefe Z1 ein', names: { tiefe: 'Tiefe Z1', durchmesser: 'Fasen-Ø' } },
        { key: 'depthRef', label: 'Bezug', value: 'schaft', why: 'bis Z1 soll der volle Ø reichen, die Spitze fährt noch tiefer', names: { spitze: 'Spitze', schaft: 'Schaft' } },
        f('Z1', 'Z1 (Endtiefe)', -16, 'tiefer als der Kegel und der Ø 12 dahinter, damit die Bohrstange unten frei ist', -20, -14),
        f('infeed', 'D (Zustellung)', 10, 'ohne Innenkühlung höchstens 3 × Ø am Stück, dann entspänen', 5, 15),
        { key: 'peck', label: 'Zwischen', value: 'entspaenen', why: 'nur ganz heraus fallen die Späne aus dem Loch', names: { entspaenen: 'Entspänen', spanbruch: 'Spanbruch' } },
      ],
    },
    {
      id: 'kontur', label: 'Kontur innen', kind: 'kontur', machining: null, position: 'innen',
      fields: [
        { key: 'position', label: 'Lage', value: 'innen', why: 'die Kontur liegt in der Bohrung', names: { aussen: 'außen', innen: 'innen' } },
        f('X0', 'X0 (Start-Ø)', 18, 'der Kegel beginnt vorne mit Ø 18'),
        f('Z0', 'Z0 (Start Z)', 1, 'vorne am Rohteil bei ZA 1'),
        f('elementCount', 'Elemente', 2, 'der Kegel und der Ø 12 dahinter: zwei Geraden'),
        ...element(1, 12, -7, 'der Kegel wird auf 8 mm Länge von Ø 18 auf Ø 12 enger'),
        ...element(2, 12, -10, 'dahinter geht es noch 3 mm mit Ø 12 weiter'),
      ],
    },
    {
      id: 'innen-schruppen', label: 'Abspanen innen schruppen', kind: 'konturabspanen', machining: 'schruppen',
      fields: [
        tool('BOHRSTANGE_8', 'die Bohrstange Ø 8 dreht in der Bohrung'),
        f('F', 'F (Vorschub)', 0.1, 'die dünne Bohrstange verträgt nur wenig Vorschub', 0.05, 0.15),
        CONST_V,
        f('speed', 'V (Schnittgeschwindigkeit)', 200, 'Automatenstahl verträgt mit Hartmetall 200 bis 300 m/min, innen nimmt man eher wenig', 180, 260),
        f('XA', 'XA (Bohrungs-Ø)', 10, 'innen ist XA die vorhandene Bohrung, von dort wird nach außen geschruppt'),
        f('infeed', 'D (Zustellung)', 0.8, 'die Bohrstange Ø 8 schafft etwa 1 mm je Schnitt', 0.4, 1),
        f('UX', 'UX (Aufmaß X)', 0.2, 'das bleibt fürs Schlichten stehen', 0.1, 0.3),
        f('UZ', 'UZ (Aufmaß Z)', 0.1, 'das bleibt fürs Schlichten stehen', 0.05, 0.3),
      ],
    },
    {
      id: 'innen-schlichten', label: 'Abspanen innen schlichten', kind: 'konturabspanen', machining: 'schlichten',
      fields: [
        tool('BOHRSTANGE_8', 'dieselbe Bohrstange fährt die Kontur auf Fertigmaß'),
        f('F', 'F (Vorschub)', 0.06, 'zum Schlichten wenig Vorschub, dann wird der Kegel glatt', 0.03, 0.1),
        CONST_V,
        f('speed', 'V (Schnittgeschwindigkeit)', 220, 'beim Schlichten darf es etwas schneller drehen', 200, 280),
      ],
    },
  ],
};

/**
 * Lektion „Gewindebohren“: M8 in einem freien Programm (Rohteil Ø 25 ab ZA 1). Erst das Kernloch Ø 6,8,
 * dann „Gewinde mittig“ mit dem Gewindebohrer.
 */
export const TAP_M8: ProgramTask = {
  partId: '',
  header: [],
  steps: [
    {
      id: 'kernloch', label: 'Kernloch Ø 6,8', kind: 'bohren', machining: null,
      fields: [
        tool('BOHRER_6_8', 'Kernloch für M8: Nenn-Ø minus Steigung, 8 − 1,25 = 6,75, gebohrt wird Ø 6,8'),
        f('F', 'F (Vorschub)', 0.1, 'HSS-Bohrer etwa 0,01 bis 0,02 × Ø, bei Ø 6,8 also 0,07 bis 0,14', 0.07, 0.14),
        CONST_V,
        f('speed', 'V (Schnittgeschwindigkeit)', 50, 'HSS verträgt in diesem Stahl nur 40 bis 60 m/min', 40, 60),
        f('Z0', 'Z0 (Planfläche)', 1, 'geplant wird in dieser Übung nicht: Das Rohteil beginnt bei ZA 1'),
        { key: 'depthMode', label: 'Tiefe', value: 'tiefe', why: 'beim Spiralbohrer gibt man die Tiefe Z1 ein', names: { tiefe: 'Tiefe Z1', durchmesser: 'Fasen-Ø' } },
        { key: 'depthRef', label: 'Bezug', value: 'schaft', why: 'bis Z1 soll der volle Ø reichen', names: { spitze: 'Spitze', schaft: 'Schaft' } },
        f('Z1', 'Z1 (Endtiefe)', -16, 'das Gewinde reicht bis Z −11, der Anschnitt 2,5 Gänge (3,1 mm) tiefer, dazu etwas Luft', -20, -15),
        f('infeed', 'D (Zustellung)', 8, 'ohne Innenkühlung höchstens 3 × Ø am Stück, dann entspänen', 4, 20),
        { key: 'peck', label: 'Zwischen', value: 'entspaenen', why: 'nur ganz heraus fallen die Späne aus dem Loch', names: { entspaenen: 'Entspänen', spanbruch: 'Spanbruch' } },
      ],
    },
    {
      id: 'gewinde-mittig', label: 'Gewinde M8 mittig', kind: 'gewindebohren', machining: null,
      fields: [
        tool('GEWINDEBOHR_M8', 'der Gewindebohrer M8 schneidet das Gewinde in einem Zug'),
        f('speed', 'S (Drehzahl)', 400, 'Gewindebohren langsam, die Achse fährt mit der vollen Steigung', 200, 600),
        f('P', 'P (Steigung)', 1.25, 'M8 hat die Regelsteigung 1,25 mm'),
        f('Z0', 'Z0 (Planfläche)', 1, 'das Gewinde beginnt vorne am Rohteil'),
        f('Z1', 'Z1 (Gewindeende)', -11, 'das volle Gewinde soll 12 mm tief sein: 1 − 12 = −11', -11.5, -10.5),
      ],
    },
  ],
};
