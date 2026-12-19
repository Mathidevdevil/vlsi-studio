/**
 * Physically accurate CMOS Z-stackup computations & PBR material / edge helpers.
 * Zero React or DOM dependencies.
 */

import { rectIntersects, type LayerId, type Library, type Rect, type TechFile } from '../core';
import { getPdkById } from '../data/pdks';
import { extractCellNetlist } from '../extract/extractor';
import {
  SILICON_COLORS,
  SKY130_SCALE_BY_PDK,
  SUBSTRATE_SPEC,
  TECH_STACK_SKY130A,
  type StackLayerSpec,
} from './techStackData';

export { SUBSTRATE_SPEC, TECH_STACK_SKY130A, type StackLayerSpec };

export type MaterialVisualMode = 'eda' | 'silicon';

export interface MaterialPbrParams {
  readonly color: string;
  readonly metalness: number;
  readonly roughness: number;
  readonly opacity: number;
  readonly transparent: boolean;
  readonly depthWrite: boolean;
  readonly polygonOffset: boolean;
}

export interface LayerZSpan {
  readonly zMinUm: number;
  readonly zMaxUm: number;
  readonly thicknessUm: number;
}

export interface Box3DTransform {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly w: number;
  readonly h: number;
  readonly d: number;
}

export function buildPdkProcessStack(
  pdkId: string,
): Readonly<Partial<Record<LayerId, StackLayerSpec>>> {
  const pdk = getPdkById(pdkId);
  const scale = SKY130_SCALE_BY_PDK[pdk.id] ?? 1.0;
  const activeSet = new Set(pdk.layers.map((l) => l.id));
  const out: Partial<Record<LayerId, StackLayerSpec>> = {};

  for (const base of TECH_STACK_SKY130A) {
    if (!activeSet.has(base.id) && base.id !== 'nwell' && base.id !== 'pwell') continue;
    const zMinUm = Number((base.zMinUm * scale).toFixed(4));
    const thicknessUm = Number((base.thicknessUm * scale).toFixed(4));
    out[base.id] = {
      ...base,
      zMinUm,
      thicknessUm,
      zMaxUm: Number((zMinUm + thicknessUm).toFixed(4)),
    };
  }
  return out;
}

const EXPLODE_STEP_UM = 0.65;

export function computeLayerZSpan(
  spec: StackLayerSpec,
  stack: Readonly<Partial<Record<LayerId, StackLayerSpec>>>,
  zScale: number,
  explodeFrac: number,
  lowerOverride?: LayerId,
): LayerZSpan {
  const exp = Math.max(0, Math.min(1, explodeFrac));
  const zs = Math.max(0.5, zScale);

  if (spec.isVia && spec.connects) {
    const lowId = lowerOverride ?? spec.connects[0];
    const upId = spec.connects[1];
    const lowSpec = stack[lowId];
    const upSpec = stack[upId];
    if (lowSpec && upSpec) {
      const zMinUm = (lowSpec.zMaxUm + lowSpec.rank * exp * EXPLODE_STEP_UM) * zs;
      const zMaxUm = (upSpec.zMinUm + upSpec.rank * exp * EXPLODE_STEP_UM) * zs;
      return {
        zMinUm,
        zMaxUm: Math.max(zMinUm + 0.02 * zs, zMaxUm),
        thicknessUm: Math.max(0.02 * zs, zMaxUm - zMinUm),
      };
    }
  }

  const off = spec.rank * exp * EXPLODE_STEP_UM;
  const zMinUm = (spec.zMinUm + off) * zs;
  const thicknessUm = spec.thicknessUm * zs;
  return { zMinUm, zMaxUm: zMinUm + thicknessUm, thicknessUm };
}

export function resolveContactLowerLayer(
  contactRect: Rect,
  polyRects: readonly Rect[],
): 'poly' | 'ndiff' {
  for (const pr of polyRects) {
    if (rectIntersects(contactRect, pr)) return 'poly';
  }
  return 'ndiff';
}

