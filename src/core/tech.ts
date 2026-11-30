/**
 * Technology file definition and generic 180nm-style educational CMOS process.
 * Coordinates use integer database units where 1 DBU = 1 nm.
 */

import { ALL_LAYER_IDS, type LayerDef, type LayerId } from './layers';
import { DEFAULT_ELECTRICAL } from './techElectrical';
import { DEFAULT_RULES } from './techRules';

export type DesignRuleType =
  | 'minWidth'
  | 'minSpacing'
  | 'crossSpacing'
  | 'enclosure'
  | 'extension'
  | 'minArea'
  | 'exactSize'
  | 'forbiddenOverlap';

export interface DesignRule {
  readonly id: string;
  readonly name: string;
  readonly type: DesignRuleType;
  /** Primary layer (or enclosing/outer layer for enclosure/extension). */
  readonly layer: LayerId;
  /** Secondary layer for crossSpacing, enclosure, extension, or forbiddenOverlap. */
  readonly otherLayer?: LayerId;
  /** Numeric threshold in DBU (nm) or DBU^2 (nm^2) for minArea. */
  readonly value: number;
  readonly description: string;
}

export interface LayerElectrical {
  readonly sheetResistanceOhmPerSq: number;
  readonly areaCapFfPerUm2: number;
  readonly fringeCapFfPerUm: number;
  readonly thicknessNm: number;
  readonly elevationNm: number;
}

export interface TechFile {
  readonly name: string;
  readonly processName: string;
  readonly dbuPerNm: 1;
  readonly lambdaNm: number;
  readonly gridDbu: number;
  readonly layers: Record<LayerId, LayerDef>;
  readonly layerOrder: readonly LayerId[];
  readonly rules: readonly DesignRule[];
  readonly electrical: Partial<Record<LayerId, LayerElectrical>>;
}

const LAYERS: Record<LayerId, LayerDef> = {
  nwell: {
    id: 'nwell',
    name: 'N-Well',
    shortName: 'NW',
    color: '#22c55e',
    fillPattern: 'dots',
    gdsLayer: 42,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 1,
    isViaOrContact: false,
  },
  pwell: {
    id: 'pwell',
    name: 'P-Well',
    shortName: 'PW',
    color: '#84cc16',
    fillPattern: 'outline',
    gdsLayer: 41,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 2,
    isViaOrContact: false,
  },
  ndiff: {
    id: 'ndiff',
    name: 'N+ Diffusion',
    shortName: 'ND',
    color: '#10b981',
    fillPattern: 'hatched',
    gdsLayer: 1,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 3,
    isViaOrContact: false,
  },
  pdiff: {
    id: 'pdiff',
    name: 'P+ Diffusion',
    shortName: 'PD',
    color: '#f59e0b',
    fillPattern: 'hatched',
    gdsLayer: 2,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 4,
    isViaOrContact: false,
  },
  poly: {
    id: 'poly',
    name: 'Polysilicon',
    shortName: 'PO',
    color: '#ef4444',
    fillPattern: 'solid',
    gdsLayer: 46,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 5,
    isViaOrContact: false,
  },
  contact: {
    id: 'contact',
    name: 'Contact',
    shortName: 'CO',
    color: '#f8fafc',
    fillPattern: 'cross',
    gdsLayer: 48,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 6,
    isViaOrContact: true,
  },
  metal1: {
    id: 'metal1',
    name: 'Metal 1',
    shortName: 'M1',
    color: '#3b82f6',
    fillPattern: 'stipple',
    gdsLayer: 49,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 7,
    isViaOrContact: false,
  },
  via1: {
    id: 'via1',
    name: 'Via 1',
    shortName: 'V1',
    color: '#e2e8f0',
    fillPattern: 'cross',
    gdsLayer: 50,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 8,
    isViaOrContact: true,
  },
  metal2: {
    id: 'metal2',
    name: 'Metal 2',
    shortName: 'M2',
    color: '#a855f7',
    fillPattern: 'hatched',
    gdsLayer: 51,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 9,
    isViaOrContact: false,
  },
  via2: {
    id: 'via2',
    name: 'Via 2',
    shortName: 'V2',
    color: '#cbd5e1',
    fillPattern: 'cross',
    gdsLayer: 61,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 10,
    isViaOrContact: true,
  },
  metal3: {
    id: 'metal3',
    name: 'Metal 3',
    shortName: 'M3',
    color: '#06b6d4',
    fillPattern: 'stipple',
    gdsLayer: 62,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 11,
    isViaOrContact: false,
  },
  via3: {
    id: 'via3',
    name: 'Via 3',
    shortName: 'V3',
    color: '#94a3b8',
    fillPattern: 'cross',
    gdsLayer: 30,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 12,
    isViaOrContact: true,
  },
  metal4: {
    id: 'metal4',
    name: 'Metal 4',
    shortName: 'M4',
    color: '#ec4899',
    fillPattern: 'hatched',
    gdsLayer: 31,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 13,
    isViaOrContact: false,
  },
  via4: {
    id: 'via4',
    name: 'Via 4',
    shortName: 'V4',
    color: '#cbd5e1',
    fillPattern: 'cross',
    gdsLayer: 32,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 14,
    isViaOrContact: true,
  },
  metal5: {
    id: 'metal5',
    name: 'Metal 5',
    shortName: 'M5',
    color: '#eab308',
    fillPattern: 'stipple',
    gdsLayer: 33,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 15,
    isViaOrContact: false,
  },
  via5: {
    id: 'via5',
    name: 'Via 5',
    shortName: 'V5',
    color: '#e2e8f0',
    fillPattern: 'cross',
    gdsLayer: 34,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 16,
    isViaOrContact: true,
  },
  metal6: {
    id: 'metal6',
    name: 'Metal 6',
    shortName: 'M6',
    color: '#f97316',
    fillPattern: 'hatched',
    gdsLayer: 35,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 17,
    isViaOrContact: false,
  },
  labels: {
    id: 'labels',
    name: 'Labels / Pins',
    shortName: 'LBL',
    color: '#fde047',
    fillPattern: 'outline',
    gdsLayer: 63,
    gdsDatatype: 0,
    visible: true,
    selectable: true,
    drawingOrder: 18,
    isViaOrContact: false,
  },
};

export const DEFAULT_TECH: TechFile = {
  name: 'generic-180nm',
  processName: 'Generic 180nm Educational CMOS (1P6M)',
  dbuPerNm: 1,
  lambdaNm: 90,
  gridDbu: 10,
  layers: LAYERS,
  layerOrder: ALL_LAYER_IDS,
  rules: DEFAULT_RULES,
  electrical: DEFAULT_ELECTRICAL,
};
