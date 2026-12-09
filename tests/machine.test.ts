import { describe, expect, it } from 'vitest';
import { allowanceHint, createInspection, featureAt, measuredAllowance, measureFeature, plannedAllowance, suggestedCorrection, summarizeLot } from '../src/cnc/inspection';
import { HOME, MachineSession, PROBE, type MachineJob } from '../src/cnc/machineSession';
import { PROBE_MID, PROBE_RETRACT } from '../src/cnc/probe';
import { StockProfile } from '../src/cnc/stock';
import { createDefaultToolTable, createDefaultWorkOffsets, findTool, loadTool, setOverhang, slotOf, toolCatalog, unloadTool } from '../src/cnc/toolTable';
import { cutLoad } from '../src/cnc/programRun';
import { simulateProgram } from '../src/cnc/simulator';
import { roughnessRa } from '../src/cnc/surface';
import { overhangFactor } from '../src/cnc/toolOverhang';
import { findMaterial } from '../src/data/materials';
import { lengthError, trueToolLengths } from '../src/cnc/toolTruth';
import { clampBlank, dimensionsForSetup, extractPart, setup2Outline, turnAround } from '../src/cnc/workpiece';
import { createTutorialT2, createTutorialT3Setup1, createTutorialT3Setup2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { BAUER_DL180 } from '../src/data/machines';
import type { AbspanenStep } from '../src/cnc/program';
import { findPart } from '../src/data/parts';

const TOOLS = ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3'];

function jobT2(): MachineJob {
  return { id: 't2', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen') };
}

/** Tür auf, Futter anklicken, passende Ausspannlänge, Tür zu */
function clampBlankByHand(s: MachineSession, protrusion = s.requiredProtrusion): void {
  ok(s.toggleDoor());
  ok(s.clampBlank(s.suggestedKind!, protrusion));
  ok(s.toggleDoor());
}

function session(job: MachineJob = jobT2()): MachineSession {
  const s = new MachineSession(BAUER_DL180, createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37), createDefaultWorkOffsets());
  s.loadJob(job);
  clampBlankByHand(s);
  return s;
}

function ok(result: { ok: boolean; message?: string }): void {
  expect(result.ok, result.message).toBe(true);
}

/** Achse im JOG mit Tastenvorschub fahren, bis sie steht oder die Zeit um ist. */
function jog(s: MachineSession, axis: 'X' | 'Z', dir: 1 | -1, seconds: number, rapid = false): void {
  s.jogKey = { axis, dir, rapid };
  for (let t = 0; t < seconds && s.jogKey; t += 0.02) s.update(0.02);
  s.jogKey = null;
}

function probe(s: MachineSession, axis: 'X' | 'Z'): void {
  ok(s.selectProbeAxis(axis));
  ok(s.startProbing());
  for (let i = 0; i < 2000 && s.probeRun; i++) s.update(0.05);
  expect(s.probeRun).toBeNull();
}

/** Werkzeug zum Taster fahren und in X und Z vermessen, wie es der Spieler macht. */
function measure(s: MachineSession, id: string): void {
  s.pos = { x: HOME.x, z: HOME.z };
  ok(s.applyTsm(id, null, 'M3'));
  ok(s.startToolMeasure());
  const tool = findTool(s.toolTable, id)!;
  const truth = trueToolLengths(tool);
  // von Hand vor den Knopf stellen, Achse wählen, NC-Start: die Maschine tastet selbst an
  s.pos = { x: 2 * (PROBE.rMax + 8) + truth.X, z: PROBE_MID.z - tool.noseRadius + truth.Z };
  probe(s, 'X');
  expect(s.probeTouched.X, `${id} X`).toBe(true);
  s.pos = { x: 2 * (PROBE_MID.r - tool.noseRadius) + truth.X, z: PROBE.zMax + 12 + truth.Z };
  probe(s, 'Z');
  expect(s.probeTouched.Z, `${id} Z`).toBe(true);
  s.endToolMeasure();
  s.pos = { x: HOME.x, z: HOME.z };
}

function setUp(s: MachineSession): void {
  for (const id of TOOLS) measure(s, id);
  ok(s.setZeroAuto());
}

/** Läuft bis zum nächsten Halt, Ende oder Crash. */
function runOn(s: MachineSession, dt = 0.05): string {
  for (let i = 0; i < 100000 && s.run?.state === 'laeuft'; i++) s.update(dt);
  return s.run?.state ?? 'kein Lauf';
}

function runAll(s: MachineSession): string {
  ok(s.ncStart());
  let state = runOn(s);
  for (let i = 0; i < 200 && state === 'halt'; i++) {
    ok(s.ncStart());
    state = runOn(s);
  }
  return state;
}

describe('T, S, M', () => {
  it('startet die Spindel mit M3 oder M4, Reset schaltet sie aus', () => {
    const s = session();
    ok(s.applyTsm('SCHRUPPER_80', 1200, 'M4'));
    expect(s.spindle).toEqual({ on: true, rpm: 1200, dir: 'M4' });
    // S leer: nur Werkzeugwechsel, die Spindel läuft weiter
    ok(s.applyTsm('SCHLICHTER_35', null, 'M3'));
    expect(s.toolId).toBe('SCHLICHTER_35');
    expect(s.spindle).toEqual({ on: true, rpm: 1200, dir: 'M4' });
    expect(s.toggleDoor().ok).toBe(false);
    ok(s.reset());
    expect(s.spindle.on).toBe(false);
    ok(s.toggleDoor());
    expect(s.applyTsm('SCHLICHTER_35', 1000, 'M3').ok).toBe(false);
    ok(s.toggleDoor());
    ok(s.applyTsm('SCHRUPPER_80', null, 'M3'));
    expect(s.applyTsm('SCHRUPPER_80', 0, 'M3').ok).toBe(false);
  });
});

describe('Offene Tür', () => {
  it('sperrt Achsen, Handrad, Revolver und Messtaster', () => {
    const s = session();
    ok(s.startToolMeasure());
    ok(s.toggleDoor());
    // der Taster klappt beim Öffnen ein
    expect(s.probeOut).toBe(false);
    const before = { ...s.pos };
    jog(s, 'X', 1, 1);
    s.handwheel('Z', -5, 1);
    expect(s.pos).toEqual(before);
    expect(s.swivelTurret(1).ok).toBe(false);
    expect(s.startToolMeasure().ok).toBe(false);
    expect(s.applyTsm('SCHLICHTER_35', null, 'M3').ok).toBe(false);
    // Sollwert fürs Lineal gibt es auch in JOG
    expect(s.controlGap()).not.toBeNull();
    ok(s.toggleDoor());
    jog(s, 'X', 1, 0.2);
    expect(s.pos.x).toBeGreaterThan(before.x);
  });
});

describe('Revolver schwenken', () => {
  it('wechselt im JOG der Reihe nach, auch bei ausgeklapptem Taster', () => {
    const s = session();
    // Platz 1 steht am Anfang in Arbeitsstellung
    expect(s.toolId).toBe('SCHRUPPER_80');
    ok(s.swivelTurret(1));
    expect(s.toolId).toBe('SCHLICHTER_35');
    ok(s.startToolMeasure());
    ok(s.swivelTurret(1));
    expect(s.toolId).toBe('ABSTECHER_3');
    expect(s.probeOut).toBe(true);
    ok(s.swivelTurret(1)); // leere Plätze werden übersprungen
    expect(s.toolId).toBe('SCHRUPPER_80');
    ok(s.swivelTurret(-1));
    expect(s.toolId).toBe('ABSTECHER_3');
    // zu nah am Taster schwenkt er nicht
    s.pos = { x: 2 * PROBE.rMax + 75, z: 130 };
    s.pos.z = 100 + trueToolLengths(s.tool!).Z;
    expect(s.swivelTurret(1).ok).toBe(false);
  });
});

describe('Werkzeug vermessen', () => {
  it('kennt die wirkliche Länge erst nach dem Antasten', () => {
    const s = session();
    const before = lengthError(findTool(s.toolTable, 'SCHRUPPER_80')!);
    // ungemessen: zufällig, aber realistisch daneben
    for (const e of [before.X, before.Z]) {
      expect(Math.abs(e)).toBeGreaterThanOrEqual(0.19);
      expect(Math.abs(e)).toBeLessThanOrEqual(1.51);
    }
    measure(s, 'SCHRUPPER_80');
    const tool = findTool(s.toolTable, 'SCHRUPPER_80')!;
    expect(tool.measured).toBe(true);
    expect(lengthError(tool).X).toBeCloseTo(0, 3);
    expect(lengthError(tool).Z).toBeCloseTo(0, 3);
  });

  it('klappt den Taster nur mit Werkzeug und stehender Spindel aus', () => {
    const s = session();
    s.toolId = null;
    expect(s.startToolMeasure().ok).toBe(false);
    ok(s.applyTsm('SCHRUPPER_80', 800, 'M3'));
    expect(s.startToolMeasure().ok).toBe(false);
    ok(s.reset());
    expect(s.spindle.on).toBe(false);
    ok(s.startToolMeasure());
  });

  it('tastet nur an, wenn die Schneide richtig vor dem Knopf steht', () => {
    const s = session();
    ok(s.applyTsm('SCHRUPPER_80', null, 'M3'));
    ok(s.startToolMeasure());
    const tool = findTool(s.toolTable, 'SCHRUPPER_80')!;
    const truth = trueToolLengths(tool);
    expect(s.startProbing().ok).toBe(false); // noch keine Achse
    s.pos = { x: 2 * (PROBE.rMax + 8) + truth.X, z: PROBE_MID.z + 6 + truth.Z };
    ok(s.selectProbeAxis('X'));
    expect(s.probeButton).toBe('oben');
    const off = s.startProbing();
    expect(off.ok).toBe(false);
    expect(off.message).toContain('−Z');
    // zu weit weg
    s.pos = { x: 2 * (PROBE.rMax + 40) + truth.X, z: PROBE_MID.z - tool.noseRadius + truth.Z };
    expect(s.startProbing().message).toContain('−X');
    s.pos.x = 2 * (PROBE.rMax + 8) + truth.X;
    expect(s.probeCheck()!.ready).toBe(true);
    ok(s.startProbing());
    // währenddessen lässt sich nichts von Hand bewegen
    const x = s.pos.x;
    s.handwheel('X', 5, 1);
    expect(s.pos.x).toBe(x);
    for (let i = 0; i < 2000 && s.probeRun; i++) s.update(0.05);
    expect(s.probeTouched).toEqual({ X: true, Z: false });
    // nach dem Antasten hebt die Maschine wieder ab, und die nächste Achse wählt man neu
    expect(s.pos.x).toBeCloseTo(2 * (PROBE.rMax + 2 + PROBE_RETRACT) + truth.X, 6);
    expect(s.probeAxis).toBeNull();
    expect(s.probeButton).toBe('seite');
  });

  it('lässt sich von Hand nicht gegen den Taster fahren', () => {
    const s = session();
    ok(s.applyTsm('SCHRUPPER_80', null, 'M3'));
    ok(s.startToolMeasure());
    s.pos.z = PROBE_MID.z + trueToolLengths(findTool(s.toolTable, 'SCHRUPPER_80')!).Z;
    jog(s, 'X', -1, 20);
    expect(s.probeTouched.X).toBe(false);
    expect(s.probeOut).toBe(true);
    expect(s.ledgerTotal.euros).toBe(0);
    expect(s.events.some((e) => e.type === 'meldung' && e.text.includes('NC-Start'))).toBe(true);
  });

  it('beschädigt den Taster im Eilgang', () => {
    const s = session();
    ok(s.applyTsm('SCHRUPPER_80', null, 'M3'));
    ok(s.startToolMeasure());
    s.pos.z = 100 + trueToolLengths(findTool(s.toolTable, 'SCHRUPPER_80')!).Z;
    jog(s, 'X', -1, 5, true);
    expect(s.probeOut).toBe(false);
    expect(s.ledgerTotal.euros).toBeGreaterThan(0);
    expect(findTool(s.toolTable, 'SCHRUPPER_80')!.measured).toBe(false);
  });
});

describe('Werkstück-Nullpunkt', () => {
  it('rechnet bei der Stange automatisch mit dem Bearbeitungsmaß ZB', () => {
    const s = session();
    expect(s.requiredProtrusion).toBe(37);
    ok(s.setZeroAuto());
    expect(s.workOffsets.G54.Z).toBe(36);
    // von Hand eingestellt stimmt die Ausspannlänge auf wenige Zehntel
    expect(Math.abs(s.clamp!.stock.materialFront()! - 37)).toBeLessThan(0.3);
  });

  it('verlangt vor dem Einfahren ein Rohteil mit Ausspannlänge', () => {
    const s = session();
    // anderes Programm zum selben Teil: das Rohteil bleibt gespannt; ein anderes Teil braucht ein neues
    s.loadJob({ ...jobT2(), id: 'kopie' });
    expect(s.clamp).not.toBeNull();
    s.loadJob({ ...jobT2(), id: 'anderes', part: undefined });
    expect(s.clamp).toBeNull();
    expect(s.checklist()[0]).toMatchObject({ ok: false });
    expect(s.clampBlank('stange', 37).ok).toBe(false); // Tür zu
    ok(s.toggleDoor());
    expect(s.clampBlank('stange', 2).ok).toBe(false);
    ok(s.clampBlank('stange', 37));
    // der Auto-Nullpunkt hängt an den Backen und gilt auch bei anderer Länge weiter
    ok(s.setZeroAuto());
    ok(s.clampBlank('stange', 40));
    expect(s.zeroHint).toBeNull();
    // anders gespannt: gesetzt bleibt gesetzt, es kommt nur ein Hinweis
    ok(s.clampBlank('gesaegt'));
    expect(s.zeroState).toBe('ok');
    expect(s.zeroHint).toContain('Neu gespannt');
    const items = s.checklist();
    expect(items.find((c) => c.text.startsWith('Nullpunkt'))!.ok).toBe(true);
    expect(items.find((c) => c.hint)!.ok).toBe(true);
  });

  it('erklärt ein zu weit ausgespanntes Rohteil', () => {
    const s = session();
    clampBlankByHand(s, 49);
    setUp(s);
    ok(s.setMode('AUTO'));
    s.single = 'aus';
    ok(s.ncStart());
    expect(runOn(s)).toBe('crash');
    expect(s.crash?.explanation).toContain('zu weit ausgespannt');
  }, 30000);

  it('nimmt bei gesägten Teilen kein Auto, aber einen Wert von Hand: angekratzt oder gemessen', () => {
    const s = session();
    measure(s, 'SCHRUPPER_80');
    s.clamp = clampBlank(s.job!.program.header, 'gesaegt', 77);
    expect(s.setZeroAuto().ok).toBe(false);
    // ohne Ankratzen geht es auch (z. B. mit dem Lineal gemessen), nur ungenauer
    const free = s.setZeroManual(1);
    expect(free.ok).toBe(true);
    expect(free.message).toContain('0,5 mm');

    ok(s.applyTsm('SCHRUPPER_80', 1200, 'M3'));
    const truth = trueToolLengths(s.tool!);
    const front = s.clamp.stock.materialFront()!;
    s.pos = { x: 15 + truth.X, z: front + 0.5 + truth.Z };
    for (let i = 0; i < 200 && !s.contact; i++) s.handwheel('Z', -1, 0.01);
    expect(s.contact).not.toBeNull();
    expect(s.crash).toBeNull();
    ok(s.setZeroManual(1));
    // Nullpunkt liegt 1 mm hinter der angekratzten Fläche
    expect(s.workOffsets.G54.Z).toBeCloseTo(front - 1, 1);
    expect(s.zero?.source).toBe('manuell');
  });

  it('bricht die Platte bei stehender Spindel oder zu schnellem Tastenvorschub', () => {
    const approach = (rpm: number, dir: 'M3' | 'M4' = 'M3') => {
      const s = session();
      ok(s.applyTsm('SCHRUPPER_80', rpm > 0 ? rpm : null, dir));
      const truth = trueToolLengths(s.tool!);
      s.pos = { x: 15 + truth.X, z: s.clamp!.stock.materialFront()! + 2 + truth.Z };
      return s;
    };
    const still = approach(0);
    for (let i = 0; i < 400 && !still.crash; i++) still.handwheel('Z', -1, 0.01);
    expect(still.crash?.kind).toBe('stillstand');
    expect(still.crash?.level).toBe('platte');

    // M4: Das Werkstück dreht verkehrt herum gegen die Schneide
    const reversed = approach(1000, 'M4');
    for (let i = 0; i < 400 && !reversed.crash; i++) reversed.handwheel('Z', -1, 0.01);
    expect(reversed.crash?.kind).toBe('drehrichtung');

    const fast = approach(1000);
    jog(fast, 'Z', -1, 2);
    expect(fast.crash?.kind).toBe('vorschub');

    const slow = approach(1000);
    slow.override = 0.2;
    jog(slow, 'Z', -1, 0.6);
    expect(slow.crash).toBeNull();
    expect(slow.contact).not.toBeNull();
  });
});

describe('Programm einfahren', () => {
  it('fährt ein richtiges Programm sauber ein, mit Prüfpunkt je Werkzeug', () => {
    const s = session();
    setUp(s);
    ok(s.setMode('AUTO'));
    ok(s.ncStart());
    expect(runOn(s)).toBe('halt');
    expect(s.run!.halt).toBe('pruefpunkt');
    expect(s.run!.distanceToGo.X).toBeCloseTo(-20, 1);
    // Steuerung und Wirklichkeit stimmen überein
    const gap = s.gapCheck()!;
    expect(gap.ist.X).toBeCloseTo(gap.soll.X, 1);
    expect(Math.abs(gap.ist.Z - gap.soll.Z)).toBeLessThan(0.3);

    // Lineal: erst NC-Stopp, dann Tür auf
    expect(s.readRuler('X')).toBeNull();
    expect(s.toggleDoor().ok).toBe(false);
    s.ncStop();
    expect(s.spindle.on).toBe(false);
    ok(s.toggleDoor());
    expect(s.readRuler('X')).toBe(12);
    expect(s.ncStart().ok).toBe(false);
    ok(s.toggleDoor());

    let checks = 1;
    let state = 'halt';
    for (let i = 0; i < 50 && state === 'halt'; i++) {
      ok(s.ncStart());
      state = runOn(s);
      if (state === 'halt' && s.run!.halt === 'pruefpunkt') checks++;
    }
    expect(state).toBe('fertig');
    // kein Fehlalarm, wenn der Schlichter kurz die Schulter berührt
    expect([...s.run!.overloads.values()]).toEqual([]);
    // das abgestochene Teil liegt in den Spänen, im Futter steckt der Rest
    expect(s.fallen).not.toBeNull();
    expect(s.clamp!.remainder).toBe(true);
    expect(s.clamp!.stock.materialFront()!).toBeLessThan(5);
    expect(checks).toBe(3);
    expect(s.crash).toBeNull();

    ok(s.toggleDoor());
    ok(s.takePart());
    const inspection = s.inspection!;
    expect(inspection.trulyBad).toEqual([]);
    const part = findPart('anschlagbolzen')!;
    expect(measureFeature(inspection, part, 'diameter')!.status).toBe('passend');
    expect(measureFeature(inspection, part, 'length')!.reading).toBeCloseTo(30, 1);
    expect(s.released).toBe(false);
    expect(s.decide('fertig')).toBe(true);
  }, 30000);

  it('lässt ein fehlerhaftes Programm crashen und nennt den Schritt', () => {
    const job = jobT2();
    // Z0 liegt 4 mm im Material: Beim Längsdrehen stellt das Werkzeug dort im Eilgang zu
    (job.program.steps[1] as AbspanenStep).Z0 = -4;
    const s = session(job);
    setUp(s);
    ok(s.setMode('AUTO'));
    s.single = 'aus';
    expect(s.ncStart().ok).toBe(false); // Warnung: Simulation zeigt den Crash
    ok(s.ncStart());
    expect(runOn(s)).toBe('crash');
    expect(s.crash?.kind).toBe('eilgang');
    expect(s.crash?.title).toContain('N2');
    expect(s.crash?.explanation).toContain('Simulation');
    s.repair();
    expect(s.clamp).toBeNull();
    expect(s.ledgerTotal.euros).toBeGreaterThan(100);
  }, 30000);

  it('nach einem Revolver-Crash muss nur das gecrashte Werkzeug neu vermessen werden', () => {
    const job = jobT2();
    (job.program.steps[1] as AbspanenStep).Z0 = -4;
    const s = session(job);
    setUp(s);
    ok(s.setMode('AUTO'));
    s.single = 'aus';
    s.ncStart();
    ok(s.ncStart());
    expect(runOn(s)).toBe('crash');
    expect(s.crash?.level).toBe('revolver');
    const crashed = s.crash!.toolId!;
    s.repair();
    // das gecrashte Werkzeug ist zerstört, die anderen bleiben vermessen
    expect(findTool(s.toolTable, crashed)?.measured ?? false).toBe(false);
    for (const id of TOOLS.filter((t) => t !== crashed)) expect(findTool(s.toolTable, id)!.measured, id).toBe(true);
  }, 30000);

  it('crasht mit falscher Werkzeuglänge, der Prüfpunkt zeigt es vorher', () => {
    const s = session();
    for (const id of TOOLS) measure(s, id);
    ok(s.setZeroAuto());
    // Länge Z um 6 mm zu klein eingetragen: das Werkzeug steht 6 mm zu weit links
    s.toolTable = {
      ...s.toolTable,
      tools: s.toolTable.tools.map((t) => (t.id === 'SCHRUPPER_80' ? { ...t, lengthZ: t.lengthZ - 6 } : t)),
    };
    ok(s.setMode('AUTO'));
    ok(s.ncStart());
    expect(runOn(s)).toBe('halt');
    const gap = s.gapCheck()!;
    expect(Math.abs(gap.ist.Z - gap.soll.Z + 6)).toBeLessThan(0.3);
    // rechtzeitig abgebrochen: Lernerfolg statt Strafe
    s.ncStop();
    s.reset();
    expect(s.crash).toBeNull();
    expect(s.events.some((e) => e.type === 'meldung' && e.text.includes('Crash verhindert'))).toBe(true);

    expect(s.ncStart().ok).toBe(true);
    let state = runOn(s);
    for (let i = 0; i < 20 && state === 'halt'; i++) {
      ok(s.ncStart());
      state = runOn(s);
    }
    expect(state).toBe('crash');
    expect(s.crash?.explanation).toContain('Länge Z');
    const full = s.crash!.level;
    ok(s.timeTravel());
    expect(s.crash).toBeNull();
    expect(s.timeTravels).toBe(2);

    // mit wenig Vorschub ist der Schaden kleiner
    s.override = 0.2;
    expect(runAll(s)).toBe('crash');
    if (full === 'revolver') expect(s.crash?.level).toBe('halter');
  }, 60000);

  it('fährt ohne gesetzten Nullpunkt in die Backen', () => {
    const s = session();
    for (const id of TOOLS) measure(s, id);
    ok(s.setMode('AUTO'));
    expect(s.ncStart().ok).toBe(false);
    s.single = 'aus';
    ok(s.ncStart());
    expect(runOn(s)).toBe('crash');
    expect(s.crash?.explanation).toContain('Nullpunkt');
  }, 30000);

  it('startet nicht bei offener Tür und öffnet die Tür nicht im Lauf', () => {
    const s = session();
    setUp(s);
    ok(s.setMode('AUTO'));
    ok(s.toggleDoor());
    expect(s.ncStart().ok).toBe(false);
    ok(s.toggleDoor());
    ok(s.ncStart());
    s.update(0.1);
    expect(s.toggleDoor().ok).toBe(false);
    s.emergencyStop();
    expect(s.run!.state).toBe('stopp');
    expect(s.ncStart().ok).toBe(false);
  });

  it('meldet Überlast als Funken und lässt die Schneide bei starker Überlast brechen', () => {
    const tooFast = { ...jobT2(), materialId: 'C45' };
    for (const step of tooFast.program.steps) if (step.kind !== 'kontur' && step.speedMode === 'V') step.speed = 320;
    const s = session(tooFast);
    setUp(s);
    ok(s.setMode('AUTO'));
    s.single = 'aus';
    ok(s.ncStart());
    let sparks = 0;
    for (let i = 0; i < 3000 && s.run?.state === 'laeuft'; i++) {
      s.update(0.02);
      if (s.run?.cut && s.run.cut.load > 1) sparks++;
    }
    expect(sparks).toBeGreaterThan(5);
    const overload = [...s.run!.overloads.values()][0]!;
    expect(s.describeOverload(overload)).toMatch(/^N1 .*SCHRUPPER_80: Schnittgeschwindigkeit zu hoch \(vc \d+ m\/min, erlaubt 220\)$/);

    const tooMuch = jobT2();
    (tooMuch.program.steps[0] as AbspanenStep).F = 0.9;
    const b = session(tooMuch);
    setUp(b);
    ok(b.setMode('AUTO'));
    b.single = 'aus';
    ok(b.ncStart());
    expect(runOn(b)).toBe('crash');
    expect(b.crash?.kind).toBe('bruch');
    expect(b.crash?.title).toContain('N1 Abspanen ▽ plan mit SCHRUPPER_80');
    expect(b.crash?.explanation).toContain('F 0,9 mm/U');
  }, 60000);

  it('fertigt T3 in zwei Aufspannungen, die zweite von Hand angekratzt', () => {
    const part = findPart('distanzbolzen')!;
    const s = session({ id: 's1', program: createTutorialT3Setup1(), materialId: EXAMPLE_MATERIAL_ID, part });
    setUp(s);
    ok(s.setMode('AUTO'));
    s.single = 'aus';
    expect(runAll(s)).toBe('fertig');
    ok(s.toggleDoor());
    ok(s.takePart());
    expect(s.inspection!.trulyBad).toEqual([]);
    // Zwischenmaß: 0,2 mm Aufmaß für Seite 2 steht im Protokoll
    const lengthRow = measureFeature(s.inspection!, part, 'length')!;
    expect(plannedAllowance(lengthRow)).toBe(0.2);
    expect(measuredAllowance(s.inspection!)).toBeCloseTo(0.2, 1);
    expect(s.inspection!.next.finished).toBe(false);
    s.decide('spannung1');
    expect(s.halfPartCount('distanzbolzen')).toBe(1);

    ok(s.setMode('JOG'));
    s.door = 'zu';
    s.loadJob({ id: 's2', program: createTutorialT3Setup2(), materialId: EXAMPLE_MATERIAL_ID, part });
    expect(s.clamp).toBeNull();
    clampBlankByHand(s);
    expect(s.clamp!.kind).toBe('halbfertig');
    expect(s.clamp!.knownAllowance).toBeCloseTo(0.2, 1);
    expect(s.setZeroAuto().ok).toBe(false);
    ok(s.applyTsm('SCHLICHTER_35', 1500, 'M3'));
    const truth = trueToolLengths(s.tool!);
    s.pos = { x: 10 + truth.X, z: s.clamp!.stock.materialFront()! + 0.3 + truth.Z };
    for (let i = 0; i < 100 && !s.contact; i++) s.handwheel('Z', -1, 0.01);
    ok(s.setZeroManual(0.2));
    // wegfahren, bevor das Programm startet
    for (let i = 0; i < 20; i++) s.handwheel('Z', 1, 1);
    ok(s.setMode('AUTO'));
    expect(runAll(s)).toBe('fertig');
    ok(s.toggleDoor());
    ok(s.takePart());
    expect(s.inspection!.trulyBad).toEqual([]);
    expect(measureFeature(s.inspection!, part, 'length')!.reading).toBeCloseTo(40, 1);
  }, 60000);

  it('läuft nach der Freigabe als Serie ohne neuen Nullpunkt weiter', () => {
    const s = session();
    setUp(s);
    ok(s.setMode('AUTO'));
    s.single = 'aus';
    expect(runAll(s)).toBe('fertig');
    ok(s.toggleDoor());
    ok(s.takePart());
    // vor der Freigabe wird erst entschieden
    ok(s.clampBlank('stange', 37));
    ok(s.toggleDoor());
    expect(s.ncStart().ok).toBe(false);
    ok(s.toggleDoor());
    s.decide('fertig');
    expect(s.clamp!.remainder).toBe(false);
    ok(s.clampBlank('stange', 37));
    ok(s.toggleDoor());
    expect(s.checklist().every((c) => c.ok)).toBe(true);
    expect(runAll(s)).toBe('fertig');
    ok(s.toggleDoor());
    ok(s.takePart());
    expect(s.inspection!.trulyBad).toEqual([]);
    // gleich neu spannen und starten, das letzte Teil wird nebenher gemessen
    ok(s.clampBlank('stange', 37));
    ok(s.toggleDoor());
    ok(s.ncStart());
    s.update(0.1);
    expect(s.run!.state).toBe('laeuft');
    expect(s.decide('fertig')).toBe(true);
    expect(s.parts).toHaveLength(2);
  }, 60000);
});

describe('Werkzeug fehlt im Revolver', () => {
  it('warnt vor dem Start, läuft bis zum Wechsel und hält dort an', () => {
    const s = session();
    setUp(s);
    const slot = slotOf(s.toolTable, 'ABSTECHER_3')!;
    const out = unloadTool(s.toolTable, slot);
    if (!out.ok) throw new Error(out.message);
    s.toolTable = out.table;
    ok(s.setMode('AUTO'));
    s.single = 'aus';
    // erst die Warnung aus der Prüfliste, beim zweiten NC-Start fährt es los
    const first = s.ncStart();
    expect(first.ok).toBe(false);
    expect(first.message).toContain('ABSTECHER_3 fehlt im Revolver');
    ok(s.ncStart());
    expect(runOn(s)).toBe('stopp');
    const run = s.run!;
    expect(run.missingTool).toBe('ABSTECHER_3');
    // gedreht ist schon, abgestochen noch nicht; das alte Werkzeug bleibt in Arbeitsstellung
    expect((s.job!.program.steps[run.stepIndex] as AbspanenStep).tool).toBe('ABSTECHER_3');
    expect(s.toolId).not.toBe('ABSTECHER_3');
    expect(s.spindle.on).toBe(false);
    expect(s.events.some((e) => e.type === 'meldung' && e.text.includes('Stopp beim Werkzeugwechsel'))).toBe(true);
    // NC-Start fährt nicht weiter, erst Reset
    expect(s.ncStart().ok).toBe(false);
    expect(s.run?.state).toBe('stopp');
    ok(s.reset());
    expect(s.run).toBeNull();
    // geladen geht es wieder
    const back = loadTool(s.toolTable, 'ABSTECHER_3', slot);
    if (!back.ok) throw new Error(back.message);
    s.toolTable = back.table;
    expect(s.checklist().some((c) => !c.ok && c.text.includes('fehlt im Revolver'))).toBe(false);
  });
});

describe('Stange und Abtrennen', () => {
  function ready(change: (job: MachineJob) => void = () => {}, protrusion?: number): MachineSession {
    const job = jobT2();
    change(job);
    const s = session(job);
    if (protrusion !== undefined) clampBlankByHand(s, protrusion);
    setUp(s);
    ok(s.setMode('AUTO'));
    s.single = 'aus';
    return s;
  }

  it('behält die Kontur am Stangenende für das nächste Teil', () => {
    const s = ready();
    expect(runAll(s)).toBe('fertig');
    ok(s.toggleDoor());
    ok(s.takePart());
    const rest = s.clamp!.stock;
    const front = rest.materialFront()!;
    // hinter dem Abstich ist die Stange schon ein Stück auf Ø 20 gedreht
    const stub = rest.diameterAt(front - 0.2)!;
    const behind = s.clamp!.behind;
    ok(s.clampBlank('stange', 37));
    const now = s.clamp!.stock;
    expect(now.diameterAt(now.materialFront()! - 0.2)).toBeCloseTo(stub, 2);
    expect(now.diameterAt(5)).toBeCloseTo(25, 2);
    // die Stange ist um das abgestochene Teil kürzer geworden
    expect(s.clamp!.behind).toBeCloseTo(behind + front - now.materialFront()!, 1);
  }, 30000);

  it('lässt etwas zu weit ausgespanntes Material nicht in der Luft schweben', () => {
    const s = ready(() => {}, 38.4);
    expect(runAll(s)).toBe('fertig');
    // genau ein Teil liegt in den Spänen, im Futter steckt ein einziges Stück
    expect(s.fallen).not.toBeNull();
    expect(s.clamp!.stock.pieces()).toHaveLength(1);
    expect(s.clamp!.remainder).toBe(true);
    ok(s.toggleDoor());
    ok(s.takePart());
    expect(s.inspection!.trulyBad).toEqual([]);
  }, 30000);

  it('hinterlässt bei jeder Ausspannlänge genau ein Teil oder einen Crash', () => {
    for (const p of [36, 37.5, 38, 39, 40, 41.5]) {
      const s = ready(() => {}, p);
      s.ncStart();
      if (s.run?.state !== 'laeuft') s.ncStart();
      const end = runOn(s);
      if (end === 'crash') continue;
      expect(end, `${p} mm`).toBe('fertig');
      expect(s.fallen, `${p} mm`).not.toBeNull();
      expect(s.clamp!.stock.pieces(), `${p} mm`).toHaveLength(1);
      ok(s.toggleDoor());
      ok(s.takePart());
    }
  }, 90000);

  it('bricht den Faden in der Mitte, auch wenn der Abstecher verschlissen ist', () => {
    const s = ready();
    s.toolTable = { ...s.toolTable, tools: s.toolTable.tools.map((t) => (t.id === 'ABSTECHER_3' ? { ...t, wear: 0.6 } : t)) };
    s.tempo = 10;
    expect(runAll(s)).toBe('fertig');
    expect(s.fallen).not.toBeNull();
    expect(s.clamp!.stock.pieces()).toHaveLength(1);
    ok(s.toggleDoor());
    ok(s.takePart());
  }, 30000);

  it('gibt ein nicht abgestochenes Teil nicht her: noch einmal laufen lassen oder absägen', () => {
    const s = ready((job) => job.program.steps.pop());
    expect(runAll(s)).toBe('fertig');
    expect(s.events.some((e) => e.type === 'meldung' && e.text.includes('hängt noch an der Stange'))).toBe(true);
    ok(s.toggleDoor());
    expect(s.takePart().ok).toBe(false);
    expect(s.canSawOff).toBe(true);

    // Abstich ergänzen und noch einmal starten: das Werkstück bleibt gespannt
    s.loadJob(jobT2());
    expect(s.clamp!.touched).toBe(true);
    ok(s.toggleDoor());
    s.ncStart();
    s.ncStart();
    expect(runOn(s)).toBe('fertig');
    expect(s.fallen).not.toBeNull();
    ok(s.toggleDoor());
    ok(s.takePart());
    expect(s.inspection!.trulyBad).toEqual([]);
  }, 60000);

  it('sägt das Teil dicht vor den Backen ab', () => {
    const s = ready((job) => job.program.steps.pop());
    expect(runAll(s)).toBe('fertig');
    ok(s.toggleDoor());
    const front = s.clamp!.stock.materialFront()!;
    ok(s.sawOff());
    expect(s.clamp!.remainder).toBe(true);
    expect(s.inspection!.stock.materialBack()).toBeCloseTo(-(front - 4), 1);
    // zu lang: Heinz schlägt die 2. Spannung vor, als fertiges Teil wäre es schlecht
    expect(s.inspection!.next.finished).toBe(false);
    expect(s.clamp!.stock.materialFront()).toBeCloseTo(2, 1);
    s.decide('fertig');
    expect(s.parts[0]!.trulyBad).toContain('length');
  }, 30000);

  it('nimmt Material aus dem Auftrag und legt die Reste zurück', () => {
    const s = session();
    const supply = { materialId: EXAMPLE_MATERIAL_ID, diameter: 25, pieces: [{ length: 100, count: 1 }] };
    s.setSupply(supply);
    s.loadJob(jobT2());
    expect(s.clamp).toBeNull();
    ok(s.toggleDoor());
    ok(s.clampBlank('stange', 37));
    expect(supply.pieces).toEqual([]);
    expect(s.clamp!.behind + s.clamp!.stock.materialFront()!).toBeCloseTo(100, 6);
    // länger als die Stange geht nicht
    expect(s.clampBlank('stange', 98).ok).toBe(false);
    s.releaseMaterial();
    expect(supply.pieces).toEqual([{ length: 100, count: 1 }]);
    expect(s.clamp).toBeNull();
  });
});

describe('Ausspannung der Werkzeuge', () => {
  const withOverhang = (id: string, overhang: number) => {
    const table = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37);
    return setOverhang(table, id, overhang);
  };

  it('ändert die Werkzeuglänge und verlangt neues Vermessen', () => {
    const result = withOverhang('SCHRUPPER_80', 35);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const before = findTool(createDefaultToolTable(8, () => 0.37), 'SCHRUPPER_80')!;
    const after = findTool(result.table, 'SCHRUPPER_80')!;
    expect(after.measured).toBe(false);
    expect(trueToolLengths(after).X - trueToolLengths(before).X).toBeCloseTo(20, 6);
    expect(withOverhang('SCHRUPPER_80', 5).ok).toBe(false);
    expect(withOverhang('SCHRUPPER_80', 200).ok).toBe(false);
  });

  it('zu kurz: der Halter stößt an, die Simulation zeigt es vorher', () => {
    const result = withOverhang('ABSTECHER_3', 12);
    if (!result.ok) throw new Error(result.message);
    const sim = simulateProgram(jobT2().program, { materialId: EXAMPLE_MATERIAL_ID, tools: toolCatalog(result.table) });
    expect(sim.crash?.message).toContain('halter');
    expect(sim.crash?.explanation).toContain('12 mm ausgespannt');
    const fine = simulateProgram(jobT2().program, { materialId: EXAMPLE_MATERIAL_ID, tools: toolCatalog(createDefaultToolTable(8, () => 0.37)) });
    expect(fine.crash).toBeNull();
  });

  it('zu lang: rauer und stärker belastet', () => {
    const result = withOverhang('SCHLICHTER_35', 45);
    if (!result.ok) throw new Error(result.message);
    const tool = findTool(result.table, 'SCHLICHTER_35')!;
    expect(overhangFactor(tool)).toBe(1.5);
    const material = findMaterial(EXAMPLE_MATERIAL_ID)!;
    const load = (t: typeof tool) => cutLoad(t, material, BAUER_DL180, { ap: 1, feed: 0.1, vc: 200, power: 0.5 });
    const normal = { ...tool, overhang: 25 };
    expect(load(tool).mechanical).toBeCloseTo(load(normal).mechanical * 1.5, 5);
    const base = { feed: 0.1, tool, material, vc: 250 };
    expect(roughnessRa({ ...base, toolOverhang: 1.5 })).toBeCloseTo(roughnessRa(base) * 1.75, 5);
  });
});

