/**
 * Decomposes Yosys JSON primitive cells into VLSI Studio's 4 physical standard cells:
 * INV, NAND2, NOR2, and DFF. Zero DOM or React dependencies.
 */

import type { GateInstance, StdCellType } from './types';

export function bitToNet(bit: number | string | undefined): string {
  if (bit === undefined || bit === '0') return 'VSS';
  if (bit === '1') return 'VDD';
  return `n_${bit}`;
}

export function mapYosysCell(
  cellName: string,
  type: string,
  connections: Record<string, Array<number | string>>,
  resolveBit: (bit: number | string | undefined) => string,
  nextSeq: () => number,
  counts: Record<StdCellType, number>,
  gates: GateInstance[],
): void {
  const safeName = cellName.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'u';
  const push = (cellType: StdCellType, pins: Record<string, string>) => {
    counts[cellType]++;
    gates.push({ id: `g_${nextSeq()}_${safeName}`, type: cellType, pins });
  };
  const inv = (a: string, y: string) => {
    push('INV', { A: a, Y: y });
  };
  const nand = (a: string, b: string, y: string) => {
    push('NAND2', { A: a, B: b, Y: y });
  };
  const nor = (a: string, b: string, y: string) => {
    push('NOR2', { A: a, B: b, Y: y });
  };

  const c = connections;
  const A = resolveBit(c.A?.[0]);
  const B = resolveBit(c.B?.[0]);
  const C = resolveBit(c.C?.[0]);
  const D = resolveBit(c.D?.[0]);
  const S = resolveBit(c.S?.[0]);
  const Y = resolveBit(c.Y?.[0]);

  if (type === '$_NOT_' || type === 'INV') {
    inv(A, Y);
  } else if (type === '$_BUF_' || type === 'BUF') {
    const mid = `buf_${nextSeq()}`;
    inv(A, mid);
    inv(mid, Y);
  } else if (type === '$_NAND_' || type === 'NAND2') {
    nand(A, B, Y);
  } else if (type === '$_NOR_' || type === 'NOR2') {
    nor(A, B, Y);
  } else if (type === '$_AND_') {
    const mid = `and_${nextSeq()}`;
    nand(A, B, mid);
    inv(mid, Y);
  } else if (type === '$_OR_') {
    const mid = `or_${nextSeq()}`;
    nor(A, B, mid);
    inv(mid, Y);
  } else if (type === '$_ANDNOT_') {
    // Y = A & ~B
    const nb = `nb_${nextSeq()}`;
    const mid = `an_${nextSeq()}`;
    inv(B, nb);
    nand(A, nb, mid);
    inv(mid, Y);
  } else if (type === '$_ORNOT_') {
    // Y = A | ~B
    const nb = `nb_${nextSeq()}`;
    const mid = `on_${nextSeq()}`;
    inv(B, nb);
    nor(A, nb, mid);
    inv(mid, Y);
  } else if (type === '$_XOR_' || type === '$_XNOR_') {
    // Exact 4-NAND2 XOR: t1 = ~(A&B), t2 = ~(A&t1), t3 = ~(B&t1), y = ~(t2&t3)
    const t1 = `x1_${nextSeq()}`;
    const t2 = `x2_${nextSeq()}`;
    const t3 = `x3_${nextSeq()}`;
    nand(A, B, t1);
    nand(A, t1, t2);
    nand(B, t1, t3);
    if (type === '$_XOR_') {
      nand(t2, t3, Y);
    } else {
      const xo = `xo_${nextSeq()}`;
      nand(t2, t3, xo);
      inv(xo, Y);
    }
  } else if (type === '$_MUX_' || type === '$_NMUX_') {
    // Y = (~S & A) | (S & B) = ~((~(A & ~S)) & (~(B & S)))
    const ns = `ns_${nextSeq()}`;
    const p1 = `m1_${nextSeq()}`;
    const p2 = `m2_${nextSeq()}`;
    inv(S, ns);
    nand(A, ns, p1);
    nand(B, S, p2);
    if (type === '$_MUX_') {
      nand(p1, p2, Y);
    } else {
      const mx = `mx_${nextSeq()}`;
      nand(p1, p2, mx);
      inv(mx, Y);
    }
  } else if (type === '$_AOI3_' || type === '$_OAI3_' || type === '$_AOI4_' || type === '$_OAI4_') {
    // Compound AOI/OAI cells decomposed strictly into NAND2/NOR2/INV
    const isAoi = type.startsWith('$_AOI');
    const hasD = type.endsWith('4_');
    const ab = `ao_${nextSeq()}`;
    const nab = `ao_${nextSeq()}`;
    if (isAoi) {
      nand(A, B, nab);
      inv(nab, ab);
      if (hasD) {
        const cd = `ao_${nextSeq()}`;
        const ncd = `ao_${nextSeq()}`;
        nand(C, D, ncd);
        inv(ncd, cd);
        nor(ab, cd, Y);
      } else {
        nor(ab, C, Y);
      }
    } else {
      nor(A, B, nab);
      inv(nab, ab);
      if (hasD) {
        const cd = `ao_${nextSeq()}`;
        const ncd = `ao_${nextSeq()}`;
        nor(C, D, ncd);
        inv(ncd, cd);
        nand(ab, cd, Y);
      } else {
        nand(ab, C, Y);
      }
    }
  } else if (
    type.startsWith('$_DFF_') ||
    type.startsWith('$_SDFF_') ||
    type.startsWith('$_ADFF_') ||
    type.startsWith('$_DFFE_') ||
    type.startsWith('$_DLATCH_') ||
    type === 'DFF'
  ) {
    push('DFF', {
      D: resolveBit(c.D?.[0]),
      CLK: resolveBit(c.C?.[0] ?? c.CLK?.[0] ?? c.E?.[0]),
      Q: resolveBit(c.Q?.[0]),
    });
  }
}
