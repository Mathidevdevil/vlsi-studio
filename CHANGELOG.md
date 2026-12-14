# Changelog

All notable changes to VLSI Studio are documented in this file.

## [RTL-to-GDS OOM Crash Fix] - Zero-WASM Fast Synth, Isolated Yosys Worker & LVS Bounds

### Fixed

- **Prevented Browser `Out of Memory` Crash on RTL Entry (`src/rtl2gds/tsSynth.ts`, `src/rtl2gds/tsSynthExpr.ts`, `src/workers/yosysWorker.ts`, `src/workers/yosysClient.ts`, `src/rtl2gds/flowRunner.ts`)**:
  - Built a fast zero-WASM pure-TypeScript Verilog synthesizer (`trySynthesizeFastVerilog`) covering continuous `assign` boolean/MUX/adder logic, scalar & vector `[msb:lsb]` ports, literals, and `always @(posedge clk)` flip-flops in `< 2 ms` and `< 1 MB` RAM so typing standard RTL never allocates the 68.5 MB `@yowasp/yosys` WASM heap on the main UI tab.
  - Moved `@yowasp/yosys` fallback synthesis (used when multi-module or behavioral constructs exceed the fast TS subset) into an isolated Web Worker (`yosysWorker.ts` / `yosysClient.ts`) that always calls `worker.terminate()` on completion/error so Wasm linear memory is immediately released.
- **Prevented LVS Memory & Backtracking Blowup (`src/lvs/lvsEngine.ts`, `src/ui/AppShell.tsx`)**:
  - Replaced exponential unhashed string concatenation in `computeNetColors()` with dual-32-bit FNV-1a token hashing (`hashColorToken`) and added a step cap (`MAX_SEARCH_STEPS = 4000`) to `backtrackMatch()`.
  - Moved `computeWorkspaceTelemetry()` out of synchronous React render `useMemo` into a 350ms debounced `useEffect` in `AppShell.tsx`.

## [RTL-to-GDS Manual Input & Cross-View SPICE/3D Sync Fix] - End-to-End Flow

### Fixed

- **Debounced Live RTL Auto-Run & View Fitting (`src/components/RtlToGdsFlow.tsx`, `src/rtl2gds/flowRunner.ts`, `src/rtl2gds/rtl2gdsStore.ts`)**: Restored `liveAutoRun` (default on, toggleable) and `autoSyncViews` in the 5-step RTL-to-GDS UI so typing or pasting valid `module ... endmodule` Verilog code automatically synthesizes, places/routes, fits the Layout viewport via `fitToBBox`, updates Schematic and SPICE, and selects the `3D Layout Stack` view. Read latest store state after async Yosys completion to eliminate stale library closures.
- **Missing `INV`/`NAND2` Expansion From Blank Workspace (`src/rtl2gds/rtlToSchematic.ts`)**: Populated `INV` and `NAND2` sheets from `createDefaultSchematicProject()` when building schematics from a blank workspace so synthesized inverters and NAND gates always expand into schematic transistors and SPICE subcircuits.
- **SPICE Subcircuit Device Naming, Bulk Ties & Cell Schematics (`src/schematic/netlister.ts`, `src/rtl2gds/stdcellSchematics.ts`)**: Ensured hierarchical MOSFET subcircuit instances always start with `'M'` (`MU1_Mp1`), tied unwired MOSFET bulk pins to `'VDD'`/`'VSS'` without filtering out subcircuit `'B'` ports, separated the `A`/`B` input route in `createNor2Sheet()`, and eliminated `CLK`/bulk crossing & open drain wiring in `createDffSheet()`.
- **Extended Yosys Gate Mapping (`src/rtl2gds/cellMapper.ts`, `src/rtl2gds/synth.ts`)**: Moved `async2sync` ahead of `techmap` and added standard-cell decomposition for `$_AOI3_`, `$_OAI3_`, `$_AOI4_`, `$_OAI4_`, and `$_DLATCH_*`.

## [Targeted Pointer Alignment & Desktop-EDA Polish] - Canvas Pipeline & UI Redesign

### Part 1: Root Causes Found & Fixed in Layout Pointer & Render Pipeline

