import { describe, expect, it } from 'vitest';
import { createInspection, describeIssues, judgeFinished } from '../src/cnc/inspection';
import { StockProfile } from '../src/cnc/stock';
import { createDefaultToolTable, createDefaultWorkOffsets } from '../src/cnc/toolTable';
import { Game } from '../src/core/game';
import type { Order, OrderPart } from '../src/core/orders';
import { createSave, parseSave } from '../src/core/save';
import { standingChange, standingOf } from '../src/core/standing';
import { complaints, invoice, punctuality, reputationChange, settle } from '../src/core/shipping';
import { BAUER_DL180 } from '../src/data/machines';
import { findPart } from '../src/data/parts';
import { CAUSE_HINTS, MAX_REPUTATION, REFERRAL_TEXT } from '../src/data/shipping';

const tables = () => ({ toolTable: createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37), workOffsets: createDefaultWorkOffsets() });

function newGame(save: ReturnType<typeof parseSave> = null, seed = 42): Game {
  return new Game(BAUER_DL180, tables(), save, seed);
}

const GOOD: OrderPart = { ok: true, bad: [] };
const BAD: OrderPart = { ok: false, bad: ['diameter'], issues: [{ text: 'Ø 20: 20,4 mm, erlaubt 19,8 bis 20,2 mm', cause: 'uebermass' }] };

function finished(parts: OrderPart[], data: Partial<Order> = {}): Order {
  return {
    id: 900, number: 'A-1900', customerId: 'brinkmann', partId: 'anschlagbolzen', quantity: parts.length, price: 20, createdDay: 1, dueDay: 4, validUntil: 2, rush: null,
    status: 'fertig', finishedDay: 1, supply: null, machineId: null, begun: true, parts, half: [], scrap: 0, ...data,
  };
}

function ship(game: Game, order: Order): Order {
  game.orders.orders.push(order);
  const result = game.shipOrder(order.id);
  expect(result.ok, result.message).toBe(true);
  return order;
}

describe('Abrechnung', () => {
  it('bezahlt pünktlich den vollen Preis', () => {
    const order = finished([GOOD, GOOD, GOOD]);
    expect(punctuality(order, 4)).toBe('pünktlich');
    expect(invoice(order, 3, 4)).toEqual({ goods: 60, rush: 0, penalty: 0, total: 60 });
  });

  it('zieht bei Verspätung 20 % ab', () => {
    const order = finished([GOOD, GOOD, GOOD]);
    expect(punctuality(order, 5)).toBe('zu spät');
    expect(invoice(order, 3, 5)).toEqual({ goods: 60, rush: 0, penalty: 12, total: 48 });
  });

  it('zahlt den Eilzuschlag nur bis zum Eiltag', () => {
    const order = finished([GOOD, GOOD], { rush: { day: 2, bonus: 0.3 } });
    expect(invoice(order, 2, 2)).toEqual({ goods: 40, rush: 12, penalty: 0, total: 52 });
    expect(invoice(order, 2, 3).rush).toBe(0);
  });

  it('bezahlt schlechte Teile nicht, auch nicht im Zuschlag', () => {
    const order = finished([GOOD, BAD, GOOD, BAD], { rush: { day: 2, bonus: 0.3 } });
    const d = settle(order, 1, 3);
    expect(d).toMatchObject({ good: 2, bad: 2, goods: 40, rush: 12, total: 52, late: false });
    expect(settle(finished([BAD]), 9, 3)).toMatchObject({ goods: 0, penalty: 0, total: 0 });
  });

  it('rundet auf ganze Cent', () => {
    const order = finished([GOOD, GOOD, GOOD], { price: 13.33 });
    expect(invoice(order, 3, 9)).toEqual({ goods: 39.99, rush: 0, penalty: 8, total: 31.99 });
  });
});

describe('Marktstellung', () => {
  it('steigt nur, wenn alles gut und pünktlich ist', () => {
    expect(reputationChange(5, 0, false)).toBe(0.2);
    expect(reputationChange(5, 0, true)).toBe(-0.2);
    expect(reputationChange(5, 1, false)).toBe(-0.18);
    expect(reputationChange(5, 5, false)).toBe(-0.5);
    expect(reputationChange(5, 5, true)).toBe(-0.7);
  });

  it('bleibt zwischen 0 und 10', () => {
    expect(settle(finished([BAD]), 1, 0.1)).toMatchObject({ reputation: -0.1, reputationAfter: 0 });
    expect(settle(finished([GOOD]), 1, MAX_REPUTATION)).toMatchObject({ reputation: 0, reputationAfter: MAX_REPUTATION });
  });

  it('erreicht nach zehn sauberen Aufträgen 2 (Kapitel 1)', () => {
    let reputation = 0;
    for (let i = 0; i < 10; i++) reputation = settle(finished([GOOD]), 1, reputation).reputationAfter;
    expect(reputation).toBe(2);
  });

  it('bringt neue Kunden, die sich zuerst melden', () => {
    const game = newGame();
    for (let i = 0; i < 5; i++) ship(game, finished([GOOD], { id: 900 + i }));
    expect(game.orders.reputation).toBe(1);
    for (let i = 0; i < 4; i++) game.startNextDay();
    const ids = game.orders.orders.map((o) => o.customerId);
    for (const id of ['haaken', 'kettenblatt', 'spur1']) expect(ids).toContain(id);
    // die Empfehlung steht nur in der ersten E-Mail jedes neuen Kunden
    for (let i = 0; i < 6; i++) game.startNextDay();
    expect(game.orders.mails.filter((m) => m.text.includes(REFERRAL_TEXT))).toHaveLength(3);
  });

  it('heißt in Stufen, vom Neuling bis zum renommierten Unternehmen', () => {
    expect(standingOf(0).level.name).toBe('Neu am Markt');
    expect(standingOf(0.2)).toMatchObject({ share: 0.5, next: { name: 'Geheimtipp im Ort' } });
    expect(standingOf(10).level.name).toBe('Renommiertes Unternehmen');
    expect(standingOf(10).next).toBeNull();
    expect(standingChange(0.2, 0.4)).toContain('Geheimtipp');
    expect(standingChange(0.4, 0.2)).toContain('abgestiegen');
    expect(standingChange(0.6, 0.8)).toBe('verbessert');
  });
});

