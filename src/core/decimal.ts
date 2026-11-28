/**
 * Liest eine Zahl aus einer Texteingabe. Dezimalkomma und Dezimalpunkt sind
 * beide erlaubt („1,5“ und „1.5“), ebenso ein typografisches Minus („−2“).
 * Gibt null zurück, wenn der Text keine gültige Zahl ist.
 */
export function parseDecimal(text: string): number | null {
  const cleaned = text.trim().replace(/\s+/g, '').replace(/[−–]/g, '-').replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * Zeigt eine Zahl deutsch an: Dezimalkomma, höchstens `digits` Nachkommastellen,
 * ohne überflüssige Nullen (1,50 → „1,5“).
 */
export function formatDecimal(value: number, digits = 3): string {
  const rounded = Number(value.toFixed(digits));
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return String(normalized).replace('.', ',');
}
