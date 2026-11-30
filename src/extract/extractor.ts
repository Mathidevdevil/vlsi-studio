/**
 * Pure layout-to-netlist & parasitic RC extractor.
 * Recognizes NMOS (poly over ndiff) and PMOS (poly over pdiff in nwell),
 * splits diffusions at gates, performs union-find connectivity across touching shapes & contacts/vias,
 * and outputs structured ExtractedNetlist + SPICE subckt text.
 * Zero DOM or React dependencies.
 */

import polygonClipping from 'polygon-clipping';
import {
  SpatialIndex,
  flattenCell,
  makeRect,
  rectHeight,
  rectIntersects,
  rectWidth,
  type LayerId,
  type Library,
  type Rect,
  type Shape,
  type TechFile,
} from '../core';
import { clipPolyArea, mergeLayerShapesFast, type MergedPolygon } from '../drc/geometryHelpers';
import {
  UnionFind,
  formatExtractedSpiceSubckt,
  polyOverlapsRect,
  polyPerimeterUm,
  polysOverlapOrTouch,
  ringBBox,
  splitDiffByPoly,
} from './spiceFormatter';
import type { ExtractedNet, ExtractedNetlist, MosfetDevice, NetShapeRef } from './types';

interface ConductiveNode {
  readonly idx: number;
  readonly layer: LayerId;
  readonly poly: MergedPolygon;
}

const VIA_PAIRS: ReadonlyArray<{ via: LayerId; lower: LayerId; upper: LayerId }> = [
  { via: 'via1', lower: 'metal1', upper: 'metal2' },
  { via: 'via2', lower: 'metal2', upper: 'metal3' },
  { via: 'via3', lower: 'metal3', upper: 'metal4' },
  { via: 'via4', lower: 'metal4', upper: 'metal5' },
  { via: 'via5', lower: 'metal5', upper: 'metal6' },
];

const CONDUCTIVE_LAYERS: readonly LayerId[] = [
  'nwell',
  'pwell',
  'ndiff',
  'pdiff',
  'poly',
  'contact',
  'metal1',
  'via1',
  'metal2',
  'via2',
  'metal3',
  'via3',
  'metal4',
  'via4',
  'metal5',
  'via5',
  'metal6',
];

function isPowerNetName(name: string): boolean {
  const up = name.toUpperCase();
  return up === 'VDD' || up === 'VCC' || up === 'VSS' || up === 'GND' || up === '0';
}

