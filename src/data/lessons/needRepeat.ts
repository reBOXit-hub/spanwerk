import type { Game } from '../../core/game';
import type { Order } from '../../core/orders';
import type { ManagedProgram } from '../../core/programStore';
import type { Lesson, StepContext } from '../../core/tutorial';
import { findPart } from '../parts';
import { openOrder } from './needHelpers';

/**
 * Lektion bei Bedarf „Schon halb fertig“: Ein Kunde bestellt ein Teil, das man schon einmal gefertigt
 * hat. Das alte Programm wird dem neuen Auftrag zugeordnet; programmieren muss man nichts mehr, nur
 * einrichten, das erste Teil einfahren und messen und dann fertigen.
 */

/** Eigenes Programm zu dieser Zeichnung (kein Übungsprogramm), das schon für einen früheren Auftrag lief */
function oldProgram(game: Game, order: Order): ManagedProgram | null {
  const earlier = game.orders.orders.some((o) => o.id !== order.id && o.partId === order.partId && (o.status === 'fertig' || o.status === 'geliefert'));
  if (!earlier) return null;
  return game.library.managerPrograms.find((f) => f.partId === order.partId && !f.tutorial && f.program.steps.length > 0) ?? null;
}

/** Auftrag über ein Teil, für das es schon ein Programm gibt */
export function repeatOrder(game: Game): { order: Order; file: ManagedProgram } | null {
  const order = openOrder(game, (_, o) => oldProgram(game, o) !== null, ['anfrage', 'angenommen', 'maschine']);
  const file = order ? oldProgram(game, order) : null;
  return order && file ? { order, file } : null;
}

const repeat = (c: StepContext) => repeatOrder(c.game);

/** Das alte Programm gehört jetzt zum neuen Auftrag */
const assigned = (c: StepContext) => {
  const r = repeat(c);
  return r !== null && c.game.library.managerPrograms.some((f) => f.partId === r.order.partId && f.orderId === r.order.id);
};

/** Das zugeordnete Programm liegt auf der Steuerung */
const opened = (c: StepContext) => {
  const r = repeat(c);
  const file = c.game.library.managerPrograms.find((f) => f.id === c.game.library.activeProgramId);
  return r !== null && file !== undefined && file.orderId === r.order.id;
};

/** Das erste Teil für den neuen Auftrag ist entstanden */
const madeOne = (c: StepContext) => {
  const r = repeat(c);
  return r !== null && (r.order.parts.length > 0 || r.order.half.length > 0 || c.game.session.bench.some((b) => b.inspection.partId === r.order.partId));
};

export const LESSON_REPEAT: Lesson = {
  id: 'wiederholteil',
  title: 'Schon halb fertig',
  summary: 'Wiederholteil: altes Programm dem neuen Auftrag zuordnen, einfahren, fertigen',
  need: {
    when: (game) => repeatOrder(game) !== null,
    offer: 'Das Teil kennst du doch! Ich zeig dir, wie du mit deinem alten Programm viel Zeit sparst.',
  },
  learned: [
    'Bei einem Wiederholteil liegt das Programm schon im Programm-Manager, neu programmieren musst du nichts.',
    'Über das Zeichnungsverzeichnis ordnest du das alte Programm dem neuen Auftrag zu.',
    'Neues Material heißt neue Spannung: Nullpunkt prüfen, das erste Teil einfahren und messen, dann fertigen.',
  ],
  steps: [
    {
      id: 'kennst-du', goal: 'Ein Wiederholteil', mood: 'freut', teaches: ['wiederholteil'],
      voll: (c) => {
        const r = repeat(c);
        const part = r ? findPart(r.order.partId) : undefined;
        return `${part ? `${part.name} (${part.drawingNumber})` : 'Dieses Teil'} hast du schon einmal gefertigt. Dein Programm ${r ? `„${r.file.program.name}“ ` : ''}liegt noch im Programm-Manager und ist erprobt. Das spart dir das ganze Programmieren.`;
      },
    },
    {
      id: 'buchen', goal: 'Buch Auftrag und Material an die Maschine', place: 'pc', teaches: ['freigeben', 'reservieren'],
      voll: (c) => `Nimm ${repeat(c)?.order.number ?? 'den Auftrag'} an, falls noch nicht geschehen. Im ERP buchst du ihn auf die Maschine und Material an die Maschine, wie immer.`,
      normal: 'Im ERP: Auftrag auf die Maschine buchen, Material an die Maschine buchen.',
      marks: (c) => (c.ui.pc?.site === 'erp' ? ['text:Auf Bauer||text:An Maschine buchen||text:Anzeigen'] : c.ui.pc ? ['sel:.pc-tab[data-site="erp"]'] : []),
      done: (c) => {
        const r = repeat(c);
        return r !== null && r.order.status === 'maschine' && c.game.supplyFor(r.order) !== null;
      },
    },
    {
      id: 'zuordnen', goal: 'Ordne das alte Programm dem neuen Auftrag zu', place: 'manager', teaches: ['wiederholteil', 'programm-manager', 'zeichnungsverzeichnis'],
      voll: (c) => `An der Steuerung: PM, dann „${repeat(c)?.file.program.name ?? 'dein altes Programm'}“ einmal anklicken. „Zeichnungsverzeichnis“, unter „Aktuelle Aufträge“ ${repeat(c)?.order.number ?? 'den neuen Auftrag'} wählen und „Zuordnen“.`,
      normal: 'PM, altes Programm markieren, Zeichnungsverzeichnis, neuen Auftrag zuordnen.',
      marks: (c) => {
        const mode = c.ui.control?.mode;
        if (mode !== 'manager') return ['mode:PM'];
        if (c.ui.control?.manager?.directory) return ['text:Aktuelle Aufträge', 'soft:Zuordnen'];
        const name = repeat(c)?.file.program.name;
        return name ? [`text:${name}`, 'soft:Zeichnungsverzeichnis'] : ['soft:Zeichnungsverzeichnis'];
      },
      done: (c) => assigned(c) || madeOne(c),
    },
    {
      id: 'oeffnen', goal: 'Öffne das Programm', place: 'manager', teaches: ['programm-manager'],
      voll: 'Jetzt „Öffnen“. Die Steuerung arbeitet dann für den neuen Auftrag und nimmt sein Material.',
      marks: (c) => (c.ui.control?.mode === 'manager' ? ['soft:Öffnen'] : ['mode:PM']),
      done: (c) => opened(c) || madeOne(c),
    },
    {
      id: 'einfahren', goal: 'Einrichten, einfahren, fertigen', place: 'maschine', mood: 'zeigt', teaches: ['wiederholteil', 'einzelsatz', 'freigabe'],
      voll: 'Neues Material heißt neue Spannung: Spann es, prüf den Nullpunkt und fahr das erste Teil im Einzelsatz ein. Gemessen und für gut befunden, läuft der Rest wie gewohnt.',
      normal: 'Spannen, Nullpunkt prüfen, erstes Teil einfahren und messen, dann fertigen.',
      marks: (c) => (c.ui.control?.mode === 'machine' ? ['panel:Tür'] : ['mode:JOG']),
      done: madeOne,
    },
  ],
};
