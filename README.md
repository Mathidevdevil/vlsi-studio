# VLSI Studio

# Digital Electronics

A free, browser-based educational IC design environment requiring no login and no installation.

> **Educational Notice:** VLSI Studio uses a generic 180nm-style educational CMOS process (`1 DBU = 1 nm`, `λ = 90 nm`). It is **not** a foundry PDK or commercial signoff tools.

## Architecture

VLSI Studio separates pure, worker-safe EDA algorithms from React UI state:

```
src/
├── core/        # Pure integer-DBU geometry, layers, TechFile, Cell/Library model,
│                # rbush SpatialIndex, Command/UndoStack, built-in standard cells
├── data/        # Studio theme tokens (Dark Silicon, Paper Light, High-Contrast, Navy),
│                # 7 educational PDK decks (sky130A..SCMOS 500nm), 11 starter templates
├── engine/      # Multi-finger CMOS PCell generator, DRC + Auto-Fix, Extraction + LVS
├── utils/       # Unified DPR-safe screenToLambda/canvasMath, URL share codec, .cir export
├── components/  # High-density desktop EDA shell: TopHeaderBar, LayerPaletteDock,
│                # LayoutToolStrip, InspectorDock, StatusBar, PCell/LVS modals, RTL-to-GDS
├── io/          # Schema-versioned JSON (.vlsi.json), Unified Project (.vlsiproj.json),
│                # Magic (.mag), IndexedDB autosave, binary GDSII (.gds) codec/reader/writer
├── store/       # Zustand state management bridging Commands and UI
├── ui/          # React 18 + Tailwind AppShell, Ctrl+K command palette, Docs & About views
├── layout/      # Canvas 2D layout editor, Pointer Events pipeline, booleans, smart snap
├── drc/         # Spatial-indexed Design Rule Check engine & live rule-deck editor
├── extract/     # Transistor recognition, Union-Find connectivity, R/C parasitics & SPICE
├── spice/       # Worker MNA/LU/NR SPICE engine (.op/.dc/.tran/.ac/.noise) & uPlot waveforms
├── schematic/   # SVG schematic composer, orthogonal wiring, ERC & netlister
├── lvs/         # Graph partition-refinement & backtracking LVS verifier
├── physics/     # Three.js 3D MOSFET & X/Y-sliced stack viewer, MOS-cap bands, PN calc
├── rtl2gds/     # @yowasp/yosys WASM synthesis, SA placement, A* maze router & GDS export
└── workers/     # Comlink Web Workers for DRC, extraction, LVS, and simulation
backend/
└── openlane-service/  # Optional Tier-2 Node/Express + Docker OpenLane/OpenROAD queue
tests/           # Vitest unit tests & Playwright E2E DPR/smoke tests
```

### Key Design Principles

1. **Integer Database Units (DBU):** All coordinates are integer nanometers (`1 DBU = 1 nm`) to eliminate floating-point snapping and DRC rounding bugs. The UI formats coordinates in microns (`µm`) or lambda (`λ`).
2. **Zero-DOM Core Logic:** `src/core`, `src/drc`, `src/extract`, `src/lvs`, `src/spice`, `src/rtl2gds` (placement/routing), and `src/io` have zero React or DOM dependencies so they run identically in Node (Vitest) and Web Workers (Comlink).
3. **Command Pattern Everywhere:** Every design mutation is an `execute`/`undo` `Command` managed by `UndoStack` with transaction grouping (`Ctrl+Z` / `Ctrl+Shift+Z`).
4. **Acyclic Hierarchy & Cached Flattening:** `Library` enforces acyclic instantiation via DFS cycle detection and caches flattened geometry using transitive cell revision signatures.

## Scripts

```bash
npm install
npm run dev         # Start local Vite dev server
npm run typecheck   # Strict TypeScript check
npm run lint        # ESLint check
npm run test:run    # Run Vitest unit tests
npm run test:e2e    # Run Playwright end-to-end smoke test
npm run build       # Production build (dist/)
```

## Deploys (Vercel)

Included [vercel.json](./vercel.json) configures Vite static builds (`npm run build` -> `dist`) with SPA fallback rewrites, so connecting this repository to Vercel deploys with zero extra setup. An optional Dockerized Tier-2 OpenLane backend lives in [backend/openlane-service/](./backend/openlane-service/). Update 3D design

## Roadmap

- Multi-voltage / multi-corner SPICE sweep support & ngspice-WASM optional adapter drop-in
- Multi-layer Over-The-Cell detailed routing (metal3+) & foundry-style LEF/DEF import
- Interactive schematic symbol generator for multi-bit bus pins
- Built-in DRC rule presets for additional educational nodes (e.g., 130nm / 45nm-style scaling studies)

## Acknowledgments

Workspace layout, multi-PDK educational stacks, and template inspirations were drawn from **EEENHUB Open Web Labs (eeenhub.com/vlsi)**, implemented from scratch in original TypeScripts.
