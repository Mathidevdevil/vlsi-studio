import { getStudioTheme } from '../data/themes';
import { useDesignStore } from '../store/designStore';
import { useLayoutStore } from './layoutStore';
import type { SnapGuide } from './operations';
import { renderLayoutCanvas, type ActiveDrawPreview } from './renderer';
import { dbuCameraToViewport, type DbuCamera, type ScreenSize } from './viewport';

export function drawCanvasSnapshot(
  canvas: HTMLCanvasElement,
  cam: DbuCamera,
  size: ScreenSize,
  dpr: number,
  guides: readonly SnapGuide[],
  preview: ActiveDrawPreview | null,
): void {
  const ds = useDesignStore.getState();
  const ls = useLayoutStore.getState();
  const curCell = ds.library.cells[ds.activeCellName];
  if (!curCell) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const targetW = Math.max(1, Math.round(size.width * dpr));
  const targetH = Math.max(1, Math.round(size.height * dpr));
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;
  const themeSpec = getStudioTheme(ds.studioTheme);
  renderLayoutCanvas(ctx, {
    cell: curCell,
    library: ds.library,
    tech: ds.tech,
    viewport: dbuCameraToViewport(cam, size),
    camera: cam,
    dpr,
    size,
    theme: ds.theme,
    canvasBg: themeSpec.canvasBg,
    gridMinor: themeSpec.gridMinor,
    gridMajor: themeSpec.gridMajor,
    showGrid: ls.showGrid,
    showNetNames: ls.showNetNames,
    showDrcMarkers: ls.showDrcMarkers,
    showPinLabels: ls.showPinLabels,
    coordUnit: ds.coordUnit,
    maxHierarchyDepth: ls.maxHierarchyDepth,
    selectedItems: ls.selectedItems,
    guides,
    rulers: ls.rulers,
    preview,
    cursorWorld: ls.cursorWorld,
    highlightedNetRects: ls.highlightedNetRects,
    drcMarkers: ls.drcMarkers,
  });
}
