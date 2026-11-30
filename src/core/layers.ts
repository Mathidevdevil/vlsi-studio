/**
 * Technology layer identifiers and visual/GDSII metadata.
 * Zero DOM or React dependencies.
 */

export const ALL_LAYER_IDS = [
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
  'labels',
] as const;

export type LayerId = (typeof ALL_LAYER_IDS)[number];

export type FillPattern = 'solid' | 'hatched' | 'cross' | 'dots' | 'stipple' | 'outline';

export interface LayerDef {
  readonly id: LayerId;
  readonly name: string;
  readonly shortName: string;
  readonly color: string;
  readonly fillPattern: FillPattern;
  readonly gdsLayer: number;
  readonly gdsDatatype: number;
  readonly visible: boolean;
  readonly selectable: boolean;
  readonly drawingOrder: number;
  readonly isViaOrContact: boolean;
}

export function isLayerId(value: string): value is LayerId {
  return (ALL_LAYER_IDS as readonly string[]).includes(value);
}