- **React 18 StrictMode `requestAnimationFrame` Guard Leak (`src/layout/LayoutCanvas.tsx`)**: On mount cleanup in StrictMode, `cancelAnimationFrame(rafRef.current)` left `rafRef.current` non-zero, preventing subsequent `scheduleDraw()` calls from scheduling canvas redraws after remount. Resetting `rafRef.current = 0` on unmount cleanup restored synchronous rAF rendering.
- **Fractional CSS Size & Camera Ref Lag (`src/layout/LayoutCanvas.tsx`, `src/layout/viewport.ts`, `src/layout/renderer.ts`, `src/layout/pointerSession.ts`)**: `LayoutCanvas` previously rounded `sizeRef` (`Math.round(rect.width)`) while pointer sampling and wheel zoom read unrounded `getBoundingClientRect()` CSS sizes, and camera pan/zoom lagged a React reconciliation cycle behind pointer input. Replaced with exact fractional `rect.width`/`rect.height`, synced `cameraRef` (`{ panX, panY, zoom }`), `DbuCamera` exact inverse helpers (`viewportToDbuCamera`, `dbuCameraToViewport`, `screenToWorldCam`, `worldToScreenCam`, `zoomDbuCameraAt`), exact frame `ctx.setTransform(dpr,0,0,dpr,0,0)` -> `translate(panX, panY)` -> `scale(zoom, zoom)`, and unrounded world point hit-testing (`hitToleranceDbu(6, cam.zoom, 12)`).
- **Full-Canvas Hairline Crosshair (`src/layout/rendererOverlays.ts`)**: Replaced the small ±10px cursor mark with a full-canvas 1px snapped hairline crosshair and crisp center snap dot at the exact snapped DBU coordinate.

### Part 2: Anti-Clutter Desktop-EDA Shell Redesign

- **Dark Silicon & Paper Light Palette (`src/data/themes.ts`, `src/index.css`)**: Updated Dark Silicon (`#080A0F` canvas, `#141923` minor grid, `#1F2736` major grid, `#0E1118` chrome, `#151A24` inputs, `rgba(255,255,255,0.08)` hairlines, `#38BDF8` accent) and Paper Light (`#F8FAFC` canvas, `#FFFFFF` chrome, `#E2E8F0` hairlines, `#0284C7` accent) with `tabular-nums` monospace telemetry.
- **Chrome Proportions & Floating Canvas Pill (`src/components/`, `src/layout/`, `src/ui/ToastContainer.tsx`)**: Refined `TopHeaderBar` (42px single-row segmented mode tabs), `LayerPaletteDock` (208px collapsible, 28px rows with hover-reveal eye/lock icons), `LayoutToolStrip` (frosted floating translucent pill with Edit / Draw / Measure / Undo-Redo-Zoom-Fit dividers), `InspectorDock` (228px collapsible with single-row underline tabs), `StatusBar` (24px compact telemetry), `ToastContainer` (`bottom-8 right-3`), and usable `Zen Mode (Z / Esc)`.

## [Upgrade Phases 2 & 3] - Desktop-EDA Shell, Multi-PDK, Templates, Tools & Flow

### Done

