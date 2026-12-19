import { useLayoutStore } from '../layout/layoutStore';
import { CreateSymbolDefCmd, type SchematicCommand } from './commands';
import { computeSchDragDelta, type SchInteraction } from './schematicPointer';
import { SCHEMATIC_GRID } from './symbols';
import type { SchematicProject } from './types';
import type { SampledSchPoint, SchematicCamera } from './viewport';

export function publishSchReadout(
  pt: SampledSchPoint,
  cam: SchematicCamera,
  drag: SchInteraction,
  tool: string,
  wireStart: { readonly x: number; readonly y: number } | null,
): void {
  useLayoutStore.getState().setSchematicReadout({
    x: pt.x,
    y: pt.y,
    delta: computeSchDragDelta(drag, pt, wireStart),
    grid: SCHEMATIC_GRID,
    zoom: cam.zoom,
    tool,
    snappedPin: pt.snappedPin ? `${pt.snappedPin.refDes}.${pt.snappedPin.pinName}` : null,
  });
}

export function buildSymbolFromPorts(
  sheetName: string,
  ports: readonly string[],
  executeCommand: (cmd: SchematicCommand) => void,
): void {
  const sigPorts = ports.filter((p) => p !== 'VDD' && p !== 'VSS');
  const pins = (sigPorts.length > 0 ? sigPorts : ['IN', 'OUT']).map((name, idx) => ({
    name,
    dx: idx % 2 === 0 ? -40 : 40,
    dy: -20 + Math.floor(idx / 2) * 20,
  }));
  executeCommand(new CreateSymbolDefCmd({ name: sheetName, pins, sheetName }));
}

export async function importSchematicJsonFile(
  e: { target: { files: FileList | null; value: string } },
  loadProject: (p: SchematicProject) => void,
): Promise<void> {
  const f = e.target.files?.[0];
  if (!f) return;
  const parsed = JSON.parse(await f.text()) as SchematicProject;
  if (parsed.activeSheetName) loadProject(parsed);
  e.target.value = '';
}

export function tryCapturePointer(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Ignore synthetic pointer events without an active hardware pointer
  }
}

export function tryReleaseCapture(el: Element, pointerId: number): void {
  try {
    if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
  } catch {
    // Ignore if pointer was not captured
  }
}

export function downloadSchematicJson(project: SchematicProject): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.activeSheetName}.sch.json`;
  a.click();
  URL.revokeObjectURL(url);
}
