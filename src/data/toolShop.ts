import { boringBar, drillLabel, type DrillKind, type ToolKind } from './tools';

/** Sortiment des Werkzeughändlers (Konzept Abschnitt 8). Preise sind Startwerte fürs Balancing. */
export type ToolCategory = 'Drehen außen' | 'Stechen' | 'Bohren' | 'Drehen innen' | 'Gewinde' | 'Fräsen' | 'Messmittel' | 'Spannmittel';

export interface ToolProduct {
  id: string;
  label: string;
  category: ToolCategory;
  price: number;
  use: string;
  /** Geometrie zum Bau des Werkzeugs; fehlt bei noch gesperrten Artikeln */
  spec?: { kind: ToolKind; insertAngle?: number; noseRadius?: number; cuttingWidth?: number; diameter?: number };
  /** Warum es das noch nicht gibt */
  locked?: string;
}

/** Preis einer Schneidplatte in € */
export const PLATE_PRICE: Readonly<Record<'drehen-aussen' | 'abstecher', number>> = { 'drehen-aussen': 15, abstecher: 18 };

const turning = (id: string, angle: number, rho: number, price: number, use: string): ToolProduct => ({
  id,
  label: `Drehmeißel außen, WSP ${angle}°, rε ${String(rho).replace('.', ',')}`,
  category: 'Drehen außen',
  price,
  use,
  spec: { kind: 'drehen-aussen', insertAngle: angle, noseRadius: rho },
});

const grooving = (id: string, width: number, price: number, use: string): ToolProduct => ({
  id,
  label: `Abstechwerkzeug ${String(width).replace('.', ',')} mm`,
  category: 'Stechen',
  price,
  use,
  spec: { kind: 'abstecher', cuttingWidth: width },
});

const drill = (kind: DrillKind, d: number, id: string, price: number, use: string): ToolProduct => ({
  id,
  label: drillLabel(kind, d),
  category: 'Bohren',
  price,
  use,
  spec: { kind, diameter: d },
});

const bar = (d: number, price: number, use: string): ToolProduct => ({
  id: `BOHRSTANGE_${d}`,
  label: boringBar(d, '').label,
  category: 'Drehen innen',
  price,
  use,
  spec: { kind: 'drehen-innen', diameter: d, insertAngle: 55, noseRadius: 0.4 },
});

const locked = (id: string, label: string, category: ToolCategory, price: number, why: string): ToolProduct => ({ id, label, category, price, use: '', locked: why });

const CYCLE = 'Lieferbar, sobald die Steuerung den Zyklus dafür hat.';

export const TOOL_PRODUCTS: readonly ToolProduct[] = [
  turning('SCHRUPPER_80', 80, 0.8, 95, 'Plandrehen und Längsdrehen schruppen'),
  turning('SCHRUPPER_80_12', 80, 1.2, 98, 'kräftig schruppen, große Radien'),
  turning('DREHER_80_04', 80, 0.4, 95, 'stabil schlichten bis an die Schulter'),
  turning('DREHER_55_08', 55, 0.8, 105, 'Allrounder für Konturen'),
  turning('DREHER_55_04', 55, 0.4, 105, 'schlichten, schlanke Konturen'),
  turning('SCHLICHTER_35', 35, 0.4, 110, 'schlichten, Konturen mit Freiwinkel'),
  turning('SCHLICHTER_35_02', 35, 0.2, 115, 'feine Ecken und kleine Radien'),
  turning('SCHLICHTER_35_08', 35, 0.8, 110, 'schlichten mit glatter Oberfläche'),
  grooving('STECHER_15', 1.5, 125, 'schmale Einstiche für Sicherungsringe'),
  grooving('STECHER_2', 2, 120, 'Einstiche ab 2 mm, sparsam abstechen'),
  grooving('ABSTECHER_3', 3, 120, 'abstechen und Einstiche ab 3 mm'),
  grooving('STECHER_4', 4, 130, 'breite Einstiche, große Durchmesser'),
  locked('RUND_12', 'Drehmeißel mit Rundplatte Ø 12', 'Drehen außen', 120, 'Lieferbar mit dem Konturdrehen.'),
  drill('anbohrer', 10, 'ANBOHRER_10', 38, 'anbohren, damit der Bohrer mittig läuft; kleine Fasen'),
  ...[5, 6, 8, 10, 12].map((d) => drill('bohrer', d, `BOHRER_${d}`, 6 + d, d <= 6 ? 'kleine Bohrungen, vorbohren' : 'Bohrungen in der Drehmitte')),
  drill('senker', 16, 'SENKER_16', 32, 'Fasen 90° an Bohrungen bis Ø 16, entgraten'),
  drill('senker', 20, 'SENKER_20', 38, 'Fasen 90° an Bohrungen bis Ø 20, entgraten'),
  locked('REIBAHLE_10', 'Reibahle Ø 10 H7', 'Bohren', 45, CYCLE),
  bar(8, 135, 'kleine Bohrungen ab Ø 10 innen drehen und anfasen'),
  bar(12, 150, 'Bohrungen ab Ø 16, stabiler und tiefer'),
  locked('GEWINDE_A60', 'Gewindedrehmeißel außen 60°', 'Gewinde', 150, CYCLE),
  locked('GEWINDE_I60', 'Gewindedrehmeißel innen 60°', 'Gewinde', 160, CYCLE),
  locked('SCHAFTFRAESER_8', 'Schaftfräser Ø 8', 'Fräsen', 55, 'Braucht angetriebene Werkzeuge an der Maschine.'),
  locked('BMS_25', 'Bügelmessschraube 0–25 mm', 'Messmittel', 90, 'Lieferbar, sobald Passungen bestellt werden.'),
  locked('BMS_50', 'Bügelmessschraube 25–50 mm', 'Messmittel', 90, 'Lieferbar, sobald Passungen bestellt werden.'),
  locked('WEICHE_BACKEN', 'Weiche Backen', 'Spannmittel', 60, 'Kommt mit den weichen Backen an der Maschine.'),
  locked('SPANNZANGEN', 'Spannzangensatz', 'Spannmittel', 480, 'Passt erst an eine neuere Maschine.'),
];

export function findProduct(id: string): ToolProduct | undefined {
  return TOOL_PRODUCTS.find((p) => p.id === id);
}