- **Desktop-EDA Shell & Themes (`src/components/`, `src/data/themes.ts`, `src/ui/AppShell.tsx`)**: Implemented fixed `h-screen w-screen overflow-hidden` workbench with 42px `TopHeaderBar`, 220px collapsible/resizable `LayerPaletteDock` (hotkeys `0-9, Q-B`, visibility & lock toggles, pinned active layer min-width rule), compact `LayoutToolStrip`, 248px collapsible/resizable `InspectorDock` (`Props`, `Hier`, `Ports`, `DRC`, `Net`, `View`), 26px live telemetry `StatusBar` (`MOS`, `Nets`, `DRC`, clickable `LVS` badge, PDK summary), `Zen Mode (Z / Esc)`, and 4 persisted themes (`Dark Silicon`, `Paper Light`, `High-Contrast EDA`, `Midnight Navy`).
- **Multi-PDK Decks & 11 Templates (`src/data/pdks.ts`, `src/data/pdkLayers.ts`, `src/data/templates.ts`, `src/data/templateBuilders.ts`)**: Added 7 simplified educational PDKs (`sky130A` default, `gf180mcuD`, `SG13G2`, `freepdk45`, Generic SCMOS 180/350/500nm) and 11 PDK-scaled templates (Blank, Single NMOS, `INV_X1`, `NAND2_X1`, `SRAM_6T`, hierarchical 3-stage Ring Oscillator, 1:2 Current Mirror, 5T Diff OTA, Two-Stage Miller Op-Amp, 4-Bit RISC ALU Core, Mini Full-Chip IC).
- **Layout Tools, PCells & DRC Auto-Fix (`src/layout/toolActions.ts`, `src/engine/pcell.ts`, `src/engine/drc.ts`, `src/engine/extract.ts`)**: Added interactive `Via (O)`, `Erase (E)`, `Cut (C)`, `Probe (P)`, `Merge (M)`, `Wire (W)` width field, `Ruler (R)` `ΔX/ΔY/d` readout, live `Draw Rect (D)` `W × L` overlay, parametric multi-finger NMOS/PMOS `PCellModal`, and undoable `Auto-Fix` for basic min-width/enclosure DRC violations.
- **Unified Utils, Schematic/3D/SPICE & 5-Step RTL-to-GDS (`src/utils/`, `src/components/`)**: Added unified `src/utils/canvasMath.ts` (`screenToLambda`, `zoomCameraAtCssPoint`), compressed URL sharing (`src/utils/shareLink.ts`), `.cir` exporter (`src/utils/spiceExport.ts`), `SchematicEditor` (`R` rotation + ERC + LVS/SPICE sync), `Silicon3DView` (1x–10x Z scale + X/Y cross-section slice + per-layer visibility), `SpicePanel` (Extracted Layout / Schematic switcher + `.TRAN/.DC/.AC/.NOISE` presets + honest analytical solver banner), `RtlToGdsFlow` (5-step stepper wired to existing OpenLane backend `/health`, `POST /jobs`, `GET /jobs/:id` + Tier-1 WASM fallback), SEO metadata in `index.html`, and EEENHUB Open Web Labs acknowledgments.

### Not Done / Limits

- **Analytical SPICE Solver**: Runs built-in Level-1 / short-channel Web Worker engine rather than bundled `ngspice.wasm` BSIM4.8 signoff models (explicitly disclosed in UI and docs).
- **Simplified Educational PDKs**: All 7 PDK rule decks use educational λ-scaled geometry rules and omit foundry OPC, antenna, EM, and LPE rules.

## [Upgrade Phase 1] - Layout Mouse Pointer & Coordinate Pipeline Fix

### Root Causes Found & Fixed

- **Canvas DPR & Resize Sync (`src/layout/LayoutCanvas.tsx`)**: Replaced floored `entry.contentRect` reads and synchronous pre-rAF `canvas.width` resets with `canvas.getBoundingClientRect()` measurement via `ResizeObserver` + `window.matchMedia('(resolution: ...dppx)')` DPR tracking, resizing backing width/height and calling `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` cleanly inside `requestAnimationFrame`. Also synced measured `canvasSize` to `useLayoutStore` so toolbar `Fit` (`LayoutEditorView.tsx`) fits to the true canvas dimensions instead of a hardcoded `800x550`.
- **Pointer Events & Capture (`src/layout/LayoutCanvas.tsx`, `src/layout/pointerSession.ts`)**: Replaced mouse events with Pointer Events (`onPointerDown`, `onPointerMove`, `onPointerUp`, `onPointerCancel`, `onLostPointerCapture`), `setPointerCapture` / `releasePointerCapture`, and `touch-none` so fast drags outside canvas bounds never drop or get stuck.
- **Non-Passive Wheel Zoom & Normalization (`src/layout/LayoutCanvas.tsx`, `src/layout/viewport.ts`)**: Replaced React's passive `onWheel` with a single native `{ passive: false }` wheel listener calling `e.preventDefault()`, using `wheelZoomFactor(deltaY, deltaMode, ctrlKey)` to normalize pixel/line/page deltas and trackpad pinch zoom.
- **Stale React Closures**: Pointer and wheel listeners now read live viewport, tool, snap, and cell state from `useLayoutStore.getState()` / `useDesignStore.getState()` and live refs instead of closing over stale render values.
- **Centralized Pure Coordinate & Snap Math (`src/layout/viewport.ts`, `src/layout/operations.ts`, `src/layout/canvasPointerHandlers.ts`)**: Unified `screenToWorld`, `worldToScreen`, `zoomAt`, `pan`, `fitToBBox`, `hitToleranceDbu`, and `snapPoint` (converting pixel tolerances by `1 / scale`, prioritizing corner vertices over edge alignment and integer grid rounding, eliminating `-0` at negative/zero coordinates). Updated `hitTestCell` and `hitTestShape` to honor screen-pixel tolerance across ports, labels, Manhattan polygon edges, and transformed instances.
- **Canvas Crosshair & Input Debug HUD (`src/layout/renderer.ts`, `src/layout/rendererOverlays.ts`, `src/layout/InputDebugOverlay.tsx`, `src/layout/LayoutEditorView.tsx`)**: Rendered the snapped world cursor crosshair directly on canvas synced 1:1 with status-bar coordinates, and added an **Input debug** status-bar toggle displaying raw client coords, canvas CSS coords, world DBU, snapped coords + snap kind, zoom, and DPR.