export function extractCellNetlist(
  library: Library,
  cellName: string,
  tech: TechFile,
  includeParasitics = true,
): ExtractedNetlist {
  const t0 = performance.now();
  const flattened = flattenCell(library, cellName);

  const rawByLayer = new Map<LayerId, Shape[]>();
  for (const fs of flattened.shapes) {
    const list = rawByLayer.get(fs.shape.layer) ?? [];
    list.push(fs.shape);
    rawByLayer.set(fs.shape.layer, list);
  }

  const mergedPoly = mergeLayerShapesFast(rawByLayer.get('poly') ?? []);
  const mergedNdiffRaw = mergeLayerShapesFast(rawByLayer.get('ndiff') ?? []);
  const mergedPdiffRaw = mergeLayerShapesFast(rawByLayer.get('pdiff') ?? []);
  const mergedNwell = mergeLayerShapesFast(rawByLayer.get('nwell') ?? []);

  const ndiffActive = mergeLayerShapesFast(splitDiffByPoly(mergedNdiffRaw, mergedPoly, 'ndiff'));
  const pdiffActive = mergeLayerShapesFast(splitDiffByPoly(mergedPdiffRaw, mergedPoly, 'pdiff'));

  const layerPolys = new Map<LayerId, MergedPolygon[]>();
  for (const lid of CONDUCTIVE_LAYERS) {
    if (lid === 'ndiff') layerPolys.set(lid, ndiffActive);
    else if (lid === 'pdiff') layerPolys.set(lid, pdiffActive);
    else if (lid === 'poly') layerPolys.set(lid, mergedPoly);
    else if (lid === 'nwell') layerPolys.set(lid, mergedNwell);
    else layerPolys.set(lid, mergeLayerShapesFast(rawByLayer.get(lid) ?? []));
  }

  const nodes: ConductiveNode[] = [];
  const indexByLayer = new Map<LayerId, SpatialIndex<ConductiveNode>>();
  for (const lid of CONDUCTIVE_LAYERS) {
    const idx = new SpatialIndex<ConductiveNode>();
    const list = layerPolys.get(lid) ?? [];
    const entries: Array<{ rect: Rect; item: ConductiveNode }> = [];
    for (const poly of list) {
      const node: ConductiveNode = { idx: nodes.length, layer: lid, poly };
      nodes.push(node);
      entries.push({ rect: poly.bbox, item: node });
    }
    idx.load(entries);
    indexByLayer.set(lid, idx);
  }

  const uf = new UnionFind(nodes.length);

  // Contacts connect metal1 <-> (poly | ndiff | pdiff), or well tap (nwell | pwell) when not on diff/poly
  for (const co of indexByLayer.get('contact')?.all() ?? []) {
    for (const m1 of indexByLayer.get('metal1')?.search(co.poly.bbox) ?? []) {
      if (polysOverlapOrTouch(co.poly, m1.poly)) uf.union(co.idx, m1.idx);
    }
    let hitDev = false;
    for (const targetLayer of ['poly', 'ndiff', 'pdiff'] as const) {
      for (const t of indexByLayer.get(targetLayer)?.search(co.poly.bbox) ?? []) {
        if (polysOverlapOrTouch(co.poly, t.poly)) {
          uf.union(co.idx, t.idx);
          hitDev = true;
        }
      }
    }
    if (!hitDev) {
      for (const wellLayer of ['nwell', 'pwell'] as const) {
        for (const w of indexByLayer.get(wellLayer)?.search(co.poly.bbox) ?? []) {
          if (polysOverlapOrTouch(co.poly, w.poly)) uf.union(co.idx, w.idx);
        }
      }
    }
  }

  for (const vp of VIA_PAIRS) {
    for (const v of indexByLayer.get(vp.via)?.all() ?? []) {
      for (const lo of indexByLayer.get(vp.lower)?.search(v.poly.bbox) ?? []) {
        if (polysOverlapOrTouch(v.poly, lo.poly)) uf.union(v.idx, lo.idx);
      }
      for (const hi of indexByLayer.get(vp.upper)?.search(v.poly.bbox) ?? []) {
        if (polysOverlapOrTouch(v.poly, hi.poly)) uf.union(v.idx, hi.idx);
      }
    }
  }

  const rootNames = new Map<number, string>();
  const portNamesSet = new Set<string>();

  for (const fp of flattened.ports) {
    portNamesSet.add(fp.port.name);
    for (const h of indexByLayer.get(fp.port.layer)?.search(fp.port.rect) ?? []) {
      if (polyOverlapsRect(h.poly, fp.port.rect)) {
        const root = uf.find(h.idx);
        const existing = rootNames.get(root);
        if (!existing || isPowerNetName(fp.port.name)) {
          rootNames.set(root, fp.port.name);
        }
      }
    }
  }

  for (const fl of flattened.labels) {
    const ptRect = makeRect(
      fl.label.position.x,
      fl.label.position.y,
      fl.label.position.x,
      fl.label.position.y,
    );
    const searchLayers: readonly LayerId[] =
      fl.label.layer === 'labels'
        ? ['metal1', 'metal2', 'poly', 'ndiff', 'pdiff']
        : [fl.label.layer];
    for (const lid of searchLayers) {
      for (const h of indexByLayer.get(lid)?.search(ptRect) ?? []) {
        if (!polyOverlapsRect(h.poly, ptRect)) continue;
        const root = uf.find(h.idx);
        if (!rootNames.has(root)) rootNames.set(root, fl.label.text);
      }
    }
  }

  let autoSeq = 0;
  const getNetName = (nodeIdx: number): string => {
    const root = uf.find(nodeIdx);
    const known = rootNames.get(root);
    if (known) return known;
    const generated = `net_${++autoSeq}`;
    rootNames.set(root, generated);
    return generated;
  };

  const devices: MosfetDevice[] = [];
  let devSeq = 0;

  const extractFetsForDiff = (
    diffPolys: readonly MergedPolygon[],
    activeLayer: 'ndiff' | 'pdiff',
    type: 'nmos' | 'pmos',
  ) => {
    const polyIdx = indexByLayer.get('poly');
    const activeIdx = indexByLayer.get(activeLayer);
    const nwellIdx = indexByLayer.get('nwell');
    if (!polyIdx || !activeIdx) return;

    for (const d of diffPolys) {
      for (const pNode of polyIdx.search(d.bbox)) {
        if (!rectIntersects(d.bbox, pNode.poly.bbox, false)) continue;
        const inter = polygonClipping.intersection(d.clipPoly, pNode.poly.clipPoly);
        for (const gatePoly of inter) {
          if (clipPolyArea(gatePoly) <= 0) continue;
          const gBox = ringBBox(gatePoly[0] ?? []);
          if (type === 'pmos') {
            const inNwell = (nwellIdx?.search(gBox) ?? []).some(
              (nw) =>
                gBox.x1 >= nw.poly.bbox.x1 &&
                gBox.x2 <= nw.poly.bbox.x2 &&
                gBox.y1 >= nw.poly.bbox.y1 &&
                gBox.y2 <= nw.poly.bbox.y2,
            );
            if (!inNwell) continue;
          }

          const expanded = makeRect(gBox.x1 - 1, gBox.y1 - 1, gBox.x2 + 1, gBox.y2 + 1);
          const touchingActive = activeIdx
            .search(expanded)
            .filter((a) => polyOverlapsRect(a.poly, expanded));

          const horizSD = touchingActive.some(
            (a) => a.poly.bbox.x2 <= gBox.x1 + 1 || a.poly.bbox.x1 >= gBox.x2 - 1,
          );
          const lNm = horizSD ? rectWidth(gBox) : rectHeight(gBox);
          const wNm = horizSD ? rectHeight(gBox) : rectWidth(gBox);

          const sd0 = touchingActive[0];
          const sd1 = touchingActive[1] ?? sd0;
          const gateNet = getNetName(pNode.idx);
          const sourceNet = sd0 ? getNetName(sd0.idx) : 'NC';
          const drainNet = sd1 ? getNetName(sd1.idx) : sourceNet;

          const wellLayer: LayerId = type === 'pmos' ? 'nwell' : 'pwell';
          const wellHit = (indexByLayer.get(wellLayer)?.search(gBox) ?? [])[0];
          const bodyNet = wellHit
            ? (rootNames.get(uf.find(wellHit.idx)) ?? (type === 'pmos' ? 'VDD' : 'VSS'))
            : type === 'pmos'
              ? 'VDD'
              : 'VSS';

          devices.push({
            id: `M${++devSeq}`,
            type,
            wNm,
            lNm,
            gateNet,
            sourceNet,
            drainNet,
            bodyNet,
            asUm2: sd0 ? Number((sd0.poly.area / 1e6).toFixed(4)) : 0,
            adUm2: sd1 ? Number((sd1.poly.area / 1e6).toFixed(4)) : 0,
            psUm: sd0 ? Number(polyPerimeterUm(sd0.poly).toFixed(3)) : 0,
            pdUm: sd1 ? Number(polyPerimeterUm(sd1.poly).toFixed(3)) : 0,
            gateBBox: gBox,
          });
        }
      }
    }
  };

  extractFetsForDiff(mergedNdiffRaw, 'ndiff', 'nmos');
  extractFetsForDiff(mergedPdiffRaw, 'pdiff', 'pmos');

  const netShapesMap = new Map<string, { shapes: NetShapeRef[]; capFf: number; resOhm: number }>();
  for (const node of nodes) {
    if (node.layer === 'nwell' || node.layer === 'pwell') continue;
    const netName = getNetName(node.idx);
    const entry = netShapesMap.get(netName) ?? { shapes: [], capFf: 0, resOhm: 0 };
    entry.shapes.push({ layer: node.layer, rect: node.poly.bbox });

    if (includeParasitics) {
      const elec = tech.electrical[node.layer];
      if (elec) {
        const areaUm2 = node.poly.area / 1e6;
        const perimUm = polyPerimeterUm(node.poly);
        entry.capFf += elec.areaCapFfPerUm2 * areaUm2 + elec.fringeCapFfPerUm * perimUm;
        const w = Math.max(1, Math.min(rectWidth(node.poly.bbox), rectHeight(node.poly.bbox)));
        const l = Math.max(rectWidth(node.poly.bbox), rectHeight(node.poly.bbox));
        entry.resOhm += elec.sheetResistanceOhmPerSq * (l / w);
      }
    }
    netShapesMap.set(netName, entry);
  }

  const nets: ExtractedNet[] = Array.from(netShapesMap.entries())
    .map(([name, info]) => ({
      name,
      isPower: isPowerNetName(name),
      isPort: portNamesSet.has(name),
      shapes: info.shapes,
      totalCapFf: Number(info.capFf.toFixed(4)),
      totalResOhm: Number(info.resOhm.toFixed(3)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const ports = Array.from(portNamesSet).sort();
  return {
    cellName,
    ports,
    devices,
    nets,
    parasiticsEnabled: includeParasitics,
    spiceText: formatExtractedSpiceSubckt(cellName, ports, devices, nets, tech, includeParasitics),
    elapsedMs: Math.round(performance.now() - t0),
  };
}
