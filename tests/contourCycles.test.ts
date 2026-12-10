import { describe, expect, it } from 'vitest';
import { resolveContour, type ContourElement } from '../src/cnc/contour';
import {
  contourFor,
  contourLinks,
  createDefaultAbspanen,
  createDefaultHeader,
  hasErrors,
  nextContourName,
  validateProgram,
  type KonturAbspanenStep,
  type KonturStep,
  type Program,
  type ProgramStep,
} from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';
import { generateToolpath } from '../src/cnc/toolpath';

const elements: ContourElement[] = [
  { kind: 'gerade', X: 16, Z: -10, A: null, R: 0, transition: { mode: 'none', value: 0 } },
  { kind: 'gerade', X: 16, Z: -18, A: null, R: 0, transition: { mode: 'radius', value: 2 } },
  { kind: 'gerade', X: 22, Z: -18, A: null, R: 0, transition: { mode: 'none', value: 0 } },
];
const header = { ...createDefaultHeader(), XA: 26, ZA: 1, ZI: -70, ZB: -40, XRA: 32 };
const contour = (name = 'KEGEL'): KonturStep => ({ kind: 'kontur', name, X0: 12, Z0: 0, elements });
const cycle = (machining: 'schruppen' | 'schlichten' = 'schruppen'): KonturAbspanenStep => ({
  kind: 'konturabspanen', tool: machining === 'schruppen' ? 'SCHRUPPER_80' : 'SCHLICHTER_35', edge: 1, F: machining === 'schruppen' ? 0.25 : 0.08,
  speedMode: 'V', speed: 220, machining, XA: 26, infeed: 1.5, UX: 0.2, UZ: 0.1,
});
const face = () => ({ ...createDefaultAbspanen(header), direction: 'plan' as const, X0: 28, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0 });
const program = (steps: ProgramStep[]): Program => ({ name: 'KEGEL', header, steps });
const refMissing = (p: Program) => validateProgram(p).filter((i) => i.severity === 'fehler' && i.message.includes('Konturreferenz fehlt')).map((i) => i.step);

