import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { LayerId, Rect, Shape } from '../core';
import {
  SUBSTRATE_SPEC,
  computeLayerZSpan,
  type Box3DTransform,
  type StackLayerSpec,
} from './techStack';

export interface Picked3DShape {
  readonly shapeId: string;
  readonly layerId: LayerId;
  readonly layerLabel: string;
  readonly netName: string | null;
  readonly rectDbu: Rect;
  readonly zMinUm: number;
  readonly zMaxUm: number;
  readonly center3D: Box3DTransform;
}

export interface StackBucketItem {
  readonly shapeId: string;
  readonly layerId: LayerId;
  readonly layerLabel: string;
  readonly rectDbu: Rect;
  readonly netName: string | null;
  readonly zMinUm: number;
  readonly zMaxUm: number;
  readonly box: Box3DTransform;
}

export function pickStackObject(
  raycaster: THREE.Raycaster,
  camera: THREE.Camera,
  ndcX: number,
  ndcY: number,
  pickables: readonly THREE.Object3D[],
  planeX: THREE.Plane,
  planeY: THREE.Plane,
  instancedMeta: ReadonlyMap<string, StackBucketItem[]>,
  polyMeta: ReadonlyMap<string, Picked3DShape>,
): Picked3DShape | null {
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const hits = raycaster.intersectObjects(
    pickables.filter((o) => o.visible),
    false,
  );
  for (const h of hits) {
    if (planeX.distanceToPoint(h.point) < -1e-4 || planeY.distanceToPoint(h.point) < -1e-4) {
      continue;
    }
    if (h.object instanceof THREE.InstancedMesh && h.instanceId !== undefined) {
      const item = instancedMeta.get(h.object.uuid)?.[h.instanceId];
      if (item) {
        return {
          shapeId: item.shapeId,
          layerId: item.layerId,
          layerLabel: item.layerLabel,
          netName: item.netName,
          rectDbu: item.rectDbu,
          zMinUm: item.zMinUm,
          zMaxUm: item.zMaxUm,
          center3D: item.box,
        };
      }
    }
    if (h.object instanceof THREE.Mesh) {
      const meta = polyMeta.get(h.object.uuid);
      if (meta) return meta;
    }
  }
  return null;
}

export function createStackThreeContext(container: HTMLElement) {
  const rect = container.getBoundingClientRect();
  const initW = Math.max(240, Math.round(rect.width) || container.clientWidth);
  const initH = Math.max(220, Math.round(rect.height) || container.clientHeight);
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.setSize(initW, initH, false);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#121418');

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envRT = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envRT.texture;
  roomEnv.dispose();
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  scene.add(new THREE.HemisphereLight('#dbeafe', '#1e293b', 1.2));
  const keyLight = new THREE.DirectionalLight('#ffffff', 1.8);
  const fillLight = new THREE.DirectionalLight('#93c5fd', 0.8);
  scene.add(keyLight, fillLight);
  return { renderer, scene, camera, controls, keyLight, fillLight, envRT };
}

export function buildPolygonExtrudeGeom(
  shape: Extract<Shape, { kind: 'polygon' }>,
  cxUm: number,
  czUm: number,
  zMinUm: number,
  thicknessUm: number,
): THREE.BufferGeometry {
  const s2d = new THREE.Shape();
  shape.polygon.points.forEach((p, idx) => {
    const lx = p.x / 1000 - cxUm;
    const ly = p.y / 1000 - czUm;
    if (idx === 0) s2d.moveTo(lx, ly);
    else s2d.lineTo(lx, ly);
  });
  s2d.closePath();
  const extrude = new THREE.ExtrudeGeometry(s2d, { depth: thicknessUm, bevelEnabled: false });
  extrude.rotateX(-Math.PI / 2);
  extrude.translate(0, zMinUm, 0);
  return extrude;
}

export function mergeNonIndexedGeometries(
  geoms: readonly THREE.BufferGeometry[],
): THREE.BufferGeometry {
  const nonIdx = geoms.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIdx) {
    totalVerts += g.attributes.position?.count ?? 0;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of nonIdx) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    if (pos?.array instanceof Float32Array) positions.set(pos.array, offset * 3);
    if (norm?.array instanceof Float32Array) normals.set(norm.array, offset * 3);
    if (pos) offset += pos.count;
    if (!geoms.includes(g)) g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return merged;
}

export function createSelectionBoxMesh(): {
  readonly obj: THREE.LineSegments;
  readonly setBox: (cx: number, cy: number, cz: number, w: number, h: number, d: number) => void;
  readonly clear: () => void;
  readonly dispose: () => void;
} {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const edgeGeom = new THREE.EdgesGeometry(unitBox);
  unitBox.dispose();
  const mat = new THREE.LineBasicMaterial({
    color: '#38bdf8',
    depthTest: true,
    transparent: true,
    opacity: 0.95,
  });
  const obj = new THREE.LineSegments(edgeGeom, mat);
  obj.visible = false;
  obj.renderOrder = 20;

  return {
    obj,
    setBox: (cx, cy, cz, w, h, d) => {
      obj.position.set(cx, cy, cz);
      obj.scale.set(w + 0.04, h + 0.02, d + 0.04);
      obj.visible = true;
    },
    clear: () => {
      obj.visible = false;
    },
    dispose: () => {
      edgeGeom.dispose();
      mat.dispose();
    },
  };
}

