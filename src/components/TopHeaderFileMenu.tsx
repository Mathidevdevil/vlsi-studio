import { useState } from 'react';
import { FileCode2, FolderOpen, Sparkles } from 'lucide-react';
import { exportLibraryToGdsii, importGdsiiToLibrary } from '../io/gdsii';
import { deserializeLibrary, serializeLibrary } from '../io/json';
import { exportCellToMag, importCellFromMag, mergeImportedMagIntoLibrary } from '../io/mag';
import { deserializeUnifiedProject, serializeUnifiedProject } from '../io/project';
import { useSchematicStore } from '../schematic/schematicStore';
import { useDesignStore } from '../store/designStore';
import { useToastStore } from '../ui/toastStore';
import { buildSpiceCirFromLayout } from '../utils/spiceExport';

export function TopHeaderFileMenu() {
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const simulatorNetlist = useDesignStore((s) => s.simulatorNetlist);
  const loadLibrary = useDesignStore((s) => s.loadLibrary);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);
  const resetToDefaultLibrary = useDesignStore((s) => s.resetToDefaultLibrary);

  const schematicProject = useSchematicStore((s) => s.project);
  const loadSchematicProject = useSchematicStore((s) => s.loadProject);
  const pushToast = useToastStore((s) => s.pushToast);

  const [open, setOpen] = useState(false);

  const downloadBlob = (content: BlobPart, filename: string, mime: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOpen(false);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.gds') || lower.endsWith('.gds2')) {
        const importedLib = importGdsiiToLibrary(
          new Uint8Array(await file.arrayBuffer()),
          tech,
          file.name.replace(/\.gds2?$/i, ''),
        );
        loadLibrary(importedLib);
        setActiveCell(importedLib.topCellName);
        pushToast(`Imported GDSII: ${file.name}`, 'success');
      } else {
        const text = await file.text();
        if (lower.endsWith('.mag')) {
          const cellName = file.name.replace(/\.mag$/i, '') || 'MAG_IMPORT';
          const imported = importCellFromMag(text, cellName);
          loadLibrary(mergeImportedMagIntoLibrary(library, imported));
          setActiveCell(cellName);
          pushToast(`Imported Magic .mag: ${cellName}`, 'success');
        } else if (lower.endsWith('.vlsiproj.json')) {
          const proj = deserializeUnifiedProject(text, schematicProject, simulatorNetlist);
          loadLibrary(proj.library);
          loadSchematicProject(proj.schematic);
          setSimulatorNetlist(proj.simulatorNetlist);
          pushToast(`Opened unified project ${proj.library.name}`, 'success');
        } else {
          const parsed = deserializeLibrary(text);
          loadLibrary(parsed);
          pushToast(`Loaded JSON library ${parsed.name}`, 'success');
        }
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
        }}
        className="eda-input eda-hover inline-flex h-[26px] items-center gap-1 rounded-[2px] border px-2 text-[11px] font-medium"
      >
        <FileCode2 className="h-3 w-3" />
        <span className="hidden sm:inline">File</span>
      </button>
      {open && (
        <div className="eda-elevated absolute right-0 mt-1 w-56 rounded-[3px] border p-1 text-[11px]">
          <button
            type="button"
            onClick={() => {
              resetToDefaultLibrary();
              setOpen(false);
            }}
            className="eda-hover flex w-full items-center gap-2 rounded-[2px] px-2 py-1 text-left"
          >
            <Sparkles className="h-3.5 w-3.5 text-sky-400" /> New Blank Workspace
          </button>
          <div className="my-1 h-px bg-[var(--vlsi-border)]" />
          <button
            type="button"
            onClick={() => {
              downloadBlob(serializeLibrary(library), `${library.name}.json`, 'application/json');
              setOpen(false);
            }}
            className="eda-hover flex w-full items-center gap-2 rounded-[2px] px-2 py-1 text-left"
          >
            Export Layout (.json)
          </button>
          <button
            type="button"
            onClick={() => {
              downloadBlob(
                buildSpiceCirFromLayout(library, activeCellName, tech),
                `${activeCellName}.cir`,
                'text/plain',
              );
              setOpen(false);
              pushToast(`Exported ${activeCellName}.cir`, 'success');
            }}
            className="eda-hover flex w-full items-center gap-2 rounded-[2px] px-2 py-1 text-left"
          >
            Export SPICE (.cir)
          </button>
          <button
            type="button"
            data-tour="export-gds"
            onClick={() => {
              const bytes = exportLibraryToGdsii(library, tech);
              const copy = new Uint8Array(bytes.byteLength);
              copy.set(bytes);
              downloadBlob(copy.buffer, `${library.name}.gds`, 'application/octet-stream');
              setOpen(false);
              pushToast(`Exported ${library.name}.gds`, 'success');
            }}
            className="eda-hover flex w-full items-center gap-2 rounded-[2px] px-2 py-1 text-left"
          >
            Export GDSII (.gds)
          </button>
          <button
            type="button"
            onClick={() => {
              const cur = library.cells[activeCellName];
              if (cur) downloadBlob(exportCellToMag(cur), `${cur.name}.mag`, 'text/plain');
              setOpen(false);
            }}
            className="eda-hover flex w-full items-center gap-2 rounded-[2px] px-2 py-1 text-left"
          >
            Export Magic (.mag)
          </button>
          <button
            type="button"
            onClick={() => {
              const json = serializeUnifiedProject({
                library,
                schematic: schematicProject,
                simulatorNetlist,
              });
              downloadBlob(json, `${library.name}.vlsiproj.json`, 'application/json');
              setOpen(false);
            }}
            className="eda-hover flex w-full items-center gap-2 rounded-[2px] px-2 py-1 text-left"
          >
            Save Unified (.vlsiproj.json)
          </button>
          <div className="my-1 h-px bg-[var(--vlsi-border)]" />
          <label className="eda-hover flex w-full cursor-pointer items-center gap-2 rounded-[2px] px-2 py-1">
            <FolderOpen className="h-3.5 w-3.5 text-emerald-400" /> Import (.gds / .json / .mag)
            <input
              type="file"
              accept=".json,.mag,.gds,.gds2,.vlsiproj.json"
              onChange={(e) => {
                void handleImportFile(e);
              }}
              className="hidden"
            />
          </label>
        </div>
      )}
    </div>
  );
}