### Verified

- Unit tests (`tests/layout.test.ts`): world/screen round-trips, `zoomAt` invariance (within 1 DBU), `pan`, `fitToBBox`, negative-coordinate grid/edge/corner snapping, and pixel-tolerance hit-testing.
- Playwright E2E tests (`tests/e2e/smoke.spec.ts`): screen-drag rectangle creation verified against exact DBU `X/Y/W/H` values and `Input debug` HUD at both `dpr=1` and `dpr=2`.

## [Phase 9] - GDSII, Polish & Deploy

### Done

- Implemented pure binary GDSII writer & reader (`src/io/gdsiiCodec.ts`, `src/io/gdsii.ts`) with exact 8-byte IBM System/360 floating-point `encodeIbmReal64`/`decodeIbmReal64`, full record support (`HEADER`, `BGNLIB`, `LIBNAME`, `UNITS`, `BGNSTR`, `STRNAME`, `BOUNDARY`, `PATH`, `SREF`, `AREF`, `TEXT`, `ENDSTR`, `ENDLIB`), and `TechFile` layer/datatype mapping; wired `.gds` import/export into `LayoutEditorView` and `Rtl2GdsView`.
- Implemented Unified Project serialization (`src/io/project.ts`) combining Layout Library, Schematic Project, and SPICE Simulator Netlist (`.vlsiproj.json`) with schema v1 backwards compatibility and header export/open controls.
- Added global `Ctrl+K` Command Palette (`src/ui/CommandPalette.tsx`), toast notifications (`src/ui/ToastContainer.tsx`, `src/ui/toastStore.ts`), interactive 5-step Guided Tutorial (`src/ui/GuidedTutorial.tsx`), updated `AboutView.tsx`, and added `DocsView.tsx` documenting all implemented features and honest educational limits.
- Optimized Vite chunking (`vite.config.ts`) across React, Three.js, uPlot, CodeMirror, and Yosys WASM bundles, improved responsive/ARIA accessibility across header & inspector tabs.
- Added unit tests (`tests/gdsii.test.ts`, unified project test in `tests/json.test.ts`), Playwright smoke test (`playwright.config.ts`, `tests/e2e/smoke.spec.ts`), GitHub Actions CI workflow (`.github/workflows/ci.yml`), `vercel.json`, and updated `README.md`.

### Known Limits

- Generic 180nm-style educational PDK only (no signoff OPC/CMP, antenna, BSIM4, or STA).

## [Phase 8] - RTL to GDS

### Done

- Implemented Tier-1 browser synthesis (`src/rtl2gds/synth.ts`) using `@yowasp/yosys` WebAssembly to map Verilog (`Counter`, `ALU`, `FSM`, custom modules) to `INV`, `NAND2`, `NOR2`, and `DFF`.
- Implemented row-based floorplanner, Simulated Annealing placement with strict row legalization, 2-layer (`metal1`/`metal2` + `via1`) A* maze router, power trunks, and DRC execution (`src/rtl2gds/pnr.ts`, `src/rtl2gds/types.ts`).
- Built `Rtl2GdsView` (`src/rtl2gds/Rtl2GdsView.tsx`) with CodeMirror Verilog editor, example selector, pipeline stage status, cell-count/DRC reports, logs, "Open in Layout Editor", and optional Tier-2 backend URL fallback.
- Created optional Tier-2 Node/Express + Docker OpenLane service (`backend/openlane-service/`) with bounded FIFO queue, 256 KB size limit, and 120s timeout.
- Added Phase 8 tests (`tests/rtl2gds.test.ts`) verifying placement legality (zero overlaps) and full net routing connectivity.

### Not Yet Implemented

- Phase 9 features (GDSII reader/writer, unified project file, command palette `Ctrl+K`, guided tutorial, Playwright E2E smoke test, GitHub Actions CI, Vercel config, Docs page).

