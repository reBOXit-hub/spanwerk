import { coolantPrice, servicePrice } from '../cnc/upkeep';
import { formatMoney } from '../core/economy';
import type { Game } from '../core/game';
import { BREAKDOWN_REPAIR, CONDITION_LOW, COOLANT_FILL, COOLANT_LOW, SERVICE } from '../data/upkeep';
import { el } from './dom';
import { uiButton } from './warehouseViews';

/** Werkbank: Kühlschmierstoff, Wartung und Störungen. */

export const percent = (v: number) => `${Math.round(v * 100)} %`;

/** Farbe eines Balkens: unter der Grenze rot, knapp darüber gelb */
export function upkeepTone(value: number, limit: number): 'gut' | 'knapp' | 'schlecht' {
  return value < limit ? 'schlecht' : value < limit + 0.15 ? 'knapp' : 'gut';
}

export function upkeepView(game: Game, act: (result: { ok: boolean; message: string }) => void): HTMLElement {
  const box = el('div');
  const draw = () => {
    const { upkeep } = game.session;
    const run = (action: () => { ok: boolean; message: string }) => () => {
      const result = action();
      act(result);
      draw();
      box.prepend(el('div', result.ok ? 'pc-good' : 'pc-bad', result.message));
    };
    const row = (label: string, value: number, limit: number, effect: string, button: HTMLElement) => {
      const line = el('div', 'uk-row');
      const bar = el('div', 'uk-bar');
      const fill = el('div', upkeepTone(value, limit));
      fill.style.width = `${Math.round(value * 100)}%`;
      bar.append(fill);
      line.append(el('b', undefined, label), bar, el('b', undefined, percent(value)), button, el('span', 'pc-dim uk-effect', effect));
      return line;
    };
    const fill = uiButton(`Auffüllen: ${formatMoney(coolantPrice(upkeep))}, ${COOLANT_FILL.minutes} min`, run(() => game.refillCoolant()), 'go');
    fill.disabled = upkeep.coolant > 0.99;
    const service = uiButton(`Warten: ${formatMoney(servicePrice(upkeep))}, ${SERVICE.minutes} min`, run(() => game.serviceMachine()), 'go');
    service.disabled = upkeep.condition > 0.99;
    box.replaceChildren(
      el('div', 'pc-sub', game.session.machine.name),
      ...(upkeep.broken
        ? [
            el('div', 'pc-bad', 'Störung: Die Maschine steht. Ein angehaltenes Programm läuft nach der Reparatur weiter.'),
            uiButton(`Störung beheben: ${formatMoney(BREAKDOWN_REPAIR.euros)}, ${BREAKDOWN_REPAIR.minutes} min`, run(() => game.fixBreakdown()), 'go'),
          ]
        : []),
      row('KSS', upkeep.coolant, COOLANT_LOW, upkeep.coolant < COOLANT_LOW ? 'Zu wenig: Platten verschleißen schneller, Flächen werden rauer.' : 'Kühlt und schmiert gut.', fill),
      row('Zustand', upkeep.condition, CONDITION_LOW, upkeep.condition < CONDITION_LOW ? 'Ausfälle drohen. Warte die Maschine bald.' : 'Läuft zuverlässig. Crashs und Betriebsstunden nagen daran.', service),
    );
  };
  draw();
  return box;
}

export const UPKEEP_CSS = `
.uk-row { display:grid; grid-template-columns:42px 1fr 34px auto; gap:2px 6px; align-items:center; padding:4px 0; border-bottom:1px dotted #8a8379; }
.uk-effect { grid-column:2 / 5; }
.uk-bar { height:9px; padding:1px; background:#14110f; border:1px solid #5c6670; }
.uk-bar div { height:100%; }
.uk-bar .gut, .ws-upkeep .gut { background:#7ccf6a; }
.uk-bar .knapp, .ws-upkeep .knapp { background:#f2c230; }
.uk-bar .schlecht, .ws-upkeep .schlecht { background:#e0503c; }
.ws-upkeep { display:grid; grid-template-columns:auto 30px auto 30px; gap:0 3px; align-items:center; font-size:8px; line-height:9px; }
.ws-upkeep i { display:block; height:5px; padding:1px; background:#14110f; border:1px solid #5c6670; }
.ws-upkeep i div { height:100%; }
.ws-tip { position:absolute; left:4px; top:24px; width:140px; padding:4px 6px; color:#2b1f16; background:#f4efe6;
  border:1px solid #8a5a34; border-left:3px solid #f2c230; border-radius:4px; box-shadow:0 2px 4px #00000080; }
.ws-tip b { display:block; color:#8a5a34; }
.ws-tip[hidden] { display:none; }
`;
