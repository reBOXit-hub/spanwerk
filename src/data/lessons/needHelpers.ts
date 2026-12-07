import { findTool } from '../../cnc/toolTable';
import type { ToolEntry } from '../../cnc/toolTable';
import { effectiveDiameterOffset, WEAR_WARNING } from '../../cnc/wear';
import type { Game } from '../../core/game';
import { missingTools, partMaxDiameter, type Order, type OrderStatus } from '../../core/orders';
import { plateType } from '../../core/toolStore';
import type { StepContext } from '../../core/tutorial';
import { findPart, type PartDefinition, type PartFeature } from '../parts';

/** Bausteine für die Lektionen bei Bedarf: Wann ist es so weit, und um welches Werkzeug geht es? */

/** Anfragen und Aufträge, die noch zu machen sind */
const OPEN: readonly OrderStatus[] = ['anfrage', 'angenommen', 'maschine'];

/** Erster offener Auftrag (oder Anfrage), auf den die Bedingung passt */
export function openOrder(game: Game, test: (part: PartDefinition, order: Order) => boolean, statuses: readonly OrderStatus[] = OPEN): Order | null {
  for (const order of game.orders.orders) {
    const part = statuses.includes(order.status) ? findPart(order.partId) : undefined;
    if (part && test(part, order)) return order;
  }
  return null;
}

/** Kommt eine Anfrage oder ein Auftrag mit diesem Merkmal? */
export const orderWithFeature = (game: Game, ...features: PartFeature[]) => openOrder(game, (part) => features.some((f) => part.features?.includes(f) ?? false)) !== null;

/** Anfrage oder Auftrag, für den ein Werkzeug fehlt */
export const orderMissingTool = (game: Game) => openOrder(game, (part) => missingTools(part, game.session.toolTable).length > 0, ['anfrage', 'angenommen']);

/** Angenommener Auftrag, für den kein passendes Material im Lager liegt */
export const orderWithoutMaterial = (game: Game) => openOrder(game, (part, order) => !game.supplyFor(order) && !game.materials.items.some((i) => i.materialId === part.material && i.diameter >= partMaxDiameter(part)), ['angenommen', 'maschine']);

/** Werkzeuge im Revolver */
export function loadedTools(game: Game): ToolEntry[] {
  const table = game.session.toolTable;
  return table.slots.flatMap((id) => (id ? [findTool(table, id)!] : []));
}

/** Geladenes Werkzeug mit Wendeplatte, das stumpf oder gebrochen ist */
export const wornTool = (game: Game) => loadedTools(game).find((t) => plateType(t) !== null && (t.broken === true || t.wear >= WEAR_WARNING)) ?? null;

/** Messbar: So viel (mm am Ø) muss ein Außendurchmesser gewandert sein, damit man es merkt */
export const MEASURABLE_DRIFT = 0.02;

/** Außen-Drehwerkzeug, dessen Durchmesser am weitesten gewandert ist */
export function driftingTool(game: Game): ToolEntry | null {
  const tools = loadedTools(game).filter((t) => t.kind === 'drehen-aussen');
  return tools.sort((a, b) => effectiveDiameterOffset(b) - effectiveDiameterOffset(a))[0] ?? null;
}

/** Am Messplatz liegt ein Teil mit gemessenem Außen-Ø, und ein Werkzeug ist messbar gewandert */
export function driftMeasured(game: Game): boolean {
  const rows = game.session.inspection?.rows ?? [];
  const tool = driftingTool(game);
  return rows.some((r) => r.dimension.kind === 'diameter' && r.reading !== null) && tool !== null && effectiveDiameterOffset(tool) >= MEASURABLE_DRIFT;
}

/**
 * Das Werkzeug, um das es in der Lektion geht. Beim ersten Aufruf gemerkt, damit es nicht wechselt,
 * wenn sich der Zustand ändert (nach dem Plattenwechsel ist es ja nicht mehr stumpf).
 */
export function rememberedTool(c: StepContext, key: string, pick: () => ToolEntry | null, fallback: string): ToolEntry | null {
  const table = c.game.session.toolTable;
  const index = c.memo.get(key);
  if (index !== undefined && table.tools[index]) return table.tools[index]!;
  const tool = pick() ?? findTool(table, fallback) ?? null;
  if (tool) c.memo.set(key, table.tools.indexOf(tool));
  return tool;
}
