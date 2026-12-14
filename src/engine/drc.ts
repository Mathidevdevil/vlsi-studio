/**
 * DRC facade re-exporting pure checker + providing safe undoable Auto-Fix suggestions
 * for basic minimum-width and enclosure violations.
 */

import { makeRect, rectHeight, rectWidth, type Cell, type Shape, type TechFile } from '../core';
import { runDrc } from '../drc';
import type { DrcViolation } from '../drc/types';

export { runDrc } from '../drc';
export type { DrcResult, DrcViolation } from '../drc/types';

export interface DrcAutoFixEdit {
  readonly shapeId: string;
  readonly updatedShape: Shape;
  readonly description: string;
}

/**
 * Generates undoable shape edits resolving basic minWidth and enclosure violations.
 * Never mutates the cell directly; returns edits for wrapping in UpdateShapeCommand.
 */
export function computeDrcAutoFixes(
  cell: Cell,
  violations: readonly DrcViolation[],
  tech: TechFile,
): DrcAutoFixEdit[] {
  const edits: DrcAutoFixEdit[] = [];
  const fixedIds = new Set<string>();
  const rulesById = new Map(tech.rules.map((r) => [r.id, r]));

  for (const v of violations) {
    const rule = rulesById.get(v.ruleId);
    if (!rule) continue;

    if (v.ruleType === 'minWidth') {
      const target = cell.shapes.find(
        (s) =>
          s.kind === 'rect' &&
          s.layer === v.layer &&
          !fixedIds.has(s.id) &&
          s.rect.x1 <= v.bbox.x2 &&
          s.rect.x2 >= v.bbox.x1 &&
          s.rect.y1 <= v.bbox.y2 &&
          s.rect.y2 >= v.bbox.y1,
      );
      if (!target || target.kind !== 'rect') continue;
      const w = rectWidth(target.rect);
      const h = rectHeight(target.rect);
      if (w >= rule.value && h >= rule.value) continue;
      const nx2 = w < rule.value ? target.rect.x1 + rule.value : target.rect.x2;
      const ny2 = h < rule.value ? target.rect.y1 + rule.value : target.rect.y2;
      fixedIds.add(target.id);
      edits.push({
        shapeId: target.id,
        updatedShape: { ...target, rect: makeRect(target.rect.x1, target.rect.y1, nx2, ny2) },
        description: `Widen ${target.layer} to >= ${rule.value}nm (${rule.id})`,
      });
    } else if (v.ruleType === 'enclosure' && rule.otherLayer) {
      const outer = cell.shapes.find(
        (s) =>
          s.kind === 'rect' &&
          s.layer === rule.layer &&
          !fixedIds.has(s.id) &&
          s.rect.x1 <= v.bbox.x2 &&
          s.rect.x2 >= v.bbox.x1 &&
          s.rect.y1 <= v.bbox.y2 &&
          s.rect.y2 >= v.bbox.y1,
      );
      if (!outer || outer.kind !== 'rect') continue;
      const nextRect = makeRect(
        Math.min(outer.rect.x1, v.bbox.x1 - rule.value),
        Math.min(outer.rect.y1, v.bbox.y1 - rule.value),
        Math.max(outer.rect.x2, v.bbox.x2 + rule.value),
        Math.max(outer.rect.y2, v.bbox.y2 + rule.value),
      );
      fixedIds.add(outer.id);
      edits.push({
        shapeId: outer.id,
        updatedShape: { ...outer, rect: nextRect },
        description: `Expand ${outer.layer} enclosure >= ${rule.value}nm (${rule.id})`,
      });
    }
  }

  return edits;
}

export { runDrc as runDrcCheck };
