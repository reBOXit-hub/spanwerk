/**
 * Marktstellung der Werkstatt (Konzept Abschnitt 14): Sie wächst mit pünktlichen, fehlerfreien
 * Lieferungen. Gerechnet wird intern mit Punkten von 0 bis 10, gezeigt werden nur die Stufen.
 */
export interface StandingLevel {
  /** ab so vielen Punkten */
  from: number;
  name: string;
}

export const STANDING_LEVELS: readonly StandingLevel[] = [
  { from: 0, name: 'Neu am Markt' },
  { from: 0.4, name: 'Geheimtipp im Ort' },
  { from: 1, name: 'Zuverlässige Werkstatt' },
  { from: 2, name: 'Gefragter Zulieferer' },
  { from: 3.5, name: 'In der Region bekannt' },
  { from: 5, name: 'Etablierter Fertiger' },
  { from: 6.5, name: 'Überregional gefragt' },
  { from: 8, name: 'Geschätzter Spezialist' },
  { from: 9.5, name: 'Renommiertes Unternehmen' },
];
