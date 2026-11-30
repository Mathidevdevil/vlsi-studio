/**
 * Pure worker-safe Design Rule Check (DRC) engine.
 * Checks flattened & merged per-layer geometry via SpatialIndex against TechFile rules.
 * Zero DOM or React dependencies.
 */

import polygonClipping from 'polygon-clipping';
import {
  SpatialIndex,
  flattenCell,
  makeRect,
  polygonContainsPoint,
  rectHeight,
  rectIntersects,
  rectWidth,
  type DesignRule,
  type LayerId,
  type Library,
  type Rect,
  type Shape,
  type TechFile,
} from '../core';
import {
  clipPolyArea,
  findMinWidthViolations,
  mergeLayerShapesFast,
  minPolygonDistance,
  pairGapMarker,
  rectToClipPolygon,
  type MergedPolygon,
} from './geometryHelpers';
import type { DrcProgressCallback, DrcResult, DrcViolation } from './types';

function expandRect(r: Rect, pad: number): Rect {
  return { x1: r.x1 - pad, y1: r.y1 - pad, x2: r.x2 + pad, y2: r.y2 + pad };
}

function checkLayerRule(
  rule: DesignRule,
  mergedByLayer: Map<LayerId, MergedPolygon[]>,
  indexByLayer: Map<LayerId, SpatialIndex<MergedPolygon>>,
  nextViolationId: () => string,
): DrcViolation[] {
  const out: DrcViolation[] = [];
  const polys = mergedByLayer.get(rule.layer) ?? [];
  const otherPolys = rule.otherLayer ? (mergedByLayer.get(rule.otherLayer) ?? []) : [];
  const otherIndex = rule.otherLayer ? indexByLayer.get(rule.otherLayer) : undefined;

  const push = (bbox: Rect, message: string) => {
    out.push({
      id: nextViolationId(),
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: rule.type,
      layer: rule.layer,
      ...(rule.otherLayer ? { otherLayer: rule.otherLayer } : {}),
      bbox,
      message,
    });
  };

  switch (rule.type) {
    case 'minWidth': {
      for (const p of polys) {
        for (const vRect of findMinWidthViolations(p, rule.value)) {
          push(vRect, `${rule.layer} width < ${rule.value} nm (${rule.id})`);
        }
      }
      break;
    }
    case 'exactSize': {
      for (const p of polys) {
        const w = rectWidth(p.bbox);
        const h = rectHeight(p.bbox);
        if (!p.isRect || w !== rule.value || h !== rule.value) {
          push(
            p.bbox,
            `${rule.layer} size ${w}x${h} nm != ${rule.value}x${rule.value} nm (${rule.id})`,
          );
        }
      }
      break;
    }
    case 'minArea': {
      for (const p of polys) {
        if (p.area < rule.value) {
          push(
            p.bbox,
            `${rule.layer} area ${Math.round(p.area)} nm² < ${rule.value} nm² (${rule.id})`,
          );
        }
      }
      break;
    }
    case 'minSpacing': {
      const idx = indexByLayer.get(rule.layer);
      if (!idx) break;
      for (const a of polys) {
        const candidates = idx.search(expandRect(a.bbox, rule.value));
        for (const b of candidates) {
          if (b.id <= a.id) continue;
          const dist = minPolygonDistance(a, b);
          if (dist < rule.value) {
            push(
              pairGapMarker(a.bbox, b.bbox),
              `${rule.layer} spacing ${Math.round(dist)} nm < ${rule.value} nm (${rule.id})`,
            );
          }
        }
      }
      break;
    }
    case 'crossSpacing': {
      if (!otherIndex) break;
      for (const a of polys) {
        const candidates = otherIndex.search(expandRect(a.bbox, rule.value));
        for (const b of candidates) {
          if (rule.layer === 'poly' && rule.otherLayer === 'contact') {
            const cx = Math.round((b.bbox.x1 + b.bbox.x2) / 2);
            const cy = Math.round((b.bbox.y1 + b.bbox.y2) / 2);
            if (polygonContainsPoint({ points: a.outer }, { x: cx, y: cy })) continue;
          }
          const dist = minPolygonDistance(a, b);
          if (dist < rule.value) {
            push(
              pairGapMarker(a.bbox, b.bbox),
              `${rule.layer}-${rule.otherLayer} spacing ${Math.round(dist)} nm < ${rule.value} nm (${rule.id})`,
            );
          }
        }
      }
      break;
    }
    case 'forbiddenOverlap': {
      if (!otherIndex) break;
      for (const a of polys) {
        const candidates = otherIndex.search(a.bbox);
        for (const b of candidates) {
          if (!rectIntersects(a.bbox, b.bbox, false)) continue;
          const inter = polygonClipping.intersection(a.clipPoly, b.clipPoly);
          const area = inter.reduce((acc, poly) => acc + clipPolyArea(poly), 0);
          if (area > 0) {
            push(
              makeRect(
                Math.max(a.bbox.x1, b.bbox.x1),
                Math.max(a.bbox.y1, b.bbox.y1),
                Math.min(a.bbox.x2, b.bbox.x2),
                Math.min(a.bbox.y2, b.bbox.y2),
              ),
              `Forbidden overlap between ${rule.layer} and ${rule.otherLayer} (${rule.id})`,
            );
          }
        }
      }
      break;
    }
    case 'enclosure': {
      const outerIndex = indexByLayer.get(rule.layer);
      for (const inner of otherPolys) {
        const overlapping = outerIndex
          ? outerIndex.search(inner.bbox).filter((o) => rectIntersects(o.bbox, inner.bbox, false))
          : [];
        if (overlapping.length === 0) {
          push(inner.bbox, `${rule.otherLayer} not enclosed by ${rule.layer} (${rule.id})`);
          continue;
        }
        const fastCovered = overlapping.some(
          (o) =>
            o.isRect &&
            inner.bbox.x1 - o.bbox.x1 >= rule.value &&
            o.bbox.x2 - inner.bbox.x2 >= rule.value &&
            inner.bbox.y1 - o.bbox.y1 >= rule.value &&
            o.bbox.y2 - inner.bbox.y2 >= rule.value,
        );
        if (fastCovered) continue;
        const expanded = rectToClipPolygon(expandRect(inner.bbox, rule.value));
        const diff = polygonClipping.difference(expanded, ...overlapping.map((o) => o.clipPoly));
        const uncovered = diff.reduce((acc, p) => acc + clipPolyArea(p), 0);
        if (uncovered > 0) {
          push(
            inner.bbox,
            `${rule.layer} enclosure of ${rule.otherLayer} < ${rule.value} nm (${rule.id})`,
          );
        }
      }
      break;
    }
    case 'extension': {
      if (!otherIndex) break;
      for (const poly of polys) {
        const diffs = otherIndex.search(poly.bbox);
        for (const diff of diffs) {
          if (!rectIntersects(poly.bbox, diff.bbox, false)) continue;
          const gates = polygonClipping.intersection(poly.clipPoly, diff.clipPoly);
          for (const gate of gates) {
            if (clipPolyArea(gate) <= 0) continue;
            const ring = gate[0] ?? [];
            const xs = ring.map(([x]) => Math.round(x));
            const ys = ring.map(([, y]) => Math.round(y));
            const gBox = makeRect(
              Math.min(...xs),
              Math.min(...ys),
              Math.max(...xs),
              Math.max(...ys),
            );
            const extY =
              gBox.y1 - poly.bbox.y1 >= rule.value && poly.bbox.y2 - gBox.y2 >= rule.value;
            const extX =
              gBox.x1 - poly.bbox.x1 >= rule.value && poly.bbox.x2 - gBox.x2 >= rule.value;
            if (!extY && !extX) {
              push(
                gBox,
                `${rule.layer} extension beyond ${rule.otherLayer} < ${rule.value} nm (${rule.id})`,
              );
            }
          }
        }
      }
      break;
    }
  }

  return out;
}

