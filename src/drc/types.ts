/**
 * Pure DRC data types. Zero DOM or React dependencies.
 */

import type { DesignRuleType, LayerId, Rect } from '../core';

export interface DrcViolation {
  readonly id: string;
  readonly ruleId: string;
  readonly ruleName: string;
  readonly ruleType: DesignRuleType;
  readonly layer: LayerId;
  readonly otherLayer?: LayerId;
  readonly bbox: Rect;
  readonly message: string;
}

export interface DrcProgress {
  readonly completedRules: number;
  readonly totalRules: number;
  readonly currentRuleId: string;
}

export type DrcProgressCallback = (progress: DrcProgress) => void;

export interface DrcResult {
  readonly cellName: string;
  readonly violations: readonly DrcViolation[];
  readonly byRule: Readonly<Record<string, readonly DrcViolation[]>>;
  readonly elapsedMs: number;
  readonly checkedShapes: number;
}
