import type { Library } from '../core';
import type { SchematicProject } from '../schematic/types';

export interface SharePayload {
  readonly v: 1;
  readonly pdkId: string;
  readonly library: Library;
  readonly schematic: SchematicProject;
  readonly simulatorNetlist: string;
}

const HASH_PREFIX = '#vlsi=';

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function encodeShareState(payload: SharePayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return `${HASH_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function decodeShareState(hash: string): SharePayload | null {
  if (!hash.startsWith(HASH_PREFIX)) return null;
  try {
    const raw = hash.slice(HASH_PREFIX.length);
    const json = new TextDecoder().decode(base64UrlToBytes(raw));
    const parsed = JSON.parse(json) as Partial<SharePayload>;
    if (parsed.v !== 1 || !parsed.library?.cells || !parsed.schematic?.sheets) return null;
    return {
      v: 1,
      pdkId: typeof parsed.pdkId === 'string' ? parsed.pdkId : 'sky130A',
      library: parsed.library,
      schematic: parsed.schematic,
      simulatorNetlist: typeof parsed.simulatorNetlist === 'string' ? parsed.simulatorNetlist : '',
    };
  } catch {
    return null;
  }
}
