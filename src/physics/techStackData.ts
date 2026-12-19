/**
 * Static CMOS / SKY130A process stackup tables and silicon material palettes.
 * Zero React or DOM dependencies.
 */

import type { LayerId } from '../core';

export interface StackLayerSpec {
  readonly id: LayerId;
  readonly label: string;
  readonly zMinUm: number;
  readonly thicknessUm: number;
  readonly zMaxUm: number;
  readonly rank: number;
  readonly isVia: boolean;
  readonly connects?: readonly [LayerId, LayerId];
  readonly translucent?: boolean;
  readonly polygonOffset?: boolean;
}

export const SUBSTRATE_SPEC = {
  zMinUm: -1.5,
  zMaxUm: 0.0,
  thicknessUm: 1.5,
  color: '#181c24',
  metalness: 0.35,
  roughness: 0.45,
} as const;

export const TECH_STACK_SKY130A: ReadonlyArray<StackLayerSpec> = [
  {
    id: 'nwell',
    label: 'nwell',
    zMinUm: 0.0,
    thicknessUm: 0.3,
    zMaxUm: 0.3,
    rank: 1,
    isVia: false,
    translucent: true,
    polygonOffset: true,
  },
  {
    id: 'pwell',
    label: 'pwell',
    zMinUm: 0.0,
    thicknessUm: 0.3,
    zMaxUm: 0.3,
    rank: 1,
    isVia: false,
    translucent: true,
    polygonOffset: true,
  },
  {
    id: 'ndiff',
    label: 'diff',
    zMinUm: 0.0,
    thicknessUm: 0.25,
    zMaxUm: 0.25,
    rank: 1,
    isVia: false,
  },
  {
    id: 'pdiff',
    label: 'tap/pdiff',
    zMinUm: 0.0,
    thicknessUm: 0.25,
    zMaxUm: 0.25,
    rank: 1,
    isVia: false,
  },
  {
    id: 'poly',
    label: 'poly',
    zMinUm: 0.27,
    thicknessUm: 0.18,
    zMaxUm: 0.45,
    rank: 2,
    isVia: false,
  },
  {
    id: 'contact',
    label: 'licon/li1/mcon',
    zMinUm: 0.25,
    thicknessUm: 1.13,
    zMaxUm: 1.38,
    rank: 2,
    isVia: true,
    connects: ['ndiff', 'metal1'],
  },
  {
    id: 'metal1',
    label: 'met1',
    zMinUm: 1.38,
    thicknessUm: 0.36,
    zMaxUm: 1.74,
    rank: 3,
    isVia: false,
  },
  {
    id: 'via1',
    label: 'via1',
    zMinUm: 1.74,
    thicknessUm: 0.27,
    zMaxUm: 2.01,
    rank: 3,
    isVia: true,
    connects: ['metal1', 'metal2'],
  },
  {
    id: 'metal2',
    label: 'met2',
    zMinUm: 2.01,
    thicknessUm: 0.36,
    zMaxUm: 2.37,
    rank: 4,
    isVia: false,
  },
  {
    id: 'via2',
    label: 'via2',
    zMinUm: 2.37,
    thicknessUm: 0.42,
    zMaxUm: 2.79,
    rank: 4,
    isVia: true,
    connects: ['metal2', 'metal3'],
  },
  {
    id: 'metal3',
    label: 'met3',
    zMinUm: 2.79,
    thicknessUm: 0.84,
    zMaxUm: 3.63,
    rank: 5,
    isVia: false,
  },
  {
    id: 'via3',
    label: 'via3',
    zMinUm: 3.63,
    thicknessUm: 0.42,
    zMaxUm: 4.05,
    rank: 5,
    isVia: true,
    connects: ['metal3', 'metal4'],
  },
  {
    id: 'metal4',
    label: 'met4',
    zMinUm: 4.05,
    thicknessUm: 0.84,
    zMaxUm: 4.89,
    rank: 6,
    isVia: false,
  },
  {
    id: 'via4',
    label: 'via4',
    zMinUm: 4.89,
    thicknessUm: 0.48,
    zMaxUm: 5.37,
    rank: 6,
    isVia: true,
    connects: ['metal4', 'metal5'],
  },
  {
    id: 'metal5',
    label: 'met5',
    zMinUm: 5.37,
    thicknessUm: 1.26,
    zMaxUm: 6.63,
    rank: 7,
    isVia: false,
  },
  {
    id: 'via5',
    label: 'via5',
    zMinUm: 6.63,
    thicknessUm: 0.5,
    zMaxUm: 7.13,
    rank: 7,
    isVia: true,
    connects: ['metal5', 'metal6'],
  },
  {
    id: 'metal6',
    label: 'met6',
    zMinUm: 7.13,
    thicknessUm: 1.5,
    zMaxUm: 8.63,
    rank: 8,
    isVia: false,
  },
];

export const SKY130_SCALE_BY_PDK: Readonly<Record<string, number>> = {
  sky130A: 1.0,
  gf180mcuD: 1.18,
  SG13G2: 0.92,
  freepdk45: 0.42,
  scmos_180: 1.05,
  scmos_350: 1.4,
  scmos_500: 1.7,
};

export const SILICON_COLORS: Partial<Record<LayerId, string>> = {
  nwell: '#1e3a32',
  pwell: '#2a3342',
  ndiff: '#285244',
  pdiff: '#52394a',
  poly: '#3d4452',
  contact: '#a8b3c2',
  metal1: '#c87544',
  via1: '#b8764f',
  metal2: '#d07d4b',
  via2: '#b8764f',
  metal3: '#d68553',
  via3: '#b8764f',
  metal4: '#db8f5e',
  via4: '#b8764f',
  metal5: '#cfd6e0',
  via5: '#b8d0e0',
  metal6: '#d7dee8',
};