## [Phase 7] - Physics Views

### Done

- Implemented device physics equations (`src/physics/equations.ts`) sharing `evaluateMosfet` directly with the SPICE engine, plus MOS-capacitor regime/band/Vth and PN-junction depletion/capacitance calculations.
- Implemented interactive `three.js` 3D MOSFET cross-section (`src/physics/Mosfet3DScene.tsx`) with live sliders for W, L, tox, Vgs, Vds, doping, short-channel option, and live cutoff/triode/saturation channel rendering.
- Implemented Id-Vds family curves and Id-Vgs transfer curve with moving operating point (`src/physics/PhysicsView.tsx`), MOS-capacitor energy band diagrams and PN-junction calculator (`src/physics/BandAndPnView.tsx`), `three.js` 3D extruded layout stack with live slice cut (`src/physics/Layout3DStackView.tsx`), and Equations Help modal (`src/physics/PhysicsHelpModal.tsx`).
- Added Phase 7 unit tests (`tests/physics.test.ts`).

### Not Yet Implemented

- Phase 8–9 features (RTL-to-GDS flow, GDSII export, command palette, tutorial, Playwright E2E, CI/Vercel).

## [Phase 6] - Schematic Composer & LVS

### Done

- Implemented SVG Schematic Composer (`src/schematic/SchematicView.tsx`, `src/schematic/SymbolSvg.tsx`, `src/schematic/SchematicInspector.tsx`, `src/schematic/schematicStore.ts`, `src/schematic/symbols.ts`, `src/schematic/commands.ts`, `src/schematic/defaults.ts`) with NMOS, PMOS, R, C, L, Diode, V/I sources, GND, VDD, Ports, and user subcircuit symbols, orthogonal wiring with automatic junction dots, net labels, move/rotate/mirror/copy/delete, snap, pan/zoom, SI property editor, undo/redo, JSON save/load, and "Simulate Schematic".
- Implemented schematic connectivity compiler & ERC (`src/schematic/netlister.ts`) checking floating nets, unconnected pins, missing GND, and duplicate reference designators, outputting the shared `ExtractedNetlist` format.
- Implemented worker-safe LVS engine (`src/lvs/lvsEngine.ts`, `src/lvs/types.ts`, `src/workers/lvsWorker.ts`, `src/workers/lvsClient.ts`) with parallel device merge, dummy transistor filtering, symmetric S/D handling, bipartite partition refinement + backtracking, port matching, W/L tolerance checks, and clickable mismatch highlighting in Layout/Schematic.
- Added Phase 6 tests (`tests/lvs.test.ts`): `INV` and `NAND2` LVS MATCH, swapped connection, missing device, wrong W sizing, parallel merge, and dummy filtering.

### Not Yet Implemented

- Phase 7–9 features (3D device physics, RTL-to-GDS, GDSII export, command palette, tutorial, Playwright E2E, CI/Vercel).

## [Phase 5] - SPICE Engine & Waveforms

### Done

- Implemented SPICE netlist parser (`src/spice/parser.ts`, `src/spice/types.ts`) supporting `.subckt`/`.ends`/`X` hierarchical expansion, `.param`, `.model`, `R/C/L/V/I/D/M/E/G`, `DC/PULSE/SIN/PWL/AC` sources, SI suffixes, `.op`, `.dc`, `.tran`, `.ac`, `.noise`, `.print`/`.plot`, and `.meas`.
- Implemented pluggable `SpiceEngineAdapter` and `BuiltInSpiceEngine` (`src/spice/engine.ts`, `src/spice/stamps.ts`, `src/spice/acNoise.ts`, `src/spice/matrix.ts`, `src/spice/models.ts`) with MNA, real/complex LU solvers, Newton-Raphson with damping and `gmin` stepping, Level-1 MOSFET (+ channel-length modulation, body effect, Meyer/junction caps, optional velocity saturation), adaptive trapezoidal transient, complex AC, and adjoint thermal + 1/f `.NOISE`.
- Wrapped simulation in a Comlink Web Worker (`src/workers/spiceWorker.ts`, `src/workers/spiceClient.ts`) with progress streaming.
- Built `SimulateView` (`src/spice/SimulateView.tsx`), CodeMirror 6 SPICE editor (`src/spice/SpiceEditor.tsx`), 5 example circuits (`src/spice/examples.ts`), and interactive `uPlot` `WaveformPlot` (`src/spice/WaveformPlot.tsx`) with multi-trace toggles, zoom/pan, dual cursors with delta readout, log axes, AC dB/phase Bode selector, and CSV/PNG export.
- Added Phase 5 analytic verification tests (`tests/spice.test.ts`): RC step response, RLC AC resonance, MOSFET DC saturation curve, resistor thermal noise $\sqrt{4kTR}$, `.subckt` expansion, and `.meas`.

