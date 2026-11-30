import polygonClipping from 'polygon-clipping';
import { describe, expect, it } from 'vitest';
import { shapeBoundingBox, type Cell } from '../src/core/cell';
import { rectArea, rectHeight, rectIntersects, rectWidth, type Rect } from '../src/core/geometry';
import type { LayerId } from '../src/core/layers';
import { DEFAULT_TECH } from '../src/core/tech';
import { buildInvCell, buildNand2Cell, buildNor2Cell, buildTgateCell } from '../src/core/stdcells';

function rectToRing(r: Rect): polygonClipping.Polygon {
  return [
    [
      [r.x1, r.y1],
      [r.x2, r.y1],
      [r.x2, r.y2],
      [r.x1, r.y2],
      [r.x1, r.y1],
    ],
  ];
}

function unionRects(rects: readonly Rect[]): polygonClipping.MultiPolygon {
  const [first, ...rest] = rects;
  if (!first) return [];
  return polygonClipping.union(rectToRing(first), ...rest.map(rectToRing));
}

function unionRectsToBBoxes(rects: readonly Rect[]): Rect[] {
  const merged = unionRects(rects);
  return merged.map((poly) => {
    const outer = poly[0] ?? [];
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (const [x, y] of outer) {
      if (x < x1) x1 = x;
      if (y < y1) y1 = y;
      if (x > x2) x2 = x;
      if (y > y2) y2 = y;
    }
    return { x1, y1, x2, y2 };
  });
}

function ringArea(poly: polygonClipping.Polygon): number {
  let total = 0;
  for (let rIdx = 0; rIdx < poly.length; rIdx++) {
    const ring = poly[rIdx] ?? [];
    let sum = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i];
      const b = ring[i + 1];
      if (!a || !b) continue;
      sum += a[0] * b[1] - b[0] * a[1];
    }
    const area = Math.abs(sum) / 2;
    total += rIdx === 0 ? area : -area;
  }
  return total;
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function minDistanceBetweenPolys(a: polygonClipping.Polygon, b: polygonClipping.Polygon): number {
  const ringA = a[0] ?? [];
  const ringB = b[0] ?? [];
  let minD = Infinity;
  for (let i = 0; i < ringA.length - 1; i++) {
    const a1 = ringA[i];
    const a2 = ringA[i + 1];
    if (!a1 || !a2) continue;
    for (let j = 0; j < ringB.length - 1; j++) {
      const b1 = ringB[j];
      const b2 = ringB[j + 1];
      if (!b1 || !b2) continue;
      minD = Math.min(
        minD,
        pointToSegmentDist(a1[0], a1[1], b1[0], b1[1], b2[0], b2[1]),
        pointToSegmentDist(a2[0], a2[1], b1[0], b1[1], b2[0], b2[1]),
        pointToSegmentDist(b1[0], b1[1], a1[0], a1[1], a2[0], a2[1]),
        pointToSegmentDist(b2[0], b2[1], a1[0], a1[1], a2[0], a2[1]),
      );
    }
  }
  return minD;
}