describe('Aufspannungen frei wählen', () => {
  it('prüft dasselbe Teil je nach Wahl als fertig oder als Zwischenstand', () => {
    const part = findPart('distanzbolzen')!;
    expect(dimensionsForSetup(part, 1, 1).map((d) => d.id)).toContain('chamfer-back');
    expect(dimensionsForSetup(part, 1, 2).map((d) => d.id)).not.toContain('chamfer-back');
    const simple = findPart('anschlagbolzen')!;
    const raw = dimensionsForSetup(simple, 1, 2).find((d) => d.id === 'length')!;
    expect(raw).toMatchObject({ nominal: 30.2, finishedNominal: 30 });
    // Butzen, dann die Planfläche mit Aufmaß
    expect(setup2Outline(simple)[0]).toEqual({ z: 0.8, diameter: 1.5 });
    expect(setup2Outline(simple)[2]).toEqual({ z: 0.2, diameter: 20 });
  });
});

describe('Nullpunkt je Programm', () => {
  it('bleibt nach dem Setzen gesetzt und gehört zum Programm', () => {
    const s = session();
    expect(s.zeroState).toBe('fehlt');
    clampBlankByHand(s);
    ok(s.setZeroAuto());
    expect(s.zeroState).toBe('ok');
    // ein zweites Programm überschreibt G54, das erste merkt es
    s.loadJob({ ...jobT2(), id: 'zwei' });
    expect(s.zeroState).toBe('fehlt');
    ok(s.setZeroAuto());
    s.loadJob(jobT2());
    expect(s.zeroState).toBe('fremd');
    expect(s.checklist().some((c) => !c.ok && c.text.includes('zuletzt für'))).toBe(true);
    ok(s.setZeroAuto());
    expect(s.zeroState).toBe('ok');
    // anderes ZB: nur ein Hinweis
    const job = jobT2();
    job.program.header.ZB -= 2;
    s.loadJob(job);
    expect(s.zeroState).toBe('ok');
    expect(s.zeroHint).toContain('ZB');
  });

  it('übersteht Speichern und Laden', () => {
    const s = session();
    clampBlankByHand(s);
    ok(s.setZeroAuto());
    const again = session();
    again.loadZeros(JSON.parse(JSON.stringify(s.saveZeros())));
    again.workOffsets = s.workOffsets;
    expect(again.zeroState).toBe('ok');
    clampBlankByHand(again);
    expect(again.zeroHint).toBeNull();
  });
});

