/**
 * Design rules for the generic 180nm educational CMOS process.
 * Zero DOM or React dependencies.
 */

import type { LayerId } from './layers';
import type { DesignRule, DesignRuleType } from './tech';

function rule(
  id: string,
  name: string,
  type: DesignRuleType,
  layer: LayerId,
  value: number,
  description: string,
  otherLayer?: LayerId,
): DesignRule {
  return otherLayer
    ? { id, name, type, layer, otherLayer, value, description }
    : { id, name, type, layer, value, description };
}

function buildViaStackRules(
  code: string,
  viaLayer: LayerId,
  lowerMetal: LayerId,
  upperMetal: LayerId,
  viaSize: number,
  enclosure: number,
): DesignRule[] {
  return [
    rule(
      `${code}.W.1`,
      `${viaLayer} exact size`,
      'exactSize',
      viaLayer,
      viaSize,
      `${viaLayer} must be exact ${viaSize} x ${viaSize} nm`,
    ),
    rule(
      `${code}.S.1`,
      `${viaLayer} min spacing`,
      'minSpacing',
      viaLayer,
      viaSize,
      `${viaLayer} minimum spacing >= ${viaSize} nm`,
    ),
    rule(
      `${lowerMetal.toUpperCase()}.E.${code}`,
      `${lowerMetal} enclosure of ${viaLayer}`,
      'enclosure',
      lowerMetal,
      enclosure,
      `${lowerMetal} must enclose ${viaLayer} by >= ${enclosure} nm`,
      viaLayer,
    ),
    rule(
      `${upperMetal.toUpperCase()}.E.${code}`,
      `${upperMetal} enclosure of ${viaLayer}`,
      'enclosure',
      upperMetal,
      enclosure,
      `${upperMetal} must enclose ${viaLayer} by >= ${enclosure} nm`,
      viaLayer,
    ),
  ];
}

function buildMetalRules(
  code: string,
  layer: LayerId,
  minWidth: number,
  minSpacing: number,
  minArea: number,
): DesignRule[] {
  return [
    rule(
      `${code}.W.1`,
      `${layer} min width`,
      'minWidth',
      layer,
      minWidth,
      `${layer} minimum width >= ${minWidth} nm`,
    ),
    rule(
      `${code}.S.1`,
      `${layer} min spacing`,
      'minSpacing',
      layer,
      minSpacing,
      `${layer} minimum spacing >= ${minSpacing} nm`,
    ),
    rule(
      `${code}.A.1`,
      `${layer} min area`,
      'minArea',
      layer,
      minArea,
      `${layer} minimum area >= ${minArea} nm^2`,
    ),
  ];
}