export function addDielectricSlabs(
  scene: THREE.Scene,
  stack: Readonly<Partial<Record<LayerId, StackLayerSpec>>>,
  spanXUm: number,
  spanZUm: number,
  zScale: number,
  explodeFrac: number,
  clipPlanes: THREE.Plane[],
  disposables: Array<{ dispose: () => void }>,
): void {
  const ildMat = new THREE.MeshPhysicalMaterial({
    color: '#93c5fd',
    transparent: true,
    opacity: 0.12,
    roughness: 0.15,
    metalness: 0.05,
    depthWrite: false,
    clippingPlanes: clipPlanes,
    side: THREE.DoubleSide,
  });
  disposables.push(ildMat);
  const pairs: ReadonlyArray<[LayerId, LayerId]> = [
    ['ndiff', 'metal1'],
    ['metal1', 'metal2'],
    ['metal2', 'metal3'],
    ['metal3', 'metal4'],
    ['metal4', 'metal5'],
  ];
  for (const [lowId, highId] of pairs) {
    const lowSpec = stack[lowId];
    const highSpec = stack[highId];
    if (!lowSpec || !highSpec) continue;
    const lowSpan = computeLayerZSpan(lowSpec, stack, zScale, explodeFrac);
    const highSpan = computeLayerZSpan(highSpec, stack, zScale, explodeFrac);
    const h = highSpan.zMinUm - lowSpan.zMaxUm;
    if (h <= 0.02) continue;
    const g = new THREE.BoxGeometry(spanXUm + 0.8, h, spanZUm + 0.8);
    const m = new THREE.Mesh(g, ildMat);
    m.position.set(0, lowSpan.zMaxUm + h / 2, 0);
    scene.add(m);
    disposables.push(g);
  }
}

export function createClipGuides(
  scene: THREE.Scene,
  spanXUm: number,
  spanZUm: number,
  heightUm: number,
  disposables: Array<{ dispose: () => void }>,
): { readonly guideX: THREE.Mesh; readonly guideY: THREE.Mesh } {
  const guideMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const guideGeomX = new THREE.PlaneGeometry(spanZUm + 1.4, heightUm);
  guideGeomX.rotateY(Math.PI / 2);
  const guideX = new THREE.Mesh(guideGeomX, guideMat);
  guideX.visible = false;
  const guideGeomY = new THREE.PlaneGeometry(spanXUm + 1.4, heightUm);
  const guideY = new THREE.Mesh(guideGeomY, guideMat);
  guideY.visible = false;
  scene.add(guideX, guideY);
  disposables.push(guideMat, guideGeomX, guideGeomY);
  return { guideX, guideY };
}

export function addSubstrateAndGrid(
  parent: THREE.Object3D,
  scene: THREE.Scene,
  spanXUm: number,
  spanZUm: number,
  zScale: number,
  clipPlanes: THREE.Plane[],
  disposables: Array<{ dispose: () => void }>,
): number {
  const subH = SUBSTRATE_SPEC.thicknessUm * zScale;
  const subGeom = new THREE.BoxGeometry(spanXUm + 1.4, subH, spanZUm + 1.4);
  const subMat = new THREE.MeshStandardMaterial({
    color: SUBSTRATE_SPEC.color,
    metalness: SUBSTRATE_SPEC.metalness,
    roughness: SUBSTRATE_SPEC.roughness,
    clippingPlanes: clipPlanes,
  });
  const subMesh = new THREE.Mesh(subGeom, subMat);
  subMesh.position.set(0, -subH / 2, 0);
  parent.add(subMesh);
  disposables.push(subGeom, subMat);

  const gridSize = Math.ceil(Math.max(spanXUm, spanZUm) + 4);
  const grid = new THREE.GridHelper(
    gridSize,
    Math.min(48, Math.max(12, gridSize * 2)),
    '#2f3b4f',
    '#1c222d',
  );
  grid.position.y = 0.002;
  scene.add(grid);
  disposables.push(grid);
  return subH;
}

export function positionStackCamera(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  center: THREE.Vector3,
  radius: number,
  preset: 'iso' | 'top' | 'front' | 'side' | 'fit',
): void {
  const safeR = Math.max(1.5, radius);
  const fovRad = THREE.MathUtils.degToRad(camera.fov);
  const dist = (safeR / Math.sin(fovRad / 2)) * 1.1;

  camera.near = Math.max(0.1, safeR * 0.005);
  camera.far = safeR * 20;
  camera.updateProjectionMatrix();

  controls.target.copy(center);
  if (preset === 'top') camera.position.set(center.x, center.y + dist * 1.12, center.z + 0.001);
  else if (preset === 'front')
    camera.position.set(center.x, center.y + safeR * 0.12, center.z + dist);
  else if (preset === 'side')
    camera.position.set(center.x + dist, center.y + safeR * 0.12, center.z);
  else camera.position.set(center.x + dist * 0.68, center.y + dist * 0.48, center.z + dist * 0.72);

  controls.minDistance = safeR * 0.05;
  controls.maxDistance = safeR * 6;
  controls.update();
}

export function updateClipPlanes(
  xPct: number,
  yPct: number,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; midY: number },
  planeX: THREE.Plane,
  planeY: THREE.Plane,
  guideX: THREE.Mesh,
  guideY: THREE.Mesh,
): void {
  if (xPct >= 100) {
    planeX.constant = 1e6;
    guideX.visible = false;
  } else {
    const cutX = bounds.minX + ((bounds.maxX - bounds.minX) * xPct) / 100 + 0.02;
    planeX.constant = cutX;
    guideX.position.set(cutX, bounds.midY, 0);
    guideX.visible = true;
  }
  if (yPct >= 100) {
    planeY.constant = 1e6;
    guideY.visible = false;
  } else {
    const cutZ = bounds.minZ + ((bounds.maxZ - bounds.minZ) * yPct) / 100 + 0.02;
    planeY.constant = cutZ;
    guideY.position.set(0, bounds.midY, cutZ);
    guideY.visible = true;
  }
}