function assertCellObeysDefaultRules(cell: Cell): void {
  const byLayer = new Map<LayerId, Rect[]>();
  for (const s of cell.shapes) {
    const list = byLayer.get(s.layer) ?? [];
    list.push(shapeBoundingBox(s));
    byLayer.set(s.layer, list);
  }

  for (const rule of DEFAULT_TECH.rules) {
    const rects = byLayer.get(rule.layer) ?? [];

    if (rule.type === 'exactSize') {
      for (const r of rects) {
        expect(rectWidth(r), `${cell.name} ${rule.id} width`).toBe(rule.value);
        expect(rectHeight(r), `${cell.name} ${rule.id} height`).toBe(rule.value);
      }
    } else if (rule.type === 'minWidth' && rects.length > 0) {
      const merged = unionRects(rects);
      for (const poly of merged) {
        const ring = poly[0] ?? [];
        for (let i = 0; i < ring.length - 1; i++) {
          const a = ring[i];
          const b = ring[i + 1];
          if (!a || !b) continue;
          const segLen = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
          expect(segLen, `${cell.name} ${rule.id} edge length`).toBeGreaterThanOrEqual(rule.value);
        }
      }
    } else if (rule.type === 'minArea' && rects.length > 0) {
      const merged = unionRects(rects);
      for (const poly of merged) {
        expect(ringArea(poly), `${cell.name} ${rule.id} area`).toBeGreaterThanOrEqual(rule.value);
      }
    } else if (rule.type === 'minSpacing' && rects.length > 1) {
      const mergedPolys = unionRects(rects);
      for (let i = 0; i < mergedPolys.length; i++) {
        for (let j = i + 1; j < mergedPolys.length; j++) {
          const polyA = mergedPolys[i];
          const polyB = mergedPolys[j];
          if (!polyA || !polyB) continue;
          const dist = minDistanceBetweenPolys(polyA, polyB);
          expect(dist, `${cell.name} ${rule.id} spacing`).toBeGreaterThanOrEqual(rule.value);
        }
      }
    } else if (rule.type === 'forbiddenOverlap' && rule.otherLayer) {
      const otherRects = byLayer.get(rule.otherLayer) ?? [];
      for (const a of rects) {
        for (const b of otherRects) {
          expect(rectIntersects(a, b, false), `${cell.name} ${rule.id}`).toBe(false);
        }
      }
    } else if (rule.type === 'crossSpacing' && rule.otherLayer) {
      const otherRects = byLayer.get(rule.otherLayer) ?? [];
      const mergedPrimary = unionRects(rects);
      for (const a of rects) {
        for (const b of otherRects) {
          if (rule.layer === 'poly' && rule.otherLayer === 'contact') {
            const cx = (b.x1 + b.x2) / 2;
            const cy = (b.y1 + b.y2) / 2;
            const insidePoly = mergedPrimary.some((poly) => {
              const ring = poly[0] ?? [];
              let inside = false;
              for (let k = 0; k < ring.length - 1; k++) {
                const pA = ring[k];
                const pB = ring[k + 1];
                if (!pA || !pB) continue;
                if (pA[0] === pB[0] && pA[0] > cx) {
                  const yLo = Math.min(pA[1], pB[1]);
                  const yHi = Math.max(pA[1], pB[1]);
                  if (cy >= yLo && cy < yHi) inside = !inside;
                }
              }
              return inside;
            });
            if (insidePoly) continue;
          }
          const dx = Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
          const dy = Math.max(0, a.y1 - b.y2, b.y1 - a.y2);
          const dist = Math.hypot(dx, dy);
          expect(dist, `${cell.name} ${rule.id} crossSpacing`).toBeGreaterThanOrEqual(rule.value);
        }
      }
    } else if (rule.type === 'enclosure' && rule.otherLayer) {
      const innerRects = byLayer.get(rule.otherLayer) ?? [];
      for (const inner of innerRects) {
        const enclosing = rects.filter((outer) => rectIntersects(outer, inner, false));
        expect(enclosing.length, `${cell.name} ${rule.id} missing enclosure`).toBeGreaterThan(0);
        const mergedOuter = unionRectsToBBoxes(enclosing);
        const covering = mergedOuter.find(
          (o) =>
            inner.x1 - o.x1 >= rule.value &&
            o.x2 - inner.x2 >= rule.value &&
            inner.y1 - o.y1 >= rule.value &&
            o.y2 - inner.y2 >= rule.value,
        );
        expect(covering, `${cell.name} ${rule.id} margin >= ${rule.value}`).toBeDefined();
      }
    } else if (rule.type === 'extension' && rule.otherLayer) {
      const diffRects = byLayer.get(rule.otherLayer) ?? [];
      for (const polyRect of rects) {
        for (const diffRect of diffRects) {
          if (!rectIntersects(polyRect, diffRect, false)) continue;
          const topExt = polyRect.y2 - diffRect.y2;
          const botExt = diffRect.y1 - polyRect.y1;
          expect(topExt, `${cell.name} ${rule.id} top extension`).toBeGreaterThanOrEqual(
            rule.value,
          );
          expect(botExt, `${cell.name} ${rule.id} bot extension`).toBeGreaterThanOrEqual(
            rule.value,
          );
        }
      }
    }
  }

  for (const s of cell.shapes) {
    expect(rectArea(shapeBoundingBox(s))).toBeGreaterThan(0);
  }
}

describe('Built-in Standard Cells', () => {
  it('INV has required ports and obeys all DEFAULT_TECH rules', () => {
    const inv = buildInvCell();
    expect(inv.ports.map((p) => p.name).sort()).toEqual(['A', 'VDD', 'VSS', 'Y']);
    assertCellObeysDefaultRules(inv);
  });

  it('NAND2 has required ports and obeys all DEFAULT_TECH rules', () => {
    const nand2 = buildNand2Cell();
    expect(nand2.ports.map((p) => p.name).sort()).toEqual(['A', 'B', 'VDD', 'VSS', 'Y']);
    assertCellObeysDefaultRules(nand2);
  });

  it('NOR2 has required ports and obeys all DEFAULT_TECH rules', () => {
    const nor2 = buildNor2Cell();
    expect(nor2.ports.map((p) => p.name).sort()).toEqual(['A', 'B', 'VDD', 'VSS', 'Y']);
    assertCellObeysDefaultRules(nor2);
  });

  it('TGATE has required ports and obeys all DEFAULT_TECH rules', () => {
    const tgate = buildTgateCell();
    expect(tgate.ports.map((p) => p.name).sort()).toEqual(['A', 'B', 'EN', 'ENB', 'VDD', 'VSS']);
    assertCellObeysDefaultRules(tgate);
  });
});
