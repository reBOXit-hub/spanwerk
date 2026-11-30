/** Eigene Zeichen für die sechs Bedientasten der DIALOG-T, aus Code gezeichnet (14 × 14). */
const NS = 'http://www.w3.org/2000/svg';

const SHAPES: Readonly<Record<string, string>> = {
  // Achskreuz mit vier Pfeilen
  JOG: '<path d="M7 1 9 4H7.8V6.2H10V5L13 7 10 9V7.8H7.8V10H9L7 13 5 10H6.2V7.8H4V9L1 7 4 5V6.2H6.2V4H5Z" fill="currentColor"/>',
  // ein Balken, dann Halt
  '1S': '<path d="M1 6H7V4L11 7 7 10V8H1Z" fill="currentColor"/><rect x="11.4" y="2.5" width="1.6" height="9" fill="currentColor"/>',
  // Programm läuft durch
  AUTO: '<rect x="1.5" y="1.5" width="6" height="11" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3 4.2H6M3 6.6H6M3 9H6" stroke="currentColor"/><path d="M8.6 4 13 7 8.6 10Z" fill="currentColor"/>',
  // Ordner
  PM: '<path d="M1 3H5.4L6.8 4.6H13V11.6H1Z" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3 7.4H11M3 9.4H8" stroke="currentColor"/>',
  // Arbeitsplan
  PRG: '<rect x="2" y="1.5" width="10" height="11" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M4 4.3H5M4 7H5M4 9.7H5M6.2 4.3H10M6.2 7H10M6.2 9.7H10" stroke="currentColor"/>',
  // Drehmeißel mit Maßpfeil
  OFS: '<path d="M3 1.5H7.5V7.5L5 11 2.4 8.6Z" fill="currentColor"/><path d="M9.5 2H13M9.5 11H13M11.2 2.6V10.4" stroke="currentColor" fill="none"/><path d="M11.2 2 10 4H12.4ZM11.2 11 10 9H12.4Z" fill="currentColor"/>',
};

export function modeIcon(label: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 14 14');
  svg.setAttribute('class', 'dt-mode-icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = SHAPES[label] ?? '';
  return svg;
}