describe('Einlegen gegen den Anschlag', () => {
  it('legt gesägte Stücke ohne Ausspannlänge ein, auch das nächste sitzt gleich', () => {
    const s = session();
    const supply = { materialId: EXAMPLE_MATERIAL_ID, diameter: 25, pieces: [{ length: 60, count: 2 }] };
    s.setSupply(supply);
    s.loadJob(jobT2());
    ok(s.toggleDoor());
    ok(s.clampBlank('gesaegt'));
    expect(s.clamp!.protrusion).toBeCloseTo(s.requiredProtrusion, 6);
    const front = s.clamp!.stock.materialFront()!;
    s.clamp!.remainder = true;
    s.clamp!.touched = true;
    ok(s.clampBlank('gesaegt'));
    expect(s.clamp!.stock.materialFront()).toBeCloseTo(front, 6);
  });

  it('wechselt mit demselben Stück zwischen Einlegen und Stange', () => {
    const s = session();
    const supply = { materialId: EXAMPLE_MATERIAL_ID, diameter: 25, pieces: [{ length: 300, count: 1 }] };
    s.setSupply(supply);
    s.loadJob(jobT2());
    ok(s.toggleDoor());
    ok(s.clampBlank('gesaegt'));
    ok(s.clampBlank('stange', 37));
    expect(s.clamp!.kind).toBe('stange');
    ok(s.clampBlank('gesaegt'));
    expect(s.clamp!.kind).toBe('gesaegt');
    s.releaseMaterial();
    expect(supply.pieces).toEqual([{ length: 300, count: 1 }]);
  });

  it('sagt, wenn das Programm mehr Länge will als das Teil hat', () => {
    const s = session();
    s.setSupply({ materialId: EXAMPLE_MATERIAL_ID, diameter: 25, pieces: [{ length: 30, count: 1 }] });
    s.loadJob(jobT2());
    ok(s.toggleDoor());
    const result = s.clampBlank('gesaegt');
    expect(result.ok).toBe(true);
    expect(result.message).toContain('Prüf ZB');
    expect(s.clamp!.protrusion).toBe(25);
  });

  it('meldet wenig Aufmaß nach der 1. Spannung nur als Hinweis', () => {
    const part = findPart('hb-0008')!;
    // Länge 18, gleich auf Fertigmaß abgestochen: nur der Butzen und die hintere Fase fehlen noch
    const check = (length: number) => {
      const stock = StockProfile.fromOutline([{ z: 0, diameter: 26 }, { z: -1, diameter: 28 }, { z: -length, diameter: 28 }]).withBackNub(0.75, 0.6);
      const inspection = createInspection(1, part, 1, stock);
      expect(inspection.full).toBe(false);
      const row = measureFeature(inspection, part, 'length')!;
      return { row, hint: allowanceHint(row), bad: inspection.trulyBad.includes('length') };
    };
    const exact = check(18);
    expect(exact.row.status).toBe('passend');
    expect(exact.bad).toBe(false);
    expect(exact.hint).toContain('Kein Aufmaß mehr');
    expect(exact.hint).toContain('höchstens 0,2 mm');
    expect(check(18.05).hint).toContain('Nur 0,05 mm Aufmaß');
    expect(check(18.2).hint).toBeNull();
    // auch fertig zu kurz: das ist wirklich Untermaß
    const short = check(17.6);
    expect(short.row.status).toBe('untermaß');
    expect(short.bad).toBe(true);
    expect(short.hint).toBeNull();
  });

  it('bietet nur an, was für den Auftrag wirklich daliegt', () => {
    const part = findPart('anschlagbolzen')!;
    const s = session();
    const offer = (...lengths: number[]) => {
      s.setSupply({ materialId: EXAMPLE_MATERIAL_ID, diameter: 25, pieces: lengths.map((length) => ({ length, count: 1 })) });
      s.loadJob(jobT2());
      return s.clampKinds;
    };
    expect(offer(300)).toEqual(['stange']);
    expect(offer(60)).toEqual(['gesaegt']);
    expect(offer(300, 60)).toEqual(['stange', 'gesaegt']);
    expect(s.stockText('stange')).toBe('1 × 300 mm');
    expect(s.stockText('gesaegt')).toBe('1 × 60 mm');
    expect(offer()).toEqual([]);
    expect(s.suggestedKind).toBeNull();
    // ein eingelegtes Stück ist immer ein kurzes, auch wenn die Stange länger wäre
    offer(300, 55);
    ok(s.toggleDoor());
    ok(s.clampBlank('gesaegt'));
    expect(s.clamp!.stock.materialFront()! - s.clamp!.stock.materialBack()!).toBeCloseTo(55, 1);
    // die 2. Spannung gibt es erst mit einem Teil aus der ersten
    s.setHalfParts(part.id, [{ stock: StockProfile.fromOutline([{ z: 0, diameter: 18 }, { z: -1, diameter: 20 }, { z: -31, diameter: 20 }]), allowance: 1, turned: true, setups: 1 }]);
    expect(s.clampKinds).toContain('halbfertig');
    expect(s.stockText('halbfertig')).toBe('1 Teil');
  });

  it('zeigt das Halbteil schon vor dem Einlegen mit seiner Form', () => {
    const part = findPart('distanzbolzen')!;
    const s = session({ id: 's2', program: createTutorialT3Setup2(), materialId: EXAMPLE_MATERIAL_ID, part });
    expect(s.halfPreview()).toBeNull();
    const own = StockProfile.fromOutline([{ z: 0, diameter: 12 }, { z: -10, diameter: 12 }, { z: -10, diameter: 20 }, { z: -41, diameter: 20 }]);
    s.setHalfParts(part.id, [{ stock: own, allowance: 1, turned: true, setups: 1 }]);
    expect(s.suggestedKind).toBe('halbfertig');
    const preview = s.halfPreview()!;
    ok(s.toggleDoor());
    ok(s.clampBlank('halbfertig'));
    const real = s.clamp!.stock;
    expect(Math.abs(preview.materialFront()! - real.materialFront()!)).toBeLessThan(0.6);
    const front = preview.materialFront()!;
    expect(preview.diameterAt(front - 5)).toBeCloseTo(20, 1);
    expect(preview.diameterAt(front - 36)).toBeCloseTo(12, 1);
  });

  it('verschiebt Seite 2 genau um den Nullpunkt, die Steuerung rechnet mit dem Zylinder im Kopf', () => {
    const part = findPart('distanzbolzen')!;
    const lengthWith = (zero: number) => {
      const s = session({ id: 's2', program: createTutorialT3Setup2(), materialId: EXAMPLE_MATERIAL_ID, part });
      s.setHalfParts(part.id, [{ stock: StockProfile.fromOutline([{ z: 0, diameter: 18 }, { z: -1, diameter: 20 }, { z: -40.5, diameter: 20 }]), allowance: 0.5, turned: true, setups: 1 }]);
      measure(s, 'SCHLICHTER_35');
      ok(s.toggleDoor());
      ok(s.clampBlank('halbfertig'));
      ok(s.toggleDoor());
      ok(s.applyTsm('SCHLICHTER_35', 1500, 'M3'));
      const truth = trueToolLengths(s.tool!);
      s.pos = { x: 10 + truth.X, z: s.clamp!.stock.materialFront()! + 0.3 + truth.Z };
      for (let i = 0; i < 100 && !s.contact; i++) s.handwheel('Z', -1, 0.01);
      ok(s.setZeroManual(zero));
      for (let i = 0; i < 20; i++) s.handwheel('Z', 1, 1);
      const believed = s.controlGap()!.Z;
      ok(s.setMode('AUTO'));
      s.single = 'aus';
      expect(runAll(s)).toBe('fertig');
      ok(s.toggleDoor());
      ok(s.takePart());
      return { length: measureFeature(s.inspection!, part, 'length')!.reading!, believed };
    };
    const right = lengthWith(0.5);
    const wrong = lengthWith(0.2);
    expect(right.length).toBeCloseTo(40, 1);
    expect(wrong.length - right.length).toBeCloseTo(0.3, 2);
    // auch der Sollwert fürs Lineal folgt dem Nullpunkt
    expect(right.believed - wrong.believed).toBeCloseTo(0.3, 2);
  }, 60000);
});

