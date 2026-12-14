/**
 * Multi-PDK educational process definitions (SkyWater 130nm default, GF180MCU,
 * IHP SG13G2, FreePDK45, and SCMOS 180/350/500).
 * Simplified educational rules — not certified foundry signoff decks.
 */

import type { DesignRule, LayerDef, LayerElectrical, LayerId, TechFile } from '../core';
import { buildStandardPdkLayers, type PdkLayerSpec } from './pdkLayers';

export type { PdkLayerSpec } from './pdkLayers';

export interface PdkConfig {
  readonly id: string;
  readonly name: string;
  readonly processName: string;
  readonly lambdaNm: number;
  readonly vdd: number;
  readonly metalCount: number;
  readonly isEducational: true;
  readonly disclaimer: string;
  readonly layers: readonly PdkLayerSpec[];
}

export const PDK_CATALOG: readonly PdkConfig[] = [
  {
    id: 'sky130A',
    name: 'SkyWater 130nm (sky130A)',
    processName: 'SkyWater 130nm Open PDK (Educational)',
    lambdaNm: 75,
    vdd: 1.8,
    metalCount: 5,
    isEducational: true,
    disclaimer: 'Simplified λ-scaled educational rules for sky130A — not foundry signoff.',
    layers: buildStandardPdkLayers(5, 0),
  },
  {
    id: 'gf180mcuD',
    name: 'GF180MCU 180nm (gf180mcuD)',
    processName: 'GlobalFoundries 180nm MCU (Educational)',
    lambdaNm: 100,
    vdd: 3.3,
    metalCount: 5,
    isEducational: true,
    disclaimer: 'Simplified λ-scaled educational rules for gf180mcuD — not foundry signoff.',
    layers: buildStandardPdkLayers(5, 2),
  },
  {
    id: 'SG13G2',
    name: 'IHP SG13G2 130nm',
    processName: 'IHP SG13G2 130nm BiCMOS/CMOS (Educational)',
    lambdaNm: 65,
    vdd: 1.2,
    metalCount: 6,
    isEducational: true,
    disclaimer: 'Simplified λ-scaled educational rules for IHP SG13G2 — not foundry signoff.',
    layers: buildStandardPdkLayers(6, 4),
  },
  {
    id: 'freepdk45',
    name: 'FreePDK45 / PTM 45nm',
    processName: 'FreePDK45 Educational 45nm CMOS',
    lambdaNm: 25,
    vdd: 1.1,
    metalCount: 6,
    isEducational: true,
    disclaimer: 'Simplified λ-scaled educational rules for FreePDK45 — not foundry signoff.',
    layers: buildStandardPdkLayers(6, 6),
  },
  {
    id: 'scmos_180',
    name: 'Generic SCMOS 180nm',
    processName: 'MOSIS SCMOS 180nm Educational CMOS (6M)',
    lambdaNm: 90,
    vdd: 1.8,
    metalCount: 6,
    isEducational: true,
    disclaimer: 'Generic λ-scaled educational SCMOS 180nm deck — not foundry signoff.',
    layers: buildStandardPdkLayers(6, 8),
  },
  {
    id: 'scmos_350',
    name: 'Generic SCMOS 350nm',
    processName: 'MOSIS SCMOS 350nm Educational CMOS (4M)',
    lambdaNm: 175,
    vdd: 3.3,
    metalCount: 4,
    isEducational: true,
    disclaimer: 'Generic λ-scaled educational SCMOS 350nm deck — not foundry signoff.',
    layers: buildStandardPdkLayers(4, 10),
  },
  {
    id: 'scmos_500',
    name: 'Generic SCMOS 500nm',
    processName: 'MOSIS SCMOS 500nm Educational CMOS (3M)',
    lambdaNm: 250,
    vdd: 5.0,
    metalCount: 3,
    isEducational: true,
    disclaimer: 'Generic λ-scaled educational SCMOS 500nm deck — not foundry signoff.',
    layers: buildStandardPdkLayers(3, 12),
  },
];

export const DEFAULT_PDK_ID = 'sky130A';

const FALLBACK_PDK: PdkConfig = {
  id: 'sky130A',
  name: 'SkyWater 130nm (sky130A)',
  processName: 'SkyWater 130nm Open PDK (Educational)',
  lambdaNm: 75,
  vdd: 1.8,
  metalCount: 5,
  isEducational: true,
  disclaimer: 'Simplified λ-scaled educational rules for sky130A — not foundry signoff.',
  layers: buildStandardPdkLayers(5, 0),
};

export function getPdkById(id: string): PdkConfig {
  return PDK_CATALOG.find((p) => p.id === id) ?? PDK_CATALOG[0] ?? FALLBACK_PDK;
}