export function runDrc(
  library: Library,
  cellName: string,
  tech: TechFile,
  onProgress?: DrcProgressCallback,
): DrcResult {
  const t0 = performance.now();
  const flattened = flattenCell(library, cellName);

  const shapesByLayer = new Map<LayerId, Shape[]>();
  for (const fs of flattened.shapes) {
    const list = shapesByLayer.get(fs.shape.layer) ?? [];
    list.push(fs.shape);
    shapesByLayer.set(fs.shape.layer, list);
  }

  const mergedByLayer = new Map<LayerId, MergedPolygon[]>();
  const indexByLayer = new Map<LayerId, SpatialIndex<MergedPolygon>>();
  for (const [layer, shapes] of shapesByLayer.entries()) {
    const merged = mergeLayerShapesFast(shapes);
    mergedByLayer.set(layer, merged);
    const idx = new SpatialIndex<MergedPolygon>();
    idx.load(merged.map((m) => ({ rect: m.bbox, item: m })));
    indexByLayer.set(layer, idx);
  }

  const violations: DrcViolation[] = [];
  const byRule: Record<string, DrcViolation[]> = {};
  let vSeq = 0;
  const nextViolationId = () => `drc_${++vSeq}`;

  const totalRules = tech.rules.length;
  tech.rules.forEach((rule, idx) => {
    if (onProgress) {
      onProgress({ completedRules: idx, totalRules, currentRuleId: rule.id });
    }
    const found = checkLayerRule(rule, mergedByLayer, indexByLayer, nextViolationId);
    if (found.length > 0) {
      violations.push(...found);
      byRule[rule.id] = found;
    }
  });

  if (onProgress) {
    onProgress({ completedRules: totalRules, totalRules, currentRuleId: 'done' });
  }

  return {
    cellName,
    violations,
    byRule,
    elapsedMs: Math.round(performance.now() - t0),
    checkedShapes: flattened.shapes.length,
  };
}
