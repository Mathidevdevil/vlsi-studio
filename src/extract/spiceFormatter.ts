/**
 * Geometry, Union-Find, and SPICE formatting helpers for layout extraction.
 * Zero DOM or React dependencies.
 */

import polygonClipping from 'polygon-clipping';
import { makeRect, rectIntersects, type Rect, type Shape, type TechFile } from '../core';
import { clipPolyArea, rectToClipPolygon, type MergedPolygon } from '../drc/geometryHelpers';
import type { ExtractedNet, MosfetDevice } from './types';

export class UnionFind {
  private readonly parent: Int32Array;
  constructor(size: number) {
    this.parent = new Int32Array(size);
    for (let i = 0; i < size; i++) this.parent[i] = i;
  }
  find(x: number): number {
    let cur = x;
    while (this.parent[cur] !== cur) {
      const p = this.parent[cur] ?? cur;
      this.parent[cur] = this.parent[p] ?? p;
      cur = p;
    }
    return cur;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[rb] = ra;
  }
}

export function polysOverlapOrTouch(a: MergedPolygon, b: MergedPolygon): boolean {
  if (!rectIntersects(a.bbox, b.bbox, true)) return false;
  if (a.isRect && b.isRect) return true;
  return polygonClipping.intersection(a.clipPoly, b.clipPoly).length > 0;
}

export function polyOverlapsRect(a: MergedPolygon, r: Rect): boolean {
  if (!rectIntersects(a.bbox, r, true)) return false;
  if (a.isRect) return true;
  return polygonClipping.intersection(a.clipPoly, rectToClipPolygon(r)).length > 0;
}

export function ringBBox(ring: polygonClipping.Ring): Rect {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const [x, y] of ring) {
    if (x < x1) x1 = x;
    if (y < y1) y1 = y;
    if (x > x2) x2 = x;
    if (y > y2) y2 = y;
  }
  return makeRect(Math.round(x1), Math.round(y1), Math.round(x2), Math.round(y2));
}

export function splitDiffByPoly(
  diffs: readonly MergedPolygon[],
  polys: readonly MergedPolygon[],
  diffLayer: 'ndiff' | 'pdiff',
): Shape[] {
  const out: Shape[] = [];
  let seq = 0;
  for (const d of diffs) {
    const touchingPolys = polys.filter((p) => rectIntersects(d.bbox, p.bbox, false));
    const pieces =
      touchingPolys.length === 0
        ? [d.clipPoly]
        : polygonClipping.difference(d.clipPoly, ...touchingPolys.map((p) => p.clipPoly));
    for (const piece of pieces) {
      if (clipPolyArea(piece) <= 0) continue;
      const outer = (piece[0] ?? []).slice(0, -1).map(([x, y]) => ({
        x: Math.round(x),
        y: Math.round(y),
      }));
      if (outer.length < 4) continue;
      const b = ringBBox(piece[0] ?? []);
      out.push({
        id: `${diffLayer}_act_${++seq}`,
        kind: outer.length === 4 ? 'rect' : 'polygon',
        layer: diffLayer,
        ...(outer.length === 4 ? { rect: b } : { polygon: { points: outer } }),
      } as Shape);
    }
  }
  return out;
}

export function polyPerimeterUm(poly: MergedPolygon): number {
  let perimNm = 0;
  for (let i = 0; i < poly.outer.length; i++) {
    const a = poly.outer[i];
    const b = poly.outer[(i + 1) % poly.outer.length];
    if (a && b) perimNm += Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }
  return perimNm / 1000;
}

export function formatExtractedSpiceSubckt(
  cellName: string,
  ports: readonly string[],
  devices: readonly MosfetDevice[],
  nets: readonly ExtractedNet[],
  tech: TechFile,
  includeParasitics: boolean,
): string {
  const spiceLines: string[] = [
    `* Extracted by VLSI Studio (${tech.processName})`,
    `.subckt ${cellName} ${ports.join(' ')}`,
  ];
  for (const d of devices) {
    const model = d.type === 'nmos' ? 'nmos_180' : 'pmos_180';
    spiceLines.push(
      `${d.id} ${d.drainNet} ${d.gateNet} ${d.sourceNet} ${d.bodyNet} ${model} W=${(d.wNm / 1000).toFixed(3)}u L=${(d.lNm / 1000).toFixed(3)}u AS=${d.asUm2}p AD=${d.adUm2}p PS=${d.psUm}u PD=${d.pdUm}u`,
    );
  }
  if (includeParasitics) {
    let cSeq = 0;
    for (const net of nets) {
      if (!net.isPower && net.totalCapFf > 0.001) {
        spiceLines.push(`C_p${++cSeq} ${net.name} 0 ${net.totalCapFf}f`);
      }
    }
  }
  spiceLines.push(`.ends ${cellName}`);
  return spiceLines.join('\n');
}