describe('Kontur als eigener Satz', () => {
  it('ein Konturzyklus bezieht sich auf die Kontur direkt darüber, auch über andere Konturzyklen hinweg', () => {
    const steps: ProgramStep[] = [face(), contour(), cycle('schruppen'), cycle('schlichten')];
    expect(contourFor(steps, 2)?.name).toBe('KEGEL');
    expect(contourFor(steps, 3)?.name).toBe('KEGEL');
    expect(refMissing(program(steps))).toEqual([]);
  });

  it('nimmt die nächste Kontur darüber, wenn es mehrere gibt', () => {
    const steps: ProgramStep[] = [contour('ERSTE'), cycle(), contour('ZWEITE'), cycle()];
    expect(contourFor(steps, 1)?.name).toBe('ERSTE');
    expect(contourFor(steps, 3)?.name).toBe('ZWEITE');
  });

  it('meldet eine fehlende Konturreferenz, wenn ein anderer Zyklus dazwischen steht; dann wird nicht simuliert', () => {
    const p = program([face(), contour(), cycle('schruppen'), face(), cycle('schlichten')]);
    expect(contourFor(p.steps, 4)).toBeNull();
    expect(refMissing(p)).toEqual([4]);
    const result = simulateProgram(p, { materialId: '11SMnPb30' });
    expect(result.valid).toBe(false);
    expect(result.toolpath).toBeNull();
  });

  it('meldet die fehlende Referenz auch ganz ohne Kontur', () => {
    expect(refMissing(program([face(), cycle()]))).toEqual([1]);
  });

  it('prüft den Namen: gültig und im Programm einmalig', () => {
    const bad = (steps: ProgramStep[]) => validateProgram(program(steps)).filter((i) => i.field === 'name').map((i) => i.step);
    expect(bad([contour('KEGEL'), cycle()])).toEqual([]);
    expect(bad([contour('1KEGEL'), cycle()])).toEqual([0]);
    expect(bad([contour('VIEL_ZU_LANGER_NAME'), cycle()])).toEqual([0]);
    expect(bad([contour('A'), cycle(), contour('a'), cycle()])).toEqual([0, 2]);
    expect(nextContourName([contour('KONTUR_1'), contour('KONTUR_3')])).toBe('KONTUR_2');
  });

  it('gibt einen Hinweis, wenn eine Kontur nicht bearbeitet wird', () => {
    const issues = validateProgram(program([contour()]));
    expect(hasErrors(issues)).toBe(false);
    expect(issues.some((i) => i.severity === 'hinweis' && i.step === 0 && i.message.includes('noch nicht bearbeitet'))).toBe(true);
  });

  it('die Kontur selbst fährt nicht und wechselt kein Werkzeug; der Zyklus fährt an ihr entlang', () => {
    const path = generateToolpath(program([contour(), cycle('schlichten')]));
    expect(path.moves.some((m) => m.stepIndex === 0)).toBe(false);
    expect(path.toolChanges.map((c) => c.toolId)).toEqual(['SCHLICHTER_35']);
    const feeds = path.moves.filter((m) => m.stepIndex === 1 && m.type === 'vorschub');
    expect(feeds.length).toBeGreaterThan(3);
    // der Schlichtschnitt reicht bis zur Schulter Ø 22 bei Z −18
    expect(Math.min(...feeds.map((m) => m.to.z))).toBeLessThan(-17.5);
  });

  it('dreht Schruppen und Schlichten an derselben Kontur ohne Fehler', () => {
    const p = program([face(), contour(), cycle('schruppen'), cycle('schlichten')]);
    const result = simulateProgram(p, { materialId: '11SMnPb30' });
    expect(result.issues.filter((i) => i.severity === 'fehler')).toEqual([]);
    expect(result.crash).toBeNull();
    expect(result.stock.diameterAt(-5)).toBeCloseTo(14, 1);
    expect(result.stock.diameterAt(-14)).toBeCloseTo(16, 1);
  });

  it('zeichnet die Klammer: Kontur oben, Zyklen darunter, ohne Zyklus keine', () => {
    expect(contourLinks([face(), contour(), cycle(), cycle(), face(), contour()])).toEqual([undefined, 'first', 'mid', 'last', undefined, undefined]);
  });
});

// ------------------------------------------------------------------ Stechen an der Kontur

import type { KonturStechenStep } from '../src/cnc/program';

/** Nut mit 45°-Flanken: oben Z −8 bis −18 (10 mm), Grund Ø 19 von Z −11 bis −15 (4 mm) */
const vGroove: ContourElement[] = [
  { kind: 'gerade', X: 19, Z: -11, A: null, R: 0, transition: { mode: 'none', value: 0 } },
  { kind: 'gerade', X: 19, Z: -15, A: null, R: 0, transition: { mode: 'none', value: 0 } },
  { kind: 'gerade', X: 25, Z: -18, A: null, R: 0, transition: { mode: 'none', value: 0 } },
];
const grooveHeader = { ...createDefaultHeader(), XA: 25, ZA: 0, ZI: -60, ZB: -35, XRA: 30 };
const nut: KonturStep = { kind: 'kontur', name: 'NUT', X0: 25, Z0: -8, elements: vGroove };
const stechen = (machining: 'schruppen' | 'schlichten', extra: Partial<KonturStechenStep> = {}): KonturStechenStep => ({
  kind: 'konturstechen', tool: 'ABSTECHER_3', edge: 1, F: machining === 'schruppen' ? 0.08 : 0.05, speedMode: 'V', speed: 100, machining, XA: 25, infeed: 0, UX: 0.1, UZ: 0.1, ...extra,
});