export function pdkToTechFile(pdk: PdkConfig): TechFile {
  const fullSpecs = buildStandardPdkLayers(6, 0);
  const activeMap = new Map(pdk.layers.map((l) => [l.id, l]));
  const lam = pdk.lambdaNm;
  const grid = Math.max(5, Math.round(lam / 10));

  const layers = {} as Record<LayerId, LayerDef>;
  const electrical: Partial<Record<LayerId, LayerElectrical>> = {};
  const rules: DesignRule[] = [];

  for (let i = 0; i < fullSpecs.length; i++) {
    const baseSpec = fullSpecs[i];
    if (!baseSpec) continue;
    const spec = activeMap.get(baseSpec.id) ?? baseSpec;
    const activeInPdk = activeMap.has(spec.id);
    layers[spec.id] = {
      id: spec.id,
      name: spec.name,
      shortName: spec.shortName,
      color: spec.color,
      fillPattern: spec.stipple,
      gdsLayer: spec.gdsLayer,
      gdsDatatype: spec.gdsDatatype,
      visible: activeInPdk,
      selectable: activeInPdk,
      drawingOrder: i + 1,
      isViaOrContact: spec.isVia,
    };
    electrical[spec.id] = {
      sheetResistanceOhmPerSq: spec.sheetRes,
      areaCapFfPerUm2: spec.areaCap,
      fringeCapFfPerUm: spec.fringeCap,
      thicknessNm: spec.thickness,
      elevationNm: spec.zBase,
    };
    if (!activeInPdk || spec.id === 'labels') continue;
    rules.push({
      id: spec.isVia ? `${spec.id.toUpperCase()}_EXACT` : `${spec.id.toUpperCase()}_W`,
      name: spec.isVia ? `${spec.name} exact size` : `${spec.name} min width`,
      type: spec.isVia ? 'exactSize' : 'minWidth',
      layer: spec.id,
      value: spec.minWidth * lam,
      description: spec.isVia
        ? `${spec.name} must be ${spec.minWidth}λ × ${spec.minWidth}λ`
        : `${spec.name} minimum width ${spec.minWidth}λ`,
    });
    if (spec.minSpacing > 0) {
      rules.push({
        id: `${spec.id.toUpperCase()}_S`,
        name: `${spec.name} min spacing`,
        type: 'minSpacing',
        layer: spec.id,
        value: spec.minSpacing * lam,
        description: `${spec.name} minimum spacing ${spec.minSpacing}λ`,
      });
    }
  }

  rules.push(
    {
      id: 'POLY_EXT_ND',
      name: 'Poly endcap over N+ Diff',
      type: 'extension',
      layer: 'poly',
      otherLayer: 'ndiff',
      value: 2 * lam,
      description: 'Poly gate extends >= 2λ past active N+ diffusion',
    },
    {
      id: 'POLY_EXT_PD',
      name: 'Poly endcap over P+ Diff',
      type: 'extension',
      layer: 'poly',
      otherLayer: 'pdiff',
      value: 2 * lam,
      description: 'Poly gate extends >= 2λ past active P+ diffusion',
    },
    {
      id: 'NW_ENC_PD',
      name: 'N-Well enclosure of P+ Diff',
      type: 'enclosure',
      layer: 'nwell',
      otherLayer: 'pdiff',
      value: 3 * lam,
      description: 'P+ diffusion enclosed inside N-Well by >= 3λ',
    },
    {
      id: 'NW_FORBID_ND',
      name: 'N+ Diff outside N-Well',
      type: 'forbiddenOverlap',
      layer: 'nwell',
      otherLayer: 'ndiff',
      value: 0,
      description: 'N+ diffusion cannot overlap N-Well',
    },
    {
      id: 'M1_ENC_CO',
      name: 'Metal1 enclosure of Contact',
      type: 'enclosure',
      layer: 'metal1',
      otherLayer: 'contact',
      value: lam,
      description: 'Metal 1 encloses contact by >= 1λ',
    },
    {
      id: 'M1_ENC_V1',
      name: 'Metal1 enclosure of Via1',
      type: 'enclosure',
      layer: 'metal1',
      otherLayer: 'via1',
      value: lam,
      description: 'Metal 1 encloses Via1 by >= 1λ',
    },
    {
      id: 'M2_ENC_V1',
      name: 'Metal2 enclosure of Via1',
      type: 'enclosure',
      layer: 'metal2',
      otherLayer: 'via1',
      value: lam,
      description: 'Metal 2 encloses Via1 by >= 1λ',
    },
  );

  return {
    name: pdk.id,
    processName: pdk.processName,
    dbuPerNm: 1,
    lambdaNm: lam,
    gridDbu: grid,
    layers,
    layerOrder: fullSpecs.map((s) => s.id),
    rules,
    electrical,
  };
}
