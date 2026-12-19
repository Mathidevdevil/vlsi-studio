import { useEffect, useRef } from 'react';
import { tryCapturePointer, tryReleaseCapture } from './schematicHelpers';
import type { CustomSymbolDef, SchematicSheet } from './types';
import {
  SCH_MIN_ZOOM,
  getInstanceWorldBox,
  getSheetBoundingBox,
  type SchScreenSize,
  type SchematicCamera,
} from './viewport';

interface SchematicMinimapProps {
  readonly sheet: SchematicSheet | undefined;
  readonly customSymbols: Readonly<Record<string, CustomSymbolDef>>;
  readonly selectedIds: readonly string[];
  readonly camera: SchematicCamera;
  readonly canvasSize: SchScreenSize;
  readonly onPanToWorld: (wx: number, wy: number) => void;
}

const MM_W = 168;
const MM_H = 104;
const MM_PAD = 6;

export function SchematicMinimap({
  sheet,
  customSymbols,
  selectedIds,
  camera,
  canvasSize,
  onPanToWorld,
}: SchematicMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef(false);

  const mapRef = useRef<{ scale: number; ox: number; oy: number }>({ scale: 1, ox: 0, oy: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const syncAndDraw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = MM_W;
      const h = MM_H;
      if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
      if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0f1217';
      ctx.fillRect(0, 0, w, h);

      const bbox = getSheetBoundingBox(sheet, customSymbols);
      if (!bbox || !sheet) return;

      const bw = Math.max(80, bbox.x2 - bbox.x1);
      const bh = Math.max(80, bbox.y2 - bbox.y1);
      const scale = Math.min((w - MM_PAD * 2) / bw, (h - MM_PAD * 2) / bh);
      const ox = (w - bw * scale) / 2 - bbox.x1 * scale;
      const oy = (h - bh * scale) / 2 - bbox.y1 * scale;
      mapRef.current = { scale, ox, oy };

      // Wires
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const wire of sheet.wires) {
        ctx.moveTo(wire.x1 * scale + ox, wire.y1 * scale + oy);
        ctx.lineTo(wire.x2 * scale + ox, wire.y2 * scale + oy);
      }
      ctx.stroke();

      // Instances
      const selSet = new Set(selectedIds);
      for (const inst of sheet.instances) {
        const b = getInstanceWorldBox(inst, customSymbols);
        const rx = b.x1 * scale + ox;
        const ry = b.y1 * scale + oy;
        const rw = Math.max(2, (b.x2 - b.x1) * scale);
        const rh = Math.max(2, (b.y2 - b.y1) * scale);
        ctx.fillStyle = selSet.has(inst.id) ? '#38bdf8' : 'rgba(148, 163, 184, 0.75)';
        ctx.fillRect(rx, ry, rw, rh);
      }

      // Active viewport indicator
      const safeZoom = Math.max(SCH_MIN_ZOOM, camera.zoom);
      const vx1 = (-camera.panX / safeZoom) * scale + ox;
      const vy1 = (-camera.panY / safeZoom) * scale + oy;
      const vw = (canvasSize.width / safeZoom) * scale;
      const vh = (canvasSize.height / safeZoom) * scale;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.fillRect(vx1, vy1, vw, vh);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(vx1, vy1, vw, vh);
    };

    syncAndDraw();
    const ro = new ResizeObserver(syncAndDraw);
    ro.observe(canvas);
    return () => {
      ro.disconnect();
    };
  }, [sheet, customSymbols, selectedIds, camera, canvasSize]);

  const panFromClient = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    const { scale, ox, oy } = mapRef.current;
    if (scale <= 0) return;
    onPanToWorld((cssX - ox) / scale, (cssY - oy) / scale);
  };

  return (
    <div className="eda-panel absolute right-2 bottom-8 z-10 overflow-hidden rounded-[2px] border">
      <div className="eda-surface flex items-center justify-between border-b px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider">
        <span className="eda-muted">Overview</span>
        <span className="text-sky-400">{Math.round(camera.zoom * 100)}%</span>
      </div>
      <canvas
        ref={canvasRef}
        style={{ width: MM_W, height: MM_H }}
        className="block cursor-crosshair touch-none select-none"
        onPointerDown={(e) => {
          e.stopPropagation();
          draggingRef.current = true;
          tryCapturePointer(e.currentTarget, e.pointerId);
          panFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          e.stopPropagation();
          panFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          tryReleaseCapture(e.currentTarget, e.pointerId);
        }}
        onPointerCancel={(e) => {
          draggingRef.current = false;
          tryReleaseCapture(e.currentTarget, e.pointerId);
        }}
      />
    </div>
  );
}
