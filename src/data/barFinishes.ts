/**
 * Lieferzustand von Rundmaterial: Wie die Oberfläche der Stange vom Händler kommt.
 * Gewalzt hat Walzhaut und Zunder und muss immer überdreht werden; gezogen und geschliffen
 * sind blank und maßhaltig und dürfen roh bleiben, wenn Maß und Oberfläche zur Zeichnung passen.
 */
export type BarFinish = 'gewalzt' | 'gezogen' | 'geschliffen';

export interface BarFinishData {
  id: BarFinish;
  /** Anzeigename, z. B. „gezogen“ */
  name: string;
  /** Mittenrauwert der unbearbeiteten Mantelfläche in µm */
  ra: number;
  /** Maßtoleranz der Stange */
  tolerance: string;
  /** Preisfaktor gegenüber dem Grundpreis */
  priceFactor: number;
  /** ein kurzer Satz für Händler und Lager */
  description: string;
}

export const BAR_FINISHES: Readonly<Record<BarFinish, BarFinishData>> = {
  gewalzt: {
    id: 'gewalzt', name: 'gewalzt', ra: 25, tolerance: '±0,5', priceFactor: 0.85,
    description: 'mit Walzhaut und Zunder, Maß ±0,5: muss immer überdreht werden',
  },
  gezogen: {
    id: 'gezogen', name: 'gezogen', ra: 1.6, tolerance: 'h9', priceFactor: 1,
    description: 'blank, gute Oberfläche, Maß h9',
  },
  geschliffen: {
    id: 'geschliffen', name: 'geschliffen', ra: 0.4, tolerance: 'h6', priceFactor: 1.4,
    description: 'sehr gute Oberfläche, Maß h6',
  },
};

export const FINISH_ORDER: readonly BarFinish[] = ['gewalzt', 'gezogen', 'geschliffen'];

/** Material aus älteren Spielständen hatte keine Angabe: Es galt als roh und musste überdreht werden. */
export const LEGACY_FINISH: BarFinish = 'gewalzt';

/** Lieferzustände je Werkstoff: Walzhaut mit Zunder gibt es nur bei Stahl, Kunststoff kommt nur blank */
const FINISHES_BY_MATERIAL: Readonly<Record<string, readonly BarFinish[]>> = {
  'EN-AW-2007': ['gezogen', 'geschliffen'],
  'EN-AW-6082': ['gezogen', 'geschliffen'],
  CuZn39Pb3: ['gezogen', 'geschliffen'],
  'POM-C': ['gezogen'],
};

export function finishesFor(materialId: string): readonly BarFinish[] {
  return FINISHES_BY_MATERIAL[materialId] ?? FINISH_ORDER;
}

/** Lieferzustand mit Rückfall für alte Spielstände und unbekannte Werte */
export function finishOf(value: unknown): BarFinish {
  return value === 'gewalzt' || value === 'gezogen' || value === 'geschliffen' ? value : LEGACY_FINISH;
}

/** „gezogen (h9, Ra 1,6)“ */
export function finishLabel(finish: BarFinish): string {
  const f = BAR_FINISHES[finish];
  return `${f.name} (${f.tolerance}, Ra ${String(f.ra).replace('.', ',')})`;
}