### Not Yet Implemented

- Phase 6–9 features (schematic & LVS, 3D physics, RTL-to-GDS, GDSII export, command palette, tutorial, Playwright E2E, CI/Vercel).

## [Phase 4] - Layout Extraction

### Done

- Implemented worker-safe device & connectivity extractor (`src/extract/extractor.ts`, `src/extract/spiceFormatter.ts`, `src/extract/types.ts`) recognizing NMOS (`poly` over `ndiff`) and PMOS (`poly` over `pdiff` inside `nwell`), splitting diffusion at gates, computing `W`/`L` and `AS`/`AD`/`PS`/`PD`, and identifying gate/source/drain/body terminals.
- Implemented Union-Find connectivity across same-layer touching polygons and contacts/vias (`contact`, `via1`–`via5`) with port/label net naming, `VDD`/`VSS` recognition, and optional parasitic R/C estimation from `TechFile` electrical coefficients.
- Added Comlink worker wrapper (`src/workers/extractWorker.ts`, `src/workers/extractClient.ts`) and `ExtractPanel` (`src/extract/ExtractPanel.tsx`) with two-way net highlighting (net list to canvas, selected shape to net), SPICE `.subckt` viewer, and "Send to simulator".
- Added Phase 4 tests (`tests/extract.test.ts`) verifying `INV`, `NAND2`, `NOR2`, and `TGATE` device counts, `W`/`L`, connectivity, and parasitic output.

### Not Yet Implemented

- Phase 5–9 features (SPICE engine & waveforms, schematic & LVS, 3D physics, RTL-to-GDS, GDSII export, command palette, tutorial, Playwright E2E, CI/Vercel).

## [Phase 3] - DRC Engine

### Done

- Implemented worker-safe DRC engine (`src/drc/engine.ts`, `src/drc/geometryHelpers.ts`, `src/drc/types.ts`) operating on flattened, spatially clustered & merged per-layer geometry via `SpatialIndex` and `polygon-clipping`.
- Supported all 8 rule types: `minWidth`, `minSpacing`, `crossSpacing`, `enclosure`, `extension`, `minArea`, `exactSize`, and `forbiddenOverlap`.
- Wrapped DRC in a Comlink Web Worker (`src/workers/drcWorker.ts`, `src/workers/drcClient.ts`) with progress streaming and worker-free fallback.
- Built DRC UI (`src/drc/DrcPanel.tsx`, `src/drc/RuleDeckModal.tsx`, `src/layout/RightInspectorTabs.tsx`) with progress indicator, grouped rule counts, click-to-zoom & canvas highlight markers, clear markers, debounced live DRC, and editable Rule Deck modal.
- Added Phase 3 tests (`tests/drc.test.ts`): pass/fail fixtures per rule type, verification that `INV`, `NAND2`, `NOR2`, `TGATE`, and `TOP` are DRC-clean, and 20,000-shape performance benchmark.

### Not Yet Implemented

- Phase 4–9 features (extraction, SPICE simulator, schematic & LVS, 3D physics, RTL-to-GDS, GDSII export, command palette, tutorial, Playwright E2E, CI/Vercel).

## [Phase 2] - Layout Editor

### Done

