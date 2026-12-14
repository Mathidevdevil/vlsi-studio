import type { LayerId } from '../core';
import type { FillPattern } from '../core/layers';
import { BEOL_LAYERS, type LayerTuple } from './pdkBeolLayers';

export interface PdkLayerSpec {
  readonly id: LayerId;
  readonly name: string;
  readonly shortName: string;
  readonly hotkey: string;
  readonly color: string;
  readonly alpha: number;
  readonly stipple: FillPattern;
  readonly gdsLayer: number;
  readonly gdsDatatype: number;
  readonly minWidth: number;
  readonly minSpacing: number;
  readonly enclosure: number;
  readonly conductive: boolean;
  readonly isVia: boolean;
  readonly connects?: readonly [LayerId, LayerId];
  readonly zBase: number;
  readonly thickness: number;
  readonly sheetRes: number;
  readonly areaCap: number;
  readonly fringeCap: number;
}

function mk(t: LayerTuple, nwOffset = 0): PdkLayerSpec {
  const isWell = t[0] === 'nwell' || t[0] === 'pwell';
  return {
    id: t[0],
    name: t[1],
    shortName: t[2],
    hotkey: t[3],
    color: t[4],
    alpha: t[5],
    stipple: t[6],
    gdsLayer: isWell ? t[7] + nwOffset : t[7],
    gdsDatatype: t[8],
    minWidth: t[9],
    minSpacing: t[10],
    enclosure: t[11],
    conductive: t[0] !== 'labels',
    isVia: t[12],
    ...(t[13] ? { connects: t[13] } : {}),
    zBase: t[14],
    thickness: t[15],
    sheetRes: t[16],
    areaCap: t[17],
    fringeCap: t[18],
  };
}

const FEOL_LAYERS: readonly LayerTuple[] = [
  [
    'nwell',
    'N-Well',
    'NW',
    '1',
    '#22c55e',
    0.28,
    'dots',
    64,
    20,
    10,
    10,
    4,
    false,
    undefined,
    -1200,
    1200,
    800,
    0,
    0,
  ],
  [
    'pwell',
    'P-Well',
    'PW',
    '2',
    '#84cc16',
    0.24,
    'outline',
    41,
    0,
    10,
    10,
    4,
    false,
    undefined,
    -1200,
    1200,
    800,
    0,
    0,
  ],
  [
    'ndiff',
    'N+ Diffusion',
    'ND',
    '3',
    '#10b981',
    0.55,
    'hatched',
    65,
    20,
    3,
    3,
    2,
    false,
    undefined,
    -180,
    180,
    12,
    0.9,
    0.2,
  ],
  [
    'pdiff',
    'P+ Diffusion',
    'PD',
    '4',
    '#f59e0b',
    0.55,
    'hatched',
    65,
    44,
    3,
    3,
    2,
    false,
    undefined,
    -180,
    180,
    14,
    0.95,
    0.2,
  ],
  [
    'poly',
    'Polysilicon (Gate)',
    'PO',
    '5',
    '#ef4444',
    0.72,
    'solid',
    66,
    20,
    2,
    3,
    2,
    false,
    undefined,
    15,
    180,
    10,
    0.1,
    0.05,
  ],
  [
    'contact',
    'Contact (CO)',
    'CO',
    '6',
    '#f8fafc',
    0.9,
    'cross',
    66,
    44,
    2,
    2,
    1,
    true,
    ['ndiff', 'metal1'],
    15,
    600,
    12,
    0,
    0,
  ],
  [
    'metal1',
    'Metal 1',
    'M1',
    '7',
    '#3b82f6',
    0.62,
    'stipple',
    68,
    20,
    3,
    3,
    1,
    false,
    undefined,
    615,
    360,
    0.12,
    0.038,
    0.055,
  ],
  [
    'via1',
    'Via 1',
    'V1',
    '8',
    '#e2e8f0',
    0.9,
    'cross',
    68,
    44,
    2,
    3,
    1,
    true,
    ['metal1', 'metal2'],
    975,
    450,
    4.5,
    0,
    0,
  ],
  [
    'metal2',
    'Metal 2',
    'M2',
    '9',
    '#a855f7',
    0.62,
    'hatched',
    69,
    20,
    3,
    3,
    1,
    false,
    undefined,
    1425,
    360,
    0.12,
    0.031,
    0.052,
  ],
];

export function buildStandardPdkLayers(metalCount: number, gdsOffset = 0): readonly PdkLayerSpec[] {
  const hidden = new Set<LayerId>();
  if (metalCount < 6) {
    hidden.add('via5');
    hidden.add('metal6');
  }
  if (metalCount < 5) {
    hidden.add('via4');
    hidden.add('metal5');
  }
  if (metalCount < 4) {
    hidden.add('via3');
    hidden.add('metal4');
  }
  return [...FEOL_LAYERS, ...BEOL_LAYERS]
    .filter((t) => !hidden.has(t[0]))
    .map((t) => mk(t, gdsOffset));
}
