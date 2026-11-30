/**
 * Dense Real & Complex LU linear solvers with partial pivoting for MNA circuits.
 * Zero DOM or React dependencies.
 */

export interface Complex {
  readonly re: number;
  readonly im: number;
}

export function c(re: number, im = 0): Complex {
  return { re, im };
}

export function cAdd(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}

export function cSub(a: Complex, b: Complex): Complex {
  return { re: a.re - b.re, im: a.im - b.im };
}

export function cMul(a: Complex, b: Complex): Complex {
  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}

export function cDiv(a: Complex, b: Complex): Complex {
  const denom = b.re * b.re + b.im * b.im;
  if (denom === 0) throw new Error('Complex division by zero in AC solver');
  return {
    re: (a.re * b.re + a.im * b.im) / denom,
    im: (a.im * b.re - a.re * b.im) / denom,
  };
}

export function cAbs(a: Complex): number {
  return Math.hypot(a.re, a.im);
}

export function cArgDeg(a: Complex): number {
  return (Math.atan2(a.im, a.re) * 180) / Math.PI;
}

/** Solves real system A * x = b via Gaussian elimination / LU with partial pivoting. */
export function solveRealLinearSystem(aIn: Float64Array[], bIn: Float64Array): Float64Array {
  const n = bIn.length;
  if (n === 0) return new Float64Array(0);
  const a = aIn.map((row) => new Float64Array(row));
  const b = new Float64Array(bIn);

  for (let k = 0; k < n; k++) {
    let pivotRow = k;
    let maxVal = Math.abs(a[k]?.[k] ?? 0);
    for (let i = k + 1; i < n; i++) {
      const val = Math.abs(a[i]?.[k] ?? 0);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = i;
      }
    }
    if (maxVal < 1e-18) {
      throw new Error('Singular circuit matrix (floating node or voltage source loop)');
    }
    if (pivotRow !== k) {
      const tmpRow = a[k];
      const pRow = a[pivotRow];
      if (tmpRow && pRow) {
        a[k] = pRow;
        a[pivotRow] = tmpRow;
      }
      const tmpB = b[k] ?? 0;
      b[k] = b[pivotRow] ?? 0;
      b[pivotRow] = tmpB;
    }

    const rowK = a[k];
    const diag = rowK?.[k] ?? 0;
    if (!rowK || diag === 0) throw new Error('Zero pivot in real LU solver');
    for (let i = k + 1; i < n; i++) {
      const rowI = a[i];
      if (!rowI) continue;
      const factor = (rowI[k] ?? 0) / diag;
      if (factor === 0) continue;
      rowI[k] = 0;
      for (let j = k + 1; j < n; j++) {
        rowI[j] = (rowI[j] ?? 0) - factor * (rowK[j] ?? 0);
      }
      b[i] = (b[i] ?? 0) - factor * (b[k] ?? 0);
    }
  }

  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const rowI = a[i];
    let sum = b[i] ?? 0;
    for (let j = i + 1; j < n; j++) {
      sum -= (rowI?.[j] ?? 0) * (x[j] ?? 0);
    }
    x[i] = sum / (rowI?.[i] ?? 1);
  }
  return x;
}

/** Solves complex system A * x = b via partial-pivoting LU elimination. */
export function solveComplexLinearSystem(aIn: Complex[][], bIn: Complex[]): Complex[] {
  const n = bIn.length;
  if (n === 0) return [];
  const a = aIn.map((row) => row.map((v) => ({ ...v })));
  const b = bIn.map((v) => ({ ...v }));

  for (let k = 0; k < n; k++) {
    let pivotRow = k;
    let maxVal = cAbs(a[k]?.[k] ?? c(0));
    for (let i = k + 1; i < n; i++) {
      const val = cAbs(a[i]?.[k] ?? c(0));
      if (val > maxVal) {
        maxVal = val;
        pivotRow = i;
      }
    }
    if (maxVal < 1e-18) {
      throw new Error('Singular complex AC matrix');
    }
    if (pivotRow !== k) {
      const tmpRow = a[k];
      const pRow = a[pivotRow];
      if (tmpRow && pRow) {
        a[k] = pRow;
        a[pivotRow] = tmpRow;
      }
      const tmpB = b[k] ?? c(0);
      b[k] = b[pivotRow] ?? c(0);
      b[pivotRow] = tmpB;
    }

    const rowK = a[k];
    const diag = rowK?.[k] ?? c(0);
    if (!rowK) continue;
    for (let i = k + 1; i < n; i++) {
      const rowI = a[i];
      if (!rowI) continue;
      const factor = cDiv(rowI[k] ?? c(0), diag);
      if (factor.re === 0 && factor.im === 0) continue;
      rowI[k] = c(0);
      for (let j = k + 1; j < n; j++) {
        rowI[j] = cSub(rowI[j] ?? c(0), cMul(factor, rowK[j] ?? c(0)));
      }
      b[i] = cSub(b[i] ?? c(0), cMul(factor, b[k] ?? c(0)));
    }
  }

  const x: Complex[] = new Array<Complex>(n).fill(c(0));
  for (let i = n - 1; i >= 0; i--) {
    const rowI = a[i];
    let sum = b[i] ?? c(0);
    for (let j = i + 1; j < n; j++) {
      sum = cSub(sum, cMul(rowI?.[j] ?? c(0), x[j] ?? c(0)));
    }
    x[i] = cDiv(sum, rowI?.[i] ?? c(1));
  }
  return x;
}