export function getLayerPbrMaterialParams(
  layerId: LayerId,
  tech: TechFile,
  mode: MaterialVisualMode,
  opacityOverride?: number,
): MaterialPbrParams {
  const isWell = layerId === 'nwell' || layerId === 'pwell';
  const isDiff = layerId === 'ndiff' || layerId === 'pdiff';
  const isPoly = layerId === 'poly';
  const isMetalOrVia = !isWell && !isDiff && !isPoly;

  const baseColor =
    mode === 'silicon'
      ? (SILICON_COLORS[layerId] ?? tech.layers[layerId].color)
      : tech.layers[layerId].color;
  const defaultOpacity = isWell ? 0.28 : isDiff ? 0.92 : 0.98;
  const opacity =
    opacityOverride !== undefined ? Math.max(0.05, Math.min(1, opacityOverride)) : defaultOpacity;
  const transparent = isWell || opacity < 0.99;

  return {
    color: baseColor,
    metalness:
      mode === 'eda'
        ? isMetalOrVia
          ? 0.35
          : isDiff
            ? 0.2
            : 0.12
        : isMetalOrVia
          ? 0.78
          : isDiff
            ? 0.25
            : 0.14,
    roughness:
      mode === 'eda' ? (isMetalOrVia ? 0.45 : 0.55) : isMetalOrVia ? 0.25 : isDiff ? 0.45 : 0.65,
    opacity,
    transparent,
    depthWrite: !transparent,
    polygonOffset: isWell || isDiff,
  };
}

export function buildMergedEdgePositions(boxes: readonly Box3DTransform[]): Float32Array {
  const pos = new Float32Array(boxes.length * 24 * 3);
  let k = 0;
  for (const b of boxes) {
    const x0 = b.cx - b.w / 2;
    const x1 = b.cx + b.w / 2;
    const y0 = b.cy - b.h / 2;
    const y1 = b.cy + b.h / 2;
    const z0 = b.cz - b.d / 2;
    const z1 = b.cz + b.d / 2;
    const segs: readonly number[] = [
      x0,
      y0,
      z0,
      x1,
      y0,
      z0,
      x1,
      y0,
      z0,
      x1,
      y0,
      z1,
      x1,
      y0,
      z1,
      x0,
      y0,
      z1,
      x0,
      y0,
      z1,
      x0,
      y0,
      z0,
      x0,
      y1,
      z0,
      x1,
      y1,
      z0,
      x1,
      y1,
      z0,
      x1,
      y1,
      z1,
      x1,
      y1,
      z1,
      x0,
      y1,
      z1,
      x0,
      y1,
      z1,
      x0,
      y1,
      z0,
      x0,
      y0,
      z0,
      x0,
      y1,
      z0,
      x1,
      y0,
      z0,
      x1,
      y1,
      z0,
      x1,
      y0,
      z1,
      x1,
      y1,
      z1,
      x0,
      y0,
      z1,
      x0,
      y1,
      z1,
    ];
    for (let i = 0; i < segs.length; i++) {
      pos[k++] = segs[i] ?? 0;
    }
  }
  return pos;
}

export function buildNetLookup(
  library: Library,
  activeCellName: string,
  tech: TechFile,
): (layer: LayerId, rect: Rect) => string | null {
  try {
    const netlist = extractCellNetlist(library, activeCellName, tech, false);
    const byLayer = new Map<LayerId, Array<{ readonly rect: Rect; readonly name: string }>>();
    for (const net of netlist.nets) {
      for (const s of net.shapes) {
        const list = byLayer.get(s.layer);
        if (list) list.push({ rect: s.rect, name: net.name });
        else byLayer.set(s.layer, [{ rect: s.rect, name: net.name }]);
      }
    }
    return (layer, rect) => {
      const candidates = byLayer.get(layer);
      if (!candidates) return null;
      for (const c of candidates) {
        if (rectIntersects(c.rect, rect)) return c.name;
      }
      return null;
    };
  } catch {
    return () => null;
  }
}
