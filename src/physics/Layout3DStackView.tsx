import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCcw } from 'lucide-react';
import { flattenCell, shapeBoundingBox, type LayerId, type Shape } from '../core';
import { useDesignStore } from '../store/designStore';

function buildPolygonGeometry(
  shape: Extract<Shape, { kind: 'polygon' }>,
  cx: number,
  cy: number,
  xzScale: number,
  height: number,
): THREE.BufferGeometry {
  const pts = shape.polygon.points;
  const s2d = new THREE.Shape();
  pts.forEach((p, idx) => {
    const lx = (p.x - cx) * xzScale;
    const lz = (p.y - cy) * xzScale;
    if (idx === 0) s2d.moveTo(lx, -lz);
    else s2d.lineTo(lx, -lz);
  });
  s2d.closePath();
  const extrude = new THREE.ExtrudeGeometry(s2d, { depth: height, bevelEnabled: false });
  extrude.rotateX(-Math.PI / 2);
  return extrude;
}

export function Layout3DStackView() {
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const [sliceAxis, setSliceAxis] = useState<'x' | 'y'>('x');
  const [sliceX, setSliceX] = useState(100);
  const [zBoost, setZBoost] = useState(2.0);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [isEmptyCell, setIsEmptyCell] = useState(false);
  const mountRef = useRef<HTMLDivElement>(null);

  const sliceAxisRef = useRef(sliceAxis);
  sliceAxisRef.current = sliceAxis;
  const sliceXRef = useRef(sliceX);
  sliceXRef.current = sliceX;

  const boundsRef = useRef({ minX: -3.5, maxX: 3.5, minZ: -3.5, maxZ: 3.5 });
  const slicePlaneRef = useRef(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 100));
  const resetCamRef = useRef<(() => void) | null>(null);

  const legendLayers = useMemo<LayerId[]>(() => {
    return tech.layerOrder.filter((id) => id !== 'labels' && tech.layers[id].visible).slice(0, 10);
  }, [tech]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    setWebglError(null);

    const rect = container.getBoundingClientRect();
    const initW = Math.max(300, Math.round(rect.width) || container.clientWidth);
    const initH = Math.max(280, Math.round(rect.height) || container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL context unavailable');
      return;
    }

    const flattened = flattenCell(library, activeCellName);
    setIsEmptyCell(flattened.shapes.length === 0);
    const bbox = flattened.bbox ?? { x1: 0, y1: 0, x2: 2200, y2: 4600 };
    const cx = (bbox.x1 + bbox.x2) / 2;
    const cy = (bbox.y1 + bbox.y2) / 2;
    const span = Math.max(1200, bbox.x2 - bbox.x1, bbox.y2 - bbox.y1);
    const xzScale = 7 / span;
    const yScale = (0.34 * zBoost) / 1000;

    boundsRef.current = {
      minX: (bbox.x1 - cx) * xzScale,
      maxX: (bbox.x2 - cx) * xzScale,
      minZ: (bbox.y1 - cy) * xzScale,
      maxZ: (bbox.y2 - cy) * xzScale,
    };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090d16');
    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 250);

    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost — reset or reload to restore 3D stack.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const dir = new THREE.DirectionalLight(0xffffff, 0.9);
    dir.position.set(6, 12, 7);
    scene.add(dir);
    const fill = new THREE.DirectionalLight(0x93c5fd, 0.35);
    fill.position.set(-6, 4, -5);
    scene.add(fill);

    const grid = new THREE.GridHelper(12, 12, 0x334155, 0x1e293b);
    grid.position.y = -0.05;
    scene.add(grid);

    const group = new THREE.Group();
    scene.add(group);

    // Silicon wafer substrate slab below wells (-1200nm baseline shifted to y >= 0)
    const minElevNm = -1200;
    const subMat = new THREE.MeshPhongMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.85,
      clippingPlanes: [slicePlaneRef.current],
      side: THREE.DoubleSide,
    });
    const spanX = Math.max(2, (bbox.x2 - bbox.x1) * xzScale);
    const spanZ = Math.max(2, (bbox.y2 - bbox.y1) * xzScale);
    const subH = 0.22;
    const subGeom = new THREE.BoxGeometry(spanX + 0.5, subH, spanZ + 0.5);
    const subMesh = new THREE.Mesh(subGeom, subMat);
    subMesh.position.set(0, subH / 2, 0);
    group.add(subMesh);

    const unitBoxGeom = new THREE.BoxGeometry(1, 1, 1);
    const geometries: THREE.BufferGeometry[] = [subGeom, unitBoxGeom];
    const instancedMeshes: THREE.InstancedMesh[] = [];
    const matCache = new Map<LayerId, THREE.MeshPhongMaterial>();
    const rectsByLayer = new Map<LayerId, Extract<Shape, { kind: 'rect' }>[]>();
    let maxTopY = subH;

    const getLayerMat = (layerId: LayerId): THREE.MeshPhongMaterial => {
      let mat = matCache.get(layerId);
      if (!mat) {
        const isWell = layerId === 'nwell' || layerId === 'pwell';
        mat = new THREE.MeshPhongMaterial({
          color: tech.layers[layerId].color,
          transparent: isWell,
          opacity: isWell ? 0.28 : 0.94,
          depthWrite: !isWell,
          clippingPlanes: [slicePlaneRef.current],
          side: THREE.DoubleSide,
        });
        matCache.set(layerId, mat);
      }
      return mat;
    };

    for (const fs of flattened.shapes.slice(0, 8000)) {
      const layerId = fs.shape.layer;
      if (layerId === 'labels') continue;
      if (!tech.layers[layerId].visible) continue;
      const elec = tech.electrical[layerId];
      const elevY = subH + ((elec?.elevationNm ?? 0) - minElevNm) * yScale;
      const thickY = Math.max(0.035, (elec?.thicknessNm ?? 150) * yScale);
      maxTopY = Math.max(maxTopY, elevY + thickY);

      if (fs.shape.kind === 'rect') {
        const arr = rectsByLayer.get(layerId);
        if (arr) arr.push(fs.shape);
        else rectsByLayer.set(layerId, [fs.shape]);
      } else {
        const geom = buildPolygonGeometry(fs.shape, cx, cy, xzScale, thickY);
        geometries.push(geom);
        const mesh = new THREE.Mesh(geom, getLayerMat(layerId));
        mesh.position.y = elevY;
        group.add(mesh);
      }
    }

    const dummy = new THREE.Object3D();
    for (const [layerId, shapes] of rectsByLayer.entries()) {
      const elec = tech.electrical[layerId];
      const elevY = subH + ((elec?.elevationNm ?? 0) - minElevNm) * yScale;
      const thickY = Math.max(0.035, (elec?.thicknessNm ?? 150) * yScale);
      const im = new THREE.InstancedMesh(unitBoxGeom, getLayerMat(layerId), shapes.length);
      shapes.forEach((shape, idx) => {
        const b = shapeBoundingBox(shape);
        const w = Math.max(0.02, (b.x2 - b.x1) * xzScale);
        const d = Math.max(0.02, (b.y2 - b.y1) * xzScale);
        dummy.position.set(
          ((b.x1 + b.x2) / 2 - cx) * xzScale,
          elevY + thickY / 2,
          ((b.y1 + b.y2) / 2 - cy) * xzScale,
        );
        dummy.scale.set(w, thickY, d);
        dummy.updateMatrix();
        im.setMatrixAt(idx, dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      instancedMeshes.push(im);
      group.add(im);
    }

    // Translucent cross-section cut plane guide when slice < 100%
    const guideGeom = new THREE.PlaneGeometry(spanZ + 0.8, maxTopY + 0.4);
    guideGeom.rotateY(Math.PI / 2);
    const guideMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const sliceGuide = new THREE.Mesh(guideGeom, guideMat);
    sliceGuide.position.y = maxTopY / 2;
    scene.add(sliceGuide);
    geometries.push(guideGeom);

    const frameCamera = () => {
      const midY = maxTopY * 0.45;
      const halfDiag = Math.hypot(spanX * 0.5, maxTopY * 0.5, spanZ * 0.5);
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const fitDist = Math.max(4.5, (halfDiag / Math.sin(fovRad / 2)) * 1.12);
      controls.target.set(0, midY, 0);
      camera.position.set(fitDist * 0.72, midY + fitDist * 0.44, fitDist * 0.78);
      controls.minDistance = Math.max(1.5, halfDiag * 0.3);
      controls.maxDistance = Math.max(30, fitDist * 4);
      controls.update();
    };
    frameCamera();
    resetCamRef.current = frameCamera;

    let rafId = 0;
    const renderLoop = () => {
      const { minX, maxX, minZ, maxZ } = boundsRef.current;
      const pct = sliceXRef.current;
      const axis = sliceAxisRef.current;
      if (pct >= 100) {
        slicePlaneRef.current.constant = 1000;
        sliceGuide.visible = false;
      } else if (axis === 'x') {
        slicePlaneRef.current.normal.set(-1, 0, 0);
        const cutX = minX + ((maxX - minX) * pct) / 100 + 0.04;
        slicePlaneRef.current.constant = cutX;
        sliceGuide.rotation.y = 0;
        sliceGuide.position.set(cutX, maxTopY / 2, 0);
        sliceGuide.visible = true;
      } else {
        slicePlaneRef.current.normal.set(0, 0, -1);
        const cutZ = minZ + ((maxZ - minZ) * pct) / 100 + 0.04;
        slicePlaneRef.current.constant = cutZ;
        sliceGuide.rotation.y = Math.PI / 2;
        sliceGuide.position.set(0, maxTopY / 2, cutZ);
        sliceGuide.visible = true;
      }
      controls.update();
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(renderLoop);
    };
    rafId = requestAnimationFrame(renderLoop);

    const ro = new ResizeObserver(() => {
      const w = Math.max(200, container.clientWidth);
      const h = Math.max(200, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      resetCamRef.current = null;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      instancedMeshes.forEach((im) => {
        im.dispose();
      });
      geometries.forEach((g) => {
        g.dispose();
      });
      subMat.dispose();
      guideMat.dispose();
      matCache.forEach((m) => {
        m.dispose();
      });
      grid.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [activeCellName, library, tech, zBoost]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <span>
          3D Stack:{' '}
          <strong className="font-mono text-blue-600 dark:text-blue-400">{activeCellName}</strong>{' '}
          <span className="text-slate-500 dark:text-slate-400">
            (drag to orbit · scroll to zoom)
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2">
            Height ({zBoost.toFixed(1)}x)
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={zBoost}
              onChange={(e) => {
                setZBoost(Number(e.target.value));
              }}
              className="w-24"
            />
          </label>
          <select
            aria-label="Cross-section clip axis"
            value={sliceAxis}
            onChange={(e) => {
              setSliceAxis(e.target.value as 'x' | 'y');
            }}
            className="rounded border border-slate-300 bg-transparent px-1.5 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="x">Slice X</option>
            <option value="y">Slice Y</option>
          </select>
          <label className="flex items-center gap-2">
            Cut ({sliceX}%)
            <input
              type="range"
              min={5}
              max={100}
              value={sliceX}
              onChange={(e) => {
                setSliceX(Number(e.target.value));
              }}
              className="w-32"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              resetCamRef.current?.();
            }}
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            Reset View
          </button>
        </div>
      </div>

      <div className="relative h-[430px] w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div ref={mountRef} className="h-full w-full cursor-grab" />
        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/95 p-6 text-center text-xs text-rose-300">
            3D WebGL Renderer Error: {webglError}
          </div>
        )}
        {!webglError && isEmptyCell && (
          <div className="pointer-events-none absolute top-3 left-3 rounded bg-slate-900/90 px-2.5 py-1 text-[11px] text-amber-300">
            Cell &quot;{activeCellName}&quot; has no shapes yet. Draw shapes in Layout or run RTL to
            GDS.
          </div>
        )}
        <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-2 rounded bg-slate-950/85 px-2.5 py-1 text-[10px] text-slate-300">
          {legendLayers.map((id) => (
            <span key={id} className="inline-flex items-center gap-1 font-mono">
              <i
                className="inline-block h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: tech.layers[id].color }}
              />
              {tech.layers[id].shortName}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
