/** Gemeinsame Bausteine der DIALOG-T-Oberfläche: Softkeys und DOM-Helfer. */

export interface Softkey {
  label: string;
  action?: () => void;
  disabled?: boolean;
  /** eingerastet (z. B. Markieren, Einzelsatz, aktiver Reiter) */
  active?: boolean;
}

/** Beschriftung ohne Zeilenumbrüche und Trennstriche, z. B. „Simu-\nlation“ → „Simulation“ (Kennung fürs Tutorial) */
export function keyName(label: string): string {
  return label.replace(/-\n(?=[a-zäöü])/g, '').replace(/-\n/g, '-').replace(/\n/g, ' ');
}

export const EMPTY: Softkey = { label: '' };
/** acht leere Softkeys */
export const NO_KEYS: Softkey[] = Array.from({ length: 8 }, () => EMPTY);

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