describe('Versandtisch', () => {
  it('verschickt nur fertige Aufträge und jeden einmal', () => {
    const game = newGame();
    const order = finished([GOOD, GOOD], { status: 'angenommen' });
    game.orders.orders.push(order);
    expect(game.shipOrder(order.id).ok).toBe(false);
    order.status = 'fertig';
    expect(game.shipOrder(order.id).ok).toBe(true);
    expect(game.shipOrder(order.id).ok).toBe(false);
    expect(game.economy.balance).toBe(2040);
    expect(order.status).toBe('geliefert');
    expect(game.orders.active).not.toContain(order);
    expect(game.orders.delivered).toEqual([order]);
  });

  it('bucht Rechnung, Eilzuschlag und Strafe einzeln', () => {
    const game = newGame();
    ship(game, finished([GOOD], { rush: { day: 2, bonus: 0.3 } }));
    game.clock.day = 6;
    ship(game, finished([GOOD], { id: 901, number: 'A-1901' }));
    expect(game.economy.entries.map((e) => [e.label, e.amount])).toEqual([
      ['Rechnung A-1900', 20], ['Eilzuschlag A-1900', 6], ['Rechnung A-1901', 20], ['Vertragsstrafe A-1901', -4],
    ]);
  });

  it('bleibt nach Speichern und Laden erhalten', () => {
    const game = newGame();
    const order = ship(game, finished([GOOD, BAD]));
    const loaded = newGame(parseSave(JSON.stringify(createSave(game))));
    expect(loaded.orders.find(order.id)).toEqual(order);
    expect(loaded.orders.reputation).toBe(game.orders.reputation);
    // ohne Abrechnung ist ein gelieferter Auftrag unbrauchbar
    const broken = createSave(game);
    broken.orders!.orders.find((o) => o.id === order.id)!.delivery = null;
    expect(parseSave(JSON.stringify(broken))!.orders!.orders.some((o) => o.id === order.id)).toBe(false);
  });
});

describe('Reklamation', () => {
  it('kommt erst am nächsten Morgen und nur einmal', () => {
    const game = newGame();
    const order = ship(game, finished([GOOD, BAD]));
    const mails = () => game.orders.mails.filter((m) => m.subject.startsWith(`Reklamation ${order.number}`));
    expect(mails()).toHaveLength(0);
    game.startNextDay();
    expect(mails()).toHaveLength(1);
    expect(mails()[0]!.text).toContain('20,4 mm');
    game.startNextDay();
    expect(mails()).toHaveLength(1);
  });

  it('bleibt bei guten Teilen aus', () => {
    const game = newGame();
    ship(game, finished([GOOD, GOOD]));
    game.startNextDay();
    expect(game.orders.mails.some((m) => m.subject.startsWith('Reklamation'))).toBe(false);
  });

  it('bestellt die schlechten Teile oft nach, aber nicht immer', () => {
    let again = 0;
    for (let seed = 0; seed < 40; seed++) {
      const game = newGame(null, seed * 1000);
      const order = ship(game, finished([GOOD, BAD, BAD]));
      game.startNextDay();
      const next = game.orders.orders.find((o) => o.replaces === order.id);
      const mail = game.orders.mails.find((m) => m.subject.startsWith('Reklamation'))!;
      if (!next) {
        expect(mail.orderId).toBe(order.id);
        continue;
      }
      again++;
      expect(next).toMatchObject({ quantity: 2, price: 20, partId: order.partId, customerId: order.customerId, status: 'anfrage', rush: null });
      expect(next.dueDay).toBeGreaterThan(game.clock.day);
      expect(mail.orderId).toBe(next.id);
      expect(game.orders.accept(next.id)).toBe(true);
    }
    expect(again).toBeGreaterThan(10);
    expect(again).toBeLessThan(38);
  });

  it('nennt Ist und Soll und hat zu jeder Ursache einen Rat', () => {
    const part = findPart('anschlagbolzen')!;
    const big = part.outline.map((p) => ({ ...p, diameter: p.diameter > 0 ? p.diameter + 1 : 0 }));
    const inspection = createInspection(1, part, 1, StockProfile.fromOutline(big));
    judgeFinished(inspection, part);
    const issues = describeIssues(inspection, part);
    expect(issues.length).toBeGreaterThan(0);
    const diameter = issues.find((i) => i.text.startsWith('Ø 20'))!;
    expect(diameter.cause).toBe('uebermass');
    expect(diameter.text).toContain('21 mm');
    expect(diameter.text).toContain('erlaubt 19,8 bis 20,2 mm');
    for (const hint of Object.values(CAUSE_HINTS)) expect(hint.replace('Heinz: ', '').split(/[.!?](?:\s|$)/).filter(Boolean).length).toBeLessThanOrEqual(3);
  });

  it('kommt auch mit alten Spielständen zurecht', () => {
    const order = finished([GOOD, { ok: false, bad: ['diameter'] }]);
    expect(complaints(order)).toEqual([{ nr: 2, issues: [{ text: expect.stringContaining('außerhalb der Toleranz') as string, cause: null }] }]);
  });
});