export const DEFAULT_RULES: readonly DesignRule[] = [
  // Wells
  rule('NW.W.1', 'nwell min width', 'minWidth', 'nwell', 900, 'N-Well minimum width >= 900 nm'),
  rule(
    'NW.S.1',
    'nwell min spacing',
    'minSpacing',
    'nwell',
    900,
    'N-Well minimum spacing >= 900 nm',
  ),
  rule('PW.W.1', 'pwell min width', 'minWidth', 'pwell', 900, 'P-Well minimum width >= 900 nm'),
  rule(
    'PW.S.1',
    'pwell min spacing',
    'minSpacing',
    'pwell',
    900,
    'P-Well minimum spacing >= 900 nm',
  ),
  rule(
    'NW.PW.O',
    'nwell/pwell overlap',
    'forbiddenOverlap',
    'nwell',
    0,
    'N-Well and P-Well must not overlap',
    'pwell',
  ),

  // Diffusion
  rule(
    'ND.W.1',
    'ndiff min width',
    'minWidth',
    'ndiff',
    270,
    'N+ diffusion minimum width >= 270 nm',
  ),
  rule(
    'ND.S.1',
    'ndiff min spacing',
    'minSpacing',
    'ndiff',
    270,
    'N+ diffusion minimum spacing >= 270 nm',
  ),
  rule(
    'ND.A.1',
    'ndiff min area',
    'minArea',
    'ndiff',
    145800,
    'N+ diffusion minimum area >= 145,800 nm^2',
  ),
  rule(
    'PD.W.1',
    'pdiff min width',
    'minWidth',
    'pdiff',
    270,
    'P+ diffusion minimum width >= 270 nm',
  ),
  rule(
    'PD.S.1',
    'pdiff min spacing',
    'minSpacing',
    'pdiff',
    270,
    'P+ diffusion minimum spacing >= 270 nm',
  ),
  rule(
    'PD.A.1',
    'pdiff min area',
    'minArea',
    'pdiff',
    145800,
    'P+ diffusion minimum area >= 145,800 nm^2',
  ),
  rule(
    'DF.S.1',
    'ndiff-pdiff spacing',
    'crossSpacing',
    'ndiff',
    360,
    'Spacing between N+ and P+ diffusion >= 360 nm',
    'pdiff',
  ),
  rule(
    'DF.O.1',
    'ndiff/pdiff overlap',
    'forbiddenOverlap',
    'ndiff',
    0,
    'N+ and P+ diffusion must not overlap',
    'pdiff',
  ),
  rule(
    'NW.E.1',
    'nwell enclosure of pdiff',
    'enclosure',
    'nwell',
    360,
    'N-Well must enclose P+ diffusion by >= 360 nm',
    'pdiff',
  ),
  rule(
    'PW.E.1',
    'pwell enclosure of ndiff',
    'enclosure',
    'pwell',
    360,
    'P-Well must enclose N+ diffusion by >= 360 nm',
    'ndiff',
  ),

  // Poly & Contact
  rule(
    'PO.W.1',
    'poly min width',
    'minWidth',
    'poly',
    180,
    'Poly minimum width (min gate L) >= 180 nm',
  ),
  rule('PO.S.1', 'poly min spacing', 'minSpacing', 'poly', 270, 'Poly minimum spacing >= 270 nm'),
  rule(
    'PO.X.1',
    'poly endcap over ndiff',
    'extension',
    'poly',
    220,
    'Poly gate must extend >= 220 nm beyond N+ diffusion',
    'ndiff',
  ),
  rule(
    'PO.X.2',
    'poly endcap over pdiff',
    'extension',
    'poly',
    220,
    'Poly gate must extend >= 220 nm beyond P+ diffusion',
    'pdiff',
  ),
  rule(
    'PO.S.2',
    'poly to contact spacing',
    'crossSpacing',
    'poly',
    160,
    'Poly gate to diffusion contact spacing >= 160 nm',
    'contact',
  ),
  rule(
    'CO.W.1',
    'contact exact size',
    'exactSize',
    'contact',
    220,
    'Contact cut must be exact 220 x 220 nm',
  ),
  rule(
    'CO.S.1',
    'contact min spacing',
    'minSpacing',
    'contact',
    250,
    'Contact minimum spacing >= 250 nm',
  ),
  rule(
    'M1.E.CO',
    'metal1 enclosure of contact',
    'enclosure',
    'metal1',
    90,
    'Metal 1 must enclose contact by >= 90 nm',
    'contact',
  ),

  // Metals & Vias 1..6
  ...buildMetalRules('M1', 'metal1', 230, 230, 105800),
  ...buildViaStackRules('V1', 'via1', 'metal1', 'metal2', 260, 90),
  ...buildMetalRules('M2', 'metal2', 280, 280, 156800),
  ...buildViaStackRules('V2', 'via2', 'metal2', 'metal3', 260, 90),
  ...buildMetalRules('M3', 'metal3', 280, 280, 156800),
  ...buildViaStackRules('V3', 'via3', 'metal3', 'metal4', 260, 90),
  ...buildMetalRules('M4', 'metal4', 280, 280, 156800),
  ...buildViaStackRules('V4', 'via4', 'metal4', 'metal5', 260, 90),
  ...buildMetalRules('M5', 'metal5', 280, 280, 156800),
  ...buildViaStackRules('V5', 'via5', 'metal5', 'metal6', 360, 100),
  ...buildMetalRules('M6', 'metal6', 440, 460, 387200),
];
