/**
 * Electrical sheet resistance, parasitic capacitance, and physical stack parameters.
 * Zero DOM or React dependencies.
 */

import type { LayerId } from './layers';
import type { LayerElectrical } from './tech';

export const DEFAULT_ELECTRICAL: Partial<Record<LayerId, LayerElectrical>> = {
  nwell: {
    sheetResistanceOhmPerSq: 950,
    areaCapFfPerUm2: 0.09,
    fringeCapFfPerUm: 0,
    thicknessNm: 1200,
    elevationNm: -1200,
  },
  pwell: {
    sheetResistanceOhmPerSq: 1100,
    areaCapFfPerUm2: 0.09,
    fringeCapFfPerUm: 0,
    thicknessNm: 1200,
    elevationNm: -1200,
  },
  ndiff: {
    sheetResistanceOhmPerSq: 8.5,
    areaCapFfPerUm2: 0.95,
    fringeCapFfPerUm: 0.25,
    thicknessNm: 150,
    elevationNm: -150,
  },
  pdiff: {
    sheetResistanceOhmPerSq: 9.0,
    areaCapFfPerUm2: 1.05,
    fringeCapFfPerUm: 0.28,
    thicknessNm: 150,
    elevationNm: -150,
  },
  poly: {
    sheetResistanceOhmPerSq: 7.5,
    areaCapFfPerUm2: 0.11,
    fringeCapFfPerUm: 0.04,
    thicknessNm: 200,
    elevationNm: 10,
  },
  contact: {
    sheetResistanceOhmPerSq: 15,
    areaCapFfPerUm2: 0,
    fringeCapFfPerUm: 0,
    thicknessNm: 600,
    elevationNm: 10,
  },
  metal1: {
    sheetResistanceOhmPerSq: 0.08,
    areaCapFfPerUm2: 0.038,
    fringeCapFfPerUm: 0.045,
    thicknessNm: 530,
    elevationNm: 610,
  },
  via1: {
    sheetResistanceOhmPerSq: 4.5,
    areaCapFfPerUm2: 0,
    fringeCapFfPerUm: 0,
    thicknessNm: 550,
    elevationNm: 1140,
  },
  metal2: {
    sheetResistanceOhmPerSq: 0.06,
    areaCapFfPerUm2: 0.018,
    fringeCapFfPerUm: 0.042,
    thicknessNm: 530,
    elevationNm: 1690,
  },
  via2: {
    sheetResistanceOhmPerSq: 4.5,
    areaCapFfPerUm2: 0,
    fringeCapFfPerUm: 0,
    thicknessNm: 550,
    elevationNm: 2220,
  },
  metal3: {
    sheetResistanceOhmPerSq: 0.06,
    areaCapFfPerUm2: 0.012,
    fringeCapFfPerUm: 0.04,
    thicknessNm: 530,
    elevationNm: 2770,
  },
  via3: {
    sheetResistanceOhmPerSq: 4.5,
    areaCapFfPerUm2: 0,
    fringeCapFfPerUm: 0,
    thicknessNm: 550,
    elevationNm: 3300,
  },
  metal4: {
    sheetResistanceOhmPerSq: 0.06,
    areaCapFfPerUm2: 0.009,
    fringeCapFfPerUm: 0.039,
    thicknessNm: 530,
    elevationNm: 3850,
  },
  via4: {
    sheetResistanceOhmPerSq: 4.5,
    areaCapFfPerUm2: 0,
    fringeCapFfPerUm: 0,
    thicknessNm: 550,
    elevationNm: 4380,
  },
  metal5: {
    sheetResistanceOhmPerSq: 0.06,
    areaCapFfPerUm2: 0.007,
    fringeCapFfPerUm: 0.038,
    thicknessNm: 530,
    elevationNm: 4930,
  },
  via5: {
    sheetResistanceOhmPerSq: 2.0,
    areaCapFfPerUm2: 0,
    fringeCapFfPerUm: 0,
    thicknessNm: 800,
    elevationNm: 5460,
  },
  metal6: {
    sheetResistanceOhmPerSq: 0.025,
    areaCapFfPerUm2: 0.005,
    fringeCapFfPerUm: 0.048,
    thicknessNm: 990,
    elevationNm: 6260,
  },
};