describe('Stechen an der Kontur', () => {
  it('sticht eine Nut mit schrägen Flanken: erst schruppen, dann schlichten', () => {
    const p: Program = { name: 'NUT', header: grooveHeader, steps: [nut, stechen('schruppen'), stechen('schlichten')] };
    const result = simulateProgram(p, { materialId: '11SMnPb30' });
    expect(result.issues.filter((i) => i.severity !== 'hinweis').map((i) => i.message)).toEqual([]);
    expect(result.crash, JSON.stringify(result.crash)).toBeNull();
    expect(result.stock.diameterAt(-13)).toBeCloseTo(19, 1);
    // auf halber Flanke (Z −9,5 bzw. −16,5) liegt der Ø bei 22
    expect(result.stock.diameterAt(-9.5)).toBeCloseTo(22, 0);
    expect(result.stock.diameterAt(-16.5)).toBeCloseTo(22, 0);
    expect(result.stock.diameterAt(-5)).toBeCloseTo(25, 1);
    expect(result.stock.diameterAt(-21)).toBeCloseTo(25, 1);
  });

  it('teilt tiefe Stiche mit D in Spanbruch-Stücke', () => {
    const one = generateToolpath({ name: 'N', header: grooveHeader, steps: [nut, stechen('schruppen')] });
    const pecks = generateToolpath({ name: 'N', header: grooveHeader, steps: [nut, stechen('schruppen', { infeed: 1 })] });
    const feeds = (path: typeof one) => path.moves.filter((m) => m.type === 'vorschub').length;
    expect(feeds(pecks)).toBeGreaterThan(feeds(one));
  });

  it('meldet ein zu breites Stechwerkzeug und eine Kontur innen', () => {
    const narrow: KonturStep = { ...nut, elements: [
      { kind: 'gerade', X: 19, Z: -9, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 19, Z: -11, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 25, Z: -11, A: null, R: 0, transition: { mode: 'none', value: 0 } },
    ] };
    const tooWide = validateProgram({ name: 'N', header: grooveHeader, steps: [narrow, stechen('schruppen')] });
    expect(tooWide.some((i) => i.severity === 'fehler' && i.field === 'T' && i.message.includes('schmaleres'))).toBe(true);
    const inner = validateProgram({ name: 'N', header: grooveHeader, steps: [{ ...nut, position: 'innen' }, stechen('schruppen')] });
    expect(inner.some((i) => i.severity === 'fehler' && i.message.includes('nur außen'))).toBe(true);
  });

  it('Stechen und Abspanen können an derselben Kontur hängen', () => {
    expect(contourFor([nut, stechen('schruppen'), cycle('schlichten'), stechen('schlichten')], 3)?.name).toBe('NUT');
  });
});

describe('Konturrechner: Winkel', () => {
  const g = (X: number | null, Z: number | null, A: number | null): ContourElement => ({ kind: 'gerade', X, Z, A, R: 0, transition: { mode: 'none', value: 0 } });
  // Nut der Laufrollenachse: Ø 25, oben 10 breit ab Z −8, Grund Ø 19, Flanken 45°
  const corners = [{ z: -8, r: 12.5 }, { z: -11, r: 9.5 }, { z: -15, r: 9.5 }, { z: -18, r: 12.5 }];

  it('mit X zählt nur die Steilheit: 45, −45, 135 und 225 ergeben dieselbe Nut', () => {
    for (const [down, up] of [[-45, 45], [45, 45], [135, 45], [225, -45], [-135, 315]]) {
      const result = resolveContour(25, -8, [g(19, null, down!), g(19, -15, null), g(25, null, up!)]);
      expect(result.error, `${down}/${up}`).toBeNull();
      result.corners.forEach((c, i) => {
        expect(c.z, `${down}/${up} Ecke ${i}`).toBeCloseTo(corners[i]!.z, 6);
        expect(c.r).toBeCloseTo(corners[i]!.r, 6);
      });
    }
  });

  it('nur mit Z entscheidet das Vorzeichen, über 90° gibt es eine Erklärung', () => {
    const ok = resolveContour(25, -8, [g(null, -11, -45), g(null, -15, 0), g(null, -18, 45)]);
    expect(ok.error).toBeNull();
    expect(ok.corners.at(-1)!.r).toBeCloseTo(12.5, 6);
    const wrong = resolveContour(25, -8, [g(null, -11, 135)]);
    expect(wrong.error?.message).toContain('zwischen −89° und 89°');
  });

  it('90° mit X ist eine senkrechte Gerade', () => {
    const result = resolveContour(25, -8, [g(19, null, 90)]);
    expect(result.corners[1]).toEqual({ z: -8, r: 9.5 });
  });
});