- Implemented high-FPS Canvas 2D renderer (`src/layout/renderer.ts`, `src/layout/viewport.ts`) with middle-mouse/Space-drag pan, cursor-centered wheel zoom, fit-to-view, viewport culling, per-layer batched fills/patterns, adaptive grid, edge coordinate bars, measurement rulers, smart alignment guides, and hierarchy rendering with configurable depth limit.
- Implemented pure layout operations (`src/layout/operations.ts`) and command-backed actions (`src/layout/actions.ts`): hit-testing, window vs crossing rubber-band selection, grid + edge/center snapping, path-to-rect expansion, copy/cut/paste/duplicate, delete, array duplicate, flip X/Y, rotate 90°, numeric move, edge stretching, same-layer `polygon-clipping` merge and polygon-to-rect split, 6-way align, and H/V distribute.
- Implemented UI panels and dialogs (`src/layout/LayoutPanels.tsx`, `src/layout/PropertiesPanel.tsx`, `src/layout/LayoutDialogs.tsx`, `src/layout/StdCellThumbnail.tsx`, `src/layout/LayoutEditorView.tsx`): layer palette (active/visible/selectable), properties editor, cell/library manager (create, rename, delete, ghost-preview instance placement, subcell from selection, double-click descend & breadcrumb ascend), standard-cell thumbnail browser, and shortcut cheat-sheet dialog (`?`).
- Implemented IndexedDB autosave & recovery (`src/io/autosave.ts`) and Magic `.mag` import/export (`src/io/mag.ts`).
- Added Phase 2 unit tests (`tests/layout.test.ts`) for viewport math, hit-testing, window/crossing selection, snapping, merge/split, alignment/distribute, and `.mag` round-trip.

### Not Yet Implemented

- Phase 3–9 features (DRC engine, extraction, SPICE simulator, schematic & LVS, 3D physics, RTL-to-GDS, GDSII export, command palette, tutorial, Playwright E2E, CI/Vercel).

## [Phase 1] - Scaffold and Core

### Done

- Scaffolded Vite + React 18 + TypeScript (strict, `noImplicitAny`, `noUncheckedIndexedAccess`, ESLint `@typescript-eslint/no-explicit-any: error`) + Tailwind CSS + Prettier + Vitest project structure (`src/core`, `src/io`, `src/store`, `src/ui`, `src/layout`, `src/drc`, `src/extract`, `src/lvs`, `src/spice`, `src/schematic`, `src/physics`, `src/rtl2gds`, `src/workers`, `tests`).
- Implemented pure integer-DBU (`1 DBU = 1 nm`) geometry primitives in `src/core/geometry.ts` (`Point`, `Rect`, `ManhattanPolygon`, `Transform` with translate, 0/90/180/270 rotate, mirrorX, composition, inversion, bounding boxes).
- Defined technology layers and `DEFAULT_TECH` generic 180nm educational CMOS process (`nwell`, `pwell`, `ndiff`, `pdiff`, `poly`, `contact`, `metal1`–`metal6`, `via1`–`via5`, `labels`) with colors, fill patterns, GDS layer/datatype mappings, design rules, and electrical R/C coefficients.
- Implemented hierarchical `Cell` and `Library` model (`src/core/cell.ts`) with array instance expansion, DFS cycle detection (`wouldCreateCycle`, `detectLibraryCycles`), revision-keyed `FlattenCache`, and worker-safe `rbush` `SpatialIndex` (`src/core/spatialIndex.ts`).
- Implemented `Command` pattern and `UndoStack` with transaction grouping and rollback (`src/core/commands.ts`), integrated into Zustand store (`src/store/designStore.ts`) with `Ctrl+Z` / `Ctrl+Shift+Z`.
- Implemented schema-versioned JSON serialization and validation (`src/io/json.ts`).
- Implemented built-in standard cells `INV`, `NAND2`, `NOR2`, `TGATE` (`src/core/stdcells.ts`) obeying `DEFAULT_TECH` design rules.
- Built responsive dark/light tab shell (`Layout | Schematic | Simulate | Physics | RTL to GDS | About`) with honest "not implemented yet" notices for upcoming phases and educational disclaimer on the About page.
- Added unit tests for geometry/transforms, cell flattening & cycle detection, commands/undo/redo, JSON round-trip & validation, and standard-cell rule compliance.

### Not Yet Implemented

- Phase 2: Interactive 2D Canvas layout editor, drawing/edit tools, snapping, properties/layer/stdcell panels, IndexedDB autosave, Magic `.mag` import/export.
- Phase 3: Worker-based DRC engine and live DRC markers.
- Phase 4: Device/connectivity/parasitic extractor and netlist highlighting.
- Phase 5: Built-in SPICE engine (`.op`, `.dc`, `.tran`, `.ac`, `.noise`) and uPlot waveform viewer.
- Phase 6: SVG schematic composer, ERC, and LVS engine.
- Phase 7: three.js 3D device physics and layout stack views.
- Phase 8: Browser & optional backend RTL-to-GDS flow.
- Phase 9: GDSII reader/writer, command palette (`Ctrl+K`), guided tutorial, Playwright smoke test, GitHub Actions CI, and Vercel deployment config.
