import { buildPart, type PartSpec } from '../cnc/partBuilder';

/** Handgemachte Teile der ersten Kunden (Konzept Abschnitte 5 und 6). */
const SPECS: readonly PartSpec[] = [
  {
    id: 'hb-0042',
    name: 'Lagerbolzen',
    drawingNumber: 'HB-0042',
    material: 'C45',
    difficulty: 4,
    sections: [
      { diameter: 20, length: 22, fit: 'h11', ra: 1.6 },
      { diameter: 27, length: 10 },
      { diameter: 16, length: 10 },
    ],
    chamferFront: 1,
    chamferBack: 1,
    groove: { section: 0, offset: 4, width: 3, diameter: 18 },
  },
  {
    id: 'hb-0017',
    name: 'Anhängerbolzen',
    drawingNumber: 'HB-0017',
    material: 'S235JR',
    difficulty: 2,
    sections: [
      { diameter: 18, length: 30 },
      { diameter: 27, length: 8 },
    ],
    chamferFront: 1.5,
    chamferBack: 1,
  },
  {
    id: 'hb-0008',
    name: 'Zaunpfosten-Kappe',
    drawingNumber: 'HB-0008',
    material: 'S235JR',
    difficulty: 1,
    sections: [{ diameter: 28, length: 18 }],
    chamferFront: 1,
    chamferBack: 1,
  },
  {
    id: 'kb-0110',
    name: 'Distanzstück',
    drawingNumber: 'KB-0110',
    material: 'EN-AW-6082',
    difficulty: 2,
    sections: [{ diameter: 22, length: 25, ra: 1.6 }],
    chamferFront: 0.5,
    chamferBack: 0.5,
    generalRa: 1.6,
  },
  {
    id: 'kb-0123',
    name: 'Achsbolzen',
    drawingNumber: 'KB-0123',
    material: 'EN-AW-6082',
    difficulty: 4,
    sections: [
      { diameter: 12, length: 14, fit: 'h11', ra: 1.6 },
      { diameter: 22, length: 10 },
      { diameter: 14, length: 12, fit: 'h11', ra: 1.6 },
    ],
    chamferFront: 1,
    chamferBack: 1,
  },
  {
    id: 'sm-0301',
    name: 'Puffer',
    drawingNumber: 'SM-0301',
    material: 'CuZn39Pb3',
    difficulty: 3,
    sections: [
      { diameter: 8, length: 10, fit: 'h11', ra: 0.8 },
      { diameter: 14, length: 5, ra: 0.8 },
    ],
    chamferFront: 0.5,
    chamferBack: 0.5,
    generalRa: 1.6,
  },
];

export const ORDER_PARTS = SPECS.map(buildPart);
