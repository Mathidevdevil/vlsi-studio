import { describe, expect, it } from 'vitest';
import { createEmptyCell, type Library } from '../src/core/cell';
import { makeManhattanPolygon, makeTransform, point } from '../src/core/geometry';
import { createDefaultLibrary } from '../src/core/stdcells';
import { ProjectValidationError, deserializeLibrary, serializeLibrary } from '../src/io/json';
import { deserializeUnifiedProject, serializeUnifiedProject } from '../src/io/project';
import { createDefaultSchematicProject } from '../src/schematic/defaults';

describe('JSON Serialization & Validation', () => {
  it('round-trips the default library including polygon shapes and array instances', () => {
    const base = createDefaultLibrary();
    const extraCell = {
      ...createEmptyCell('POLY_ARRAY'),
      shapes: [
        {
          id: 'poly_l',
          kind: 'polygon' as const,
          layer: 'metal2' as const,
          netName: 'CLK',
          polygon: makeManhattanPolygon([
            point(0, 0),
            point(600, 0),
            point(600, 300),
            point(300, 300),
            point(300, 600),
            point(0, 600),
          ]),
        },
      ],
      instances: [
        {
          id: 'inv_arr',
          cellName: 'INV',
          transform: makeTransform(1000, 2000, 90, true),
          array: { rows: 2, cols: 4, rowPitchDbu: 4600, colPitchDbu: 1800 },
        },
      ],
    };

    const lib: Library = {
      ...base,
      cells: { ...base.cells, POLY_ARRAY: extraCell },
    };

    const json = serializeLibrary(lib);
    const parsed = deserializeLibrary(json);
    expect(parsed).toEqual(lib);
  });

  it('rejects unsupported schemaVersion, invalid layers, non-integers, and cycles', () => {
    const validJson = serializeLibrary(createDefaultLibrary());

    const badVersion = validJson.replace('"schemaVersion": 1', '"schemaVersion": 99');
    expect(() => deserializeLibrary(badVersion)).toThrow(ProjectValidationError);

    const badLayer = validJson.replace('"layer": "metal1"', '"layer": "metal99"');
    expect(() => deserializeLibrary(badLayer)).toThrow(/unknown layer/);

    const badFloat = validJson.replace('"x1": 400', '"x1": 400.5');
    expect(() => deserializeLibrary(badFloat)).toThrow(/expected integer/);

    expect(() => deserializeLibrary('{not json')).toThrow(/malformed JSON/);

    // Cyclic JSON
    const lib = createDefaultLibrary();
    const inv = lib.cells.INV;
    if (!inv) throw new Error('Missing INV');
    const cyclic: Library = {
      ...lib,
      cells: {
        ...lib.cells,
        INV: {
          ...inv,
          instances: [{ id: 'loop', cellName: 'TOP', transform: makeTransform() }],
        },
      },
    };
    const cyclicJson = serializeLibrary(cyclic);
    expect(() => deserializeLibrary(cyclicJson)).toThrow(/cyclic cell instantiation/i);
  });

  it('round-trips a unified project (layout + schematic + simulation netlist)', () => {
    const library = createDefaultLibrary();
    const schematic = createDefaultSchematicProject();
    const simulatorNetlist = '* test\nV1 in 0 DC 1.8\n.op\n.end';
    const text = serializeUnifiedProject({ library, schematic, simulatorNetlist });
    const parsed = deserializeUnifiedProject(text, createDefaultSchematicProject(), '');
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.library).toEqual(library);
    expect(parsed.schematic.activeSheetName).toBe(schematic.activeSheetName);
    expect(parsed.simulatorNetlist).toBe(simulatorNetlist);
  });
});
