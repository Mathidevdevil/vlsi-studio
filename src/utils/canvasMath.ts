/**
 * Shared DPR-safe camera & lambda coordinate pipeline (zero DOM dependencies).
 * Maps pointer CSS coordinates cleanly to camera world & integer/fractional lambda grids.
 */

import type { ScreenSize, Viewport } from '../layout/viewport';

export interface CameraState {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

export interface CanvasRectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface LambdaCoordResult {
  readonly cssX: number;
  readonly cssY: number;
  readonly worldX: number;
  readonly worldY: number;
  readonly lambdaX: number;
  readonly lambdaY: number;
  readonly dbuX: number;
  readonly dbuY: number;
}

function cleanZero(n: number): number {
  return n === 0 ? 0 : n;
}

/** Converts layout Viewport (DBU center + px/DBU scale) to top-left CameraState (pxPerLambda pixels). */
export function viewportToCamera(
  vp: Viewport,
  size: ScreenSize,
  lambdaNm: number,
  pxPerLambda = 12,
): CameraState {
  const zoom = (vp.scale * lambdaNm) / pxPerLambda;
  const worldCx = (vp.centerX / lambdaNm) * pxPerLambda;
  const worldCy = (-vp.centerY / lambdaNm) * pxPerLambda;
  return {
    zoom,
    panX: size.width / 2 - worldCx * zoom,
    panY: size.height / 2 - worldCy * zoom,
  };
}

/** Converts CameraState back into Viewport used by the Canvas 2D renderer. */
export function cameraToViewport(
  cam: CameraState,
  size: ScreenSize,
  lambdaNm: number,
  pxPerLambda = 12,
): Viewport {
  const scale = (cam.zoom * pxPerLambda) / lambdaNm;
  const worldCx = (size.width / 2 - cam.panX) / cam.zoom;
  const worldCy = (size.height / 2 - cam.panY) / cam.zoom;
  return {
    scale,
    centerX: (worldCx / pxPerLambda) * lambdaNm,
    centerY: (-worldCy / pxPerLambda) * lambdaNm,
  };
}

/**
 * Unified screen-to-lambda transformation matching Section 2 camera math:
 * 1) css = client - rect.left/top (never divided/multiplied by dpr)
 * 2) world = (css - pan) / zoom
 * 3) lambda = round((world / pxPerLambda) / snapStep) * snapStep
 */
export function screenToLambda(
  clientX: number,
  clientY: number,
  rect: CanvasRectLike,
  camera: CameraState,
  lambdaNm: number,
  snapStepLambda = 0.5,
  pxPerLambda = 12,
): LambdaCoordResult {
  const cssX = clientX - rect.left;
  const cssY = clientY - rect.top;
  const worldX = (cssX - camera.panX) / camera.zoom;
  const worldY = (cssY - camera.panY) / camera.zoom;
  const rawLamX = worldX / pxPerLambda;
  const rawLamY = -worldY / pxPerLambda;
  const step = snapStepLambda > 0 ? snapStepLambda : 0.5;
  const lambdaX = cleanZero(Math.round(rawLamX / step) * step);
  const lambdaY = cleanZero(Math.round(rawLamY / step) * step);
  return {
    cssX,
    cssY,
    worldX,
    worldY,
    lambdaX,
    lambdaY,
    dbuX: cleanZero(Math.round(lambdaX * lambdaNm)),
    dbuY: cleanZero(Math.round(lambdaY * lambdaNm)),
  };
}

/** Cursor-anchored wheel zoom preserving exact CSS cursor position. */
export function zoomCameraAtCssPoint(
  camera: CameraState,
  cssX: number,
  cssY: number,
  nextZoom: number,
  minZoom = 0.05,
  maxZoom = 40,
): CameraState {
  const clampedZoom = Math.max(minZoom, Math.min(maxZoom, nextZoom));
  const ratio = clampedZoom / camera.zoom;
  return {
    zoom: clampedZoom,
    panX: cssX - (cssX - camera.panX) * ratio,
    panY: cssY - (cssY - camera.panY) * ratio,
  };
}
