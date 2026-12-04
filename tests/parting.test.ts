import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultHeader, createDefaultStechen, validateProgram, type Program, type StechenStep } from '../src/cnc/program';
import { effectiveRpm, simulateProgram } from '../src/cnc/simulator';
import { generateToolpath } from '../src/cnc/toolpath';
import { spindleSpeed } from '../src/cnc/formulas';
import { BAUER_DL180 } from '../src/data/machines';
import { TOOL_CATALOG } from '../src/data/tools';
import { EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { createDefaultTestbenchState, createTutorialPrograms } from '../src/core/programStore';
import { loadTestbench } from '../src/ui/testbenchStorage';

function parting(overrides: Partial<StechenStep> = {}): StechenStep {
  return { ...createDefaultStechen(createDefaultHeader(), 'abstechen'), X1: 25, Z0: -20, ...overrides };
}

function program(step: StechenStep): Program {
  return { name: 'ABSTICH', header: createDefaultHeader(), steps: [step] };
}

/** Vorschubbewegungen des Abstichs selbst (ohne Fasen) */
function cutMoves(step: StechenStep) {
  return generateToolpath(program(step), TOOL_CATALOG).moves.filter((m) => m.type === 'vorschub' && m.stepIndex === 0);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Abstich-Zyklus', () => {
  it('startet mit konstanter vc und Drehzahlreduzierung ab Ø 3 auf 500 1/min', () => {
    const step = createDefaultStechen(createDefaultHeader(), 'abstechen');
    expect(step).toMatchObject({ operation: 'abstechen', speedMode: 'V', speed: 150, XR: 3, SR: 500, F: 0.08 });
    // der Einstich bleibt ein eigener Zyklus mit fester Drehzahl und ohne Reduzierung
    expect(createDefaultStechen(createDefaultHeader(), 'einstechen')).toMatchObject({ operation: 'einstechen', speedMode: 'S', XR: 0, SR: 0 });
  });

  it('rechnet n = vc · 1000 / (π · d) und fällt ab XR auf SR', () => {
    const [move] = cutMoves(parting());
    expect(move!.reduce).toEqual({ diameter: 3, rpm: 500 });
    // Ø 25 mit vc 150: 1909,86 1/min
    expect(effectiveRpm(move!, 25, 3000, BAUER_DL180)).toBeCloseTo(150000 / (Math.PI * 25), 6);
    expect(effectiveRpm(move!, 25, 3000, BAUER_DL180)).toBeCloseTo(spindleSpeed(150, 25), 6);
    // Ø 20 → 2387 1/min, Ø 10 wäre 4775 und wird von S1 = 3000 begrenzt
    expect(effectiveRpm(move!, 20, 3000, BAUER_DL180)).toBeCloseTo(2387.32, 1);
    expect(effectiveRpm(move!, 10, 3000, BAUER_DL180)).toBe(3000);
    // ab Ø 3 nur noch 500, bis zur Mitte
    expect(effectiveRpm(move!, 3, 3000, BAUER_DL180)).toBe(500);
    expect(effectiveRpm(move!, 1, 3000, BAUER_DL180)).toBe(500);
    expect(effectiveRpm(move!, 0, 3000, BAUER_DL180)).toBe(500);
  });

  it('reduziert auch bei fester Drehzahl und nur, wenn XR gesetzt ist', () => {
    const [fixed] = cutMoves(parting({ speedMode: 'S', speed: 1200 }));
    expect(effectiveRpm(fixed!, 10, 3000, BAUER_DL180)).toBe(1200);
    expect(effectiveRpm(fixed!, 2, 3000, BAUER_DL180)).toBe(500);

    const [plain] = cutMoves(parting({ XR: 0, SR: 0 }));
    expect(plain!.reduce).toBeUndefined();
    expect(effectiveRpm(plain!, 0, 3000, BAUER_DL180)).toBe(3000);
  });

  it('gibt dem Einstich keine Reduzierung mit', () => {
    const groove = { ...createDefaultStechen(createDefaultHeader(), 'einstechen'), X1: 25, X2: 20, Z0: -10, XR: 3, SR: 500 };
    expect(cutMoves(groove).every((m) => m.reduce === undefined)).toBe(true);
  });

  it('braucht durch die langsame Mitte etwas länger', () => {
    const time = (step: StechenStep) => simulateProgram(program(step), { materialId: EXAMPLE_MATERIAL_ID }).totalTime;
    expect(time(parting())).toBeGreaterThan(time(parting({ XR: 0, SR: 0 })));
  });

  it('prüft XR und SR', () => {
    const issues = (step: StechenStep) => validateProgram(program(step)).filter((i) => i.field === 'XR' || i.field === 'SR');
    expect(issues(parting())).toEqual([]);
    expect(issues(parting({ SR: 0 })).map((i) => [i.severity, i.field])).toEqual([['fehler', 'SR']]);
    expect(issues(parting({ XR: -1 })).map((i) => [i.severity, i.field])).toEqual([['fehler', 'XR']]);
    expect(issues(parting({ XR: 30 })).map((i) => [i.severity, i.field])).toEqual([['warnung', 'XR']]);
    // konstante vc bis zur Mitte ohne Begrenzung: Warnung, die Spindel dreht hoch
    expect(issues(parting({ XR: 0, SR: 0 })).map((i) => [i.severity, i.field])).toEqual([['warnung', 'XR']]);
    expect(issues(parting({ XR: 0, SR: 0, speedMode: 'S', speed: 900 }))).toEqual([]);
  });
});

describe('Abstich in gespeicherten Programmen', () => {
  it('lädt alte Stech-Schritte ohne XR/SR und stellt unveränderte Tutorial-Abstiche um', () => {
    const programs = createTutorialPrograms();
    for (const file of programs) {
      for (const step of file.program.steps) {
        if (step.kind !== 'stechen') continue;
        const old = step as Partial<StechenStep>;
        Object.assign(step, { speedMode: 'S', speed: 900 });
        delete old.XR;
        delete old.SR;
      }
    }
    const free = createTutorialPrograms()[0]!;
    free.id = 'eigenes';
    free.tutorial = false;
    const cutoff = free.program.steps.find((s) => s.kind === 'stechen') as Partial<StechenStep>;
    Object.assign(cutoff, { speedMode: 'S', speed: 900 });
    delete cutoff.XR;
    delete cutoff.SR;
    const saved = JSON.stringify({ ...createDefaultTestbenchState(), managerPrograms: [...programs, free] });
    vi.stubGlobal('window', { localStorage: { getItem: () => saved } });
    const loaded = loadTestbench()!.managerPrograms;
    const part = (id: string) => loaded.find((file) => file.id === id)!.program.steps.find((s) => s.kind === 'stechen');
    expect(part('t2-anschlagbolzen')).toMatchObject({ speedMode: 'V', speed: 150, XR: 3, SR: 500 });
    expect(part('t3-distanzbolzen-s1')).toMatchObject({ speedMode: 'V', speed: 150, XR: 3, SR: 500 });
    // eigene Programme bleiben, wie sie sind, nur ohne Reduzierung
    expect(part('eigenes')).toMatchObject({ speedMode: 'S', speed: 900, XR: 0, SR: 0 });
  });
});
