import { describe, expect, it } from 'vitest';
import { simulateProgram } from '../src/cnc/simulator';
import {
  addTool,
  buildTool,
  createDefaultToolTable,
  loadedToolIds,
  loadTool,
  magazineTools,
  normalizeToolTable,
  normalizeWorkOffsets,
  removeTool,
  replaceCuttingEdge,
  slotOf,
  toolCatalog,
  unloadTool,
  updateTool,
  validateToolEntry,
  type ToolTable,
} from '../src/cnc/toolTable';
import { createTutorialT2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';

const ok = (result: ReturnType<typeof loadTool>): ToolTable => {
  if (!result.ok) throw new Error(result.message);
  return result.table;
};

describe('Werkzeugtabelle', () => {
  const start = createDefaultToolTable(8);

  it('startet mit Schrupper, Schlichter und Abstecher im Revolver, Bohrer im Magazin', () => {
    expect(start.slots).toEqual(['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3', null, null, null, null, null]);
    expect(magazineTools(start).map((tool) => tool.id)).toEqual(['BOHRER_6', 'BOHRER_8', 'BOHRER_10']);
  });

  it('lädt ein Werkzeug auf den ersten freien Platz und entlädt es wieder', () => {
    const loaded = ok(loadTool(start, 'BOHRER_8'));
    expect(slotOf(loaded, 'BOHRER_8')).toBe(4);
    const unloaded = ok(unloadTool(loaded, 4));
    expect(slotOf(unloaded, 'BOHRER_8')).toBeNull();
    expect(magazineTools(unloaded).map((tool) => tool.id)).toContain('BOHRER_8');
  });

  it('weist belegte Plätze, doppeltes Laden und einen vollen Revolver ab', () => {
    expect(loadTool(start, 'BOHRER_6', 1)).toEqual({ ok: false, message: 'Platz 1 ist belegt. Entlade zuerst SCHRUPPER_80.' });
    expect(loadTool(start, 'SCHRUPPER_80').ok).toBe(false);
    let full = start;
    for (const id of ['BOHRER_6', 'BOHRER_8', 'BOHRER_10']) full = ok(loadTool(full, id));
    full = ok(addTool(full, buildTool({ id: 'SCHLICHTER_55', kind: 'drehen-aussen', insertAngle: 55, noseRadius: 0.4, lengthX: 60, lengthZ: 30 })));
    full = ok(loadTool(full, 'SCHLICHTER_55'));
    full = ok(addTool(full, buildTool({ id: 'STECHER_2', kind: 'abstecher', cuttingWidth: 2, lengthX: 70, lengthZ: 25 })));
    full = ok(loadTool(full, 'STECHER_2'));
    full = ok(addTool(full, buildTool({ id: 'BOHRER_12', kind: 'bohrer', diameter: 12, lengthX: 0, lengthZ: 120 })));
    expect(loadTool(full, 'BOHRER_12')).toEqual({ ok: false, message: 'Der Revolver ist voll. Entlade zuerst ein Werkzeug.' });
  });

  it('legt neue Werkzeuge nur mit gültigen Werten an', () => {
    expect(validateToolEntry(buildTool({ id: 'WSP_80_R04', kind: 'drehen-aussen', insertAngle: 80, noseRadius: 0.4, lengthX: 60, lengthZ: 30 }))).toEqual([]);
    expect(addTool(start, buildTool({ id: 'X', kind: 'drehen-aussen', lengthX: 60, lengthZ: 30 })).ok).toBe(false);
    expect(addTool(start, buildTool({ id: 'SCHRUPPER_80', kind: 'drehen-aussen', lengthX: 60, lengthZ: 30 })).ok).toBe(false);
    expect(validateToolEntry(buildTool({ id: 'KAPUTT', kind: 'drehen-aussen', insertAngle: 80, noseRadius: 5, lengthX: 60, lengthZ: 30 }))).toEqual([
      'Eckenradius rε: 0,2 bis 1,6 mm.',
    ]);
  });

  it('ändert Werte, löscht nur aus dem Magazin und setzt beim Plattenwechsel den Verschleiß zurück', () => {
    const tool = start.tools.find((entry) => entry.id === 'SCHRUPPER_80')!;
    const changed = ok(updateTool(start, { ...tool, lengthX: 61.234, wearX: -0.05, wear: 0.4, cuttingMinutes: 12 }));
    expect(toolCatalog(changed).get('SCHRUPPER_80')).toMatchObject({ lengthX: 61.234, wearX: -0.05 });
    expect(removeTool(changed, 'SCHRUPPER_80').ok).toBe(false);
    expect(ok(removeTool(changed, 'BOHRER_6')).tools).toHaveLength(5);
    expect(toolCatalog(ok(replaceCuttingEdge(changed, 'SCHRUPPER_80'))).get('SCHRUPPER_80')).toMatchObject({ wear: 0, cuttingMinutes: 0, wearX: 0 });
  });

  it('liest gespeicherte Tabellen robust ein', () => {
    const saved = JSON.parse(JSON.stringify(ok(loadTool(start, 'BOHRER_6')))) as ToolTable;
    expect(normalizeToolTable(saved, 8)).toEqual(saved);
    expect(normalizeToolTable({ slots: ['SCHRUPPER_80', 'SCHRUPPER_80', 'GIBTSNICHT'], tools: saved.tools }, 4)!.slots).toEqual(['SCHRUPPER_80', null, null, null]);
    expect(normalizeToolTable('Unsinn', 8)).toBeNull();
    expect(normalizeWorkOffsets({ G54: { X: 0, Z: 123.4 }, G55: 'kaputt' }).G54.Z).toBe(123.4);
  });

  it('die Simulation warnt nur, wenn ein Werkzeug nicht im Revolver steckt', () => {
    const table = ok(unloadTool(start, 3));
    const result = simulateProgram(createTutorialT2(), {
      materialId: EXAMPLE_MATERIAL_ID,
      tools: toolCatalog(table),
      loadedTools: loadedToolIds(table),
    });
    expect(result.valid).toBe(true);
    expect(result.crash).toBeNull();
    expect(result.issues.some((issue) => issue.severity === 'warnung' && issue.field === 'T' && issue.message.includes('ABSTECHER_3 liegt im Werkzeugwagen'))).toBe(true);
  });
});
