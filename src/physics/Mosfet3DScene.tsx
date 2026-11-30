import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

interface Mosfet3DSceneProps {
  readonly wUm: number;
  readonly lUm: number;
  readonly toxNm: number;
  readonly vgs: number;
  readonly vds: number;
  readonly vthV: number;
  readonly region: 'cutoff' | 'triode' | 'saturation';
}

export function Mosfet3DScene({ wUm, lUm, toxNm, vgs, vds, vthV, region }: Mosfet3DSceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ wUm, lUm, toxNm, vgs, vds, vthV, region });
  stateRef.current = { wUm, lUm, toxNm, vgs, vds, vthV, region };
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    setWebglError(null);

    const rect = container.getBoundingClientRect();
    const initW = Math.max(300, Math.round(rect.width) || container.clientWidth);
    const initH = Math.max(240, Math.round(rect.height) || container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL context unavailable');
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090d16');

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 100);
    camera.position.set(4.2, 2.8, 5.2);

    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost — switch tabs or reload to restore 3D view.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, -0.05, 0);
    controls.minDistance = 2.5;
    controls.maxDistance = 16;

    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const dir = new THREE.DirectionalLight(0xffffff, 0.95);
    dir.position.set(5, 8, 6);
    scene.add(dir);
    const rim = new THREE.DirectionalLight(0x93c5fd, 0.38);
    rim.position.set(-5, 3, -4);
    scene.add(rim);

    const grid = new THREE.GridHelper(10, 10, 0x334155, 0x1e293b);
    grid.position.y = -1.21;
    scene.add(grid);

    const group = new THREE.Group();
    scene.add(group);

    // P-Substrate (top face at y = 0)
    const subMat = new THREE.MeshPhongMaterial({ color: 0x1e3a5f });
    const substrate = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.2, 3.0), subMat);
    substrate.position.y = -0.6;
    group.add(substrate);

    // Source & Drain N+ pockets flush above substrate + metal contact pads
    const ndMat = new THREE.MeshPhongMaterial({ color: 0x10b981 });
    const metalMat = new THREE.MeshPhongMaterial({ color: 0x60a5fa });
    const sourceMesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 2.4), ndMat);
    const drainMesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 2.4), ndMat);
    const sContact = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 1.6), metalMat);
    const dContact = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 1.6), metalMat);
    group.add(sourceMesh, drainMesh, sContact, dContact);

    // Gate Oxide exposed slightly at front cut edge
    const oxMat = new THREE.MeshPhongMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
    });
    const oxideMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 2.46), oxMat);
    group.add(oxideMesh);

    // Poly Gate (set slightly back from the front cut edge so oxide + channel cutaway stay clear)
    const polyMat = new THREE.MeshPhongMaterial({ color: 0xef4444 });
    const gateMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.45, 2.15), polyMat);
    group.add(gateMesh);

    // Inversion Channel wedge visible at front cutaway edge under SiO2
    const chanMat = new THREE.MeshPhongMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.95,
    });
    const chanMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 2.48), chanMat);
    group.add(chanMesh);

    const geometries: THREE.BufferGeometry[] = [
      substrate.geometry,
      sourceMesh.geometry,
      drainMesh.geometry,
      sContact.geometry,
      dContact.geometry,
      oxideMesh.geometry,
      gateMesh.geometry,
      chanMesh.geometry,
    ];
    const materials: THREE.Material[] = [subMat, ndMat, metalMat, oxMat, polyMat, chanMat];

    let rafId = 0;
    const animate = () => {
      const s = stateRef.current;
      const lScale = Math.max(0.5, Math.min(2.2, s.lUm / 0.36));
      const wScale = Math.max(0.5, Math.min(1.22, s.wUm / 1.5));
      const oxH = Math.max(0.06, Math.min(0.35, s.toxNm / 25));

      gateMesh.scale.set(lScale, 1, wScale);
      gateMesh.position.set(0, oxH + 0.225, -0.15 * wScale);
      oxideMesh.scale.set(lScale, oxH / 0.14, wScale);
      oxideMesh.position.set(0, oxH / 2, 0);

      const offset = 0.6 * lScale + 0.7;
      sourceMesh.position.set(-offset, -0.22, 0);
      sourceMesh.scale.set(1, 1, wScale);
      drainMesh.position.set(offset, -0.22, 0);
      drainMesh.scale.set(1, 1, wScale);

      sContact.position.set(-offset - 0.15, 0.22, 0);
      sContact.scale.set(1, 1, wScale);
      dContact.position.set(offset + 0.15, 0.22, 0);
      dContact.scale.set(1, 1, wScale);

      const vov = Math.max(0, s.vgs - s.vthV);
      if (s.region === 'cutoff' || vov <= 0) {
        chanMesh.visible = false;
      } else {
        chanMesh.visible = true;
        const pinchFrac =
          s.region === 'saturation'
            ? Math.max(0.38, Math.min(0.95, vov / Math.max(0.1, s.vds)))
            : 1;
        chanMesh.scale.set(lScale * pinchFrac, 1, wScale);
        chanMesh.position.set(-0.6 * lScale * (1 - pinchFrac), -0.02, 0);
      }

      controls.update();
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    const ro = new ResizeObserver(() => {
      const w = Math.max(200, container.clientWidth);
      const h = Math.max(200, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      geometries.forEach((g) => {
        g.dispose();
      });
      materials.forEach((m) => {
        m.dispose();
      });
      grid.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative h-72 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
      <div ref={mountRef} className="h-full w-full cursor-grab" />
      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/95 p-4 text-center text-xs text-rose-300">
          3D WebGL Renderer Error: {webglError}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-2 rounded bg-slate-950/80 px-2 py-1 text-[10px] text-slate-300">
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-xs bg-red-500" /> Poly Gate
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-xs bg-sky-400" /> SiO₂
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-xs bg-emerald-500" /> N+ S/D
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-xs bg-yellow-400" /> Channel
        </span>
        <span className="text-slate-400">· Drag to orbit · Scroll to zoom</span>
      </div>
    </div>
  );
}