describe('Werkstück und Prüfprotokoll', () => {
  it('trennt das abgestochene Teil von der Stange und dreht es um', () => {
    const stock = new StockProfile(-20, 40, 12.5, 0, 0.1);
    stock.sweep({ z: 8, r: 0 }, { z: 8, r: 20 }, { noseRadius: 0, cutting: [{ z: -1.5, r: 0 }, { z: 1.5, r: 0 }, { z: 1.5, r: 3 }, { z: -1.5, r: 3 }], body: [], insert: [], cuttingEdgeLength: 3 });
    const made = extractPart(stock)!;
    expect(made.separated).toBe(true);
    expect(made.stock.materialFront()).toBeCloseTo(0, 6);
    expect(made.stock.materialBack()).toBeCloseTo(-30.5, 1);
    expect(turnAround(made.stock).materialFront()).toBeCloseTo(0, 6);
  });

  it('ordnet Klicks am Teil den Merkmalen zu', () => {
    const part = findPart('distanzbolzen')!;
    const inspection = createInspection(1, part, 2, StockProfile.fromOutline(part.outline));
    expect(featureAt(inspection, -20, 8)).toBe('diameter');
    expect(featureAt(inspection, -0.5, 9.5)).toBe('chamfer-front');
    expect(featureAt(inspection, -39.5, 9.5)).toBe('chamfer-back');
    expect(featureAt(inspection, -0.2, 1)).toBe('length');
  });

  it('merkt ungeprüfte schlechte Teile als spätere Qualitätsmeldung', () => {
    const part = findPart('anschlagbolzen')!;
    const good = createInspection(1, part, 1, new StockProfile(-30, 0, 10, 0));
    const thick = createInspection(2, part, 1, new StockProfile(-30, 0, 10.2, 0));
    expect(thick.trulyBad).toEqual(['diameter']);
    good.decision = 'verwendet';
    thick.decision = 'verwendet';
    good.finished = thick.finished = true;
    expect(thick.rows.every((row) => row.reading === null)).toBe(true);
    const lot = summarizeLot([good, thick]);
    expect(lot).toMatchObject({ used: 2, scrap: 0, unchecked: 2 });
    expect(lot.complaints).toEqual([{ nr: 2, dimensionIds: ['diameter'] }]);

    const row = measureFeature(thick, part, 'diameter')!;
    expect(row.status).toBe('uebermass');
    expect(suggestedCorrection(row)).toBeCloseTo(-0.4, 6);
  });
});
