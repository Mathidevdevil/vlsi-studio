import type { TechFile } from '../core';
import type { CoordUnit } from '../store/designStore';

export function formatDbu(dbu: number, unit: CoordUnit, tech: TechFile): string {
  if (unit === 'lambda') {
    const lam = dbu / tech.lambdaNm;
    return `${Number.isInteger(lam) ? lam.toString() : lam.toFixed(2)} λ`;
  }
  const um = dbu / 1000;
  return `${um.toFixed(3)} µm`;
}
