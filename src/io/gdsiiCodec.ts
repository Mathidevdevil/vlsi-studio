/**
 * Low-level GDSII binary record encoder/decoder and IBM System/360 8-byte real math.
 * Zero DOM or React dependencies.
 */

export const GDS_REC = {
  HEADER: 0x0002,
  BGNLIB: 0x0102,
  LIBNAME: 0x0206,
  UNITS: 0x0305,
  ENDLIB: 0x0400,
  BGNSTR: 0x0502,
  STRNAME: 0x0606,
  ENDSTR: 0x0700,
  BOUNDARY: 0x0800,
  PATH: 0x0900,
  SREF: 0x0a00,
  AREF: 0x0b00,
  TEXT: 0x0c00,
  LAYER: 0x0d02,
  DATATYPE: 0x0e02,
  WIDTH: 0x0f03,
  XY: 0x1003,
  ENDEL: 0x1100,
  SNAME: 0x1206,
  COLROW: 0x1302,
  TEXTTYPE: 0x1602,
  STRING: 0x1906,
  STRANS: 0x1a01,
  MAG: 0x1b05,
  ANGLE: 0x1c05,
} as const;

/** Encodes JS double into 8-byte IBM System/360 Excess-64 hexadecimal floating-point. */
export function encodeIbmReal64(val: number): Uint8Array {
  const out = new Uint8Array(8);
  if (val === 0 || !Number.isFinite(val)) return out;

  const sign = val < 0 ? 0x80 : 0x00;
  let abs = Math.abs(val);

  let expHex = 64;
  while (abs >= 1) {
    abs /= 16;
    expHex++;
  }
  while (abs < 1 / 16) {
    abs *= 16;
    expHex--;
  }
  if (expHex < 0 || expHex > 127) {
    throw new Error(`Value ${val} out of IBM Real*8 range`);
  }

  out[0] = sign | (expHex & 0x7f);
  let frac = abs;
  for (let i = 1; i <= 7; i++) {
    frac *= 256;
    const byteVal = Math.floor(frac);
    out[i] = byteVal & 0xff;
    frac -= byteVal;
  }
  return out;
}

/** Decodes 8-byte IBM System/360 floating-point at `offset` in `view`. */
export function decodeIbmReal64(view: DataView, offset: number): number {
  const b0 = view.getUint8(offset);
  let mantissa = 0;
  let allZero = b0 === 0;
  for (let i = 1; i <= 7; i++) {
    const bi = view.getUint8(offset + i);
    if (bi !== 0) allZero = false;
    mantissa = mantissa * 256 + bi;
  }
  if (allZero || mantissa === 0) return 0;

  const sign = (b0 & 0x80) !== 0 ? -1 : 1;
  const expHex = (b0 & 0x7f) - 64;
  return sign * mantissa * Math.pow(2, -56) * Math.pow(16, expHex);
}

export class GdsWriter {
  private chunks: Uint8Array[] = [];

  private pushRecord(header: number, payloadLen: number, fill: (view: DataView) => void): void {
    const total = 4 + payloadLen;
    const buf = new Uint8Array(total);
    const view = new DataView(buf.buffer);
    view.setUint16(0, total, false);
    view.setUint16(2, header, false);
    fill(view);
    this.chunks.push(buf);
  }

  empty(header: number): void {
    this.pushRecord(header, 0, () => {});
  }

  int2(header: number, values: readonly number[]): void {
    this.pushRecord(header, values.length * 2, (v) => {
      values.forEach((val, idx) => {
        v.setInt16(4 + idx * 2, Math.trunc(val), false);
      });
    });
  }

  uint16(header: number, val: number): void {
    this.pushRecord(header, 2, (v) => {
      v.setUint16(4, val & 0xffff, false);
    });
  }

  int4(header: number, values: readonly number[]): void {
    this.pushRecord(header, values.length * 4, (v) => {
      values.forEach((val, idx) => {
        v.setInt32(4 + idx * 4, Math.round(val), false);
      });
    });
  }

  real8(header: number, values: readonly number[]): void {
    this.pushRecord(header, values.length * 8, (v) => {
      values.forEach((val, idx) => {
        const encoded = encodeIbmReal64(val);
        for (let b = 0; b < 8; b++) {
          v.setUint8(4 + idx * 8 + b, encoded[b] ?? 0);
        }
      });
    });
  }

  ascii(header: number, str: string): void {
    const clean = str.replace(/[^\x20-\x7e]/g, '_');
    const paddedLen = clean.length % 2 === 1 ? clean.length + 1 : Math.max(2, clean.length);
    this.pushRecord(header, paddedLen, (v) => {
      for (let i = 0; i < clean.length; i++) {
        v.setUint8(4 + i, clean.charCodeAt(i));
      }
    });
  }

  timestamp(header: number, date = new Date()): void {
    const yr = date.getUTCFullYear();
    const mo = date.getUTCMonth() + 1;
    const da = date.getUTCDate();
    const hr = date.getUTCHours();
    const mi = date.getUTCMinutes();
    const sc = date.getUTCSeconds();
    this.int2(header, [yr, mo, da, hr, mi, sc, yr, mo, da, hr, mi, sc]);
  }

  toUint8Array(): Uint8Array {
    const total = this.chunks.reduce((sum, c) => sum + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }
}
