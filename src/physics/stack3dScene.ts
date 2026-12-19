import * as THREE from 'three';
import {
  flattenCell,
  shapeBoundingBox,
  type LayerId,
  type Library,
  type Rect,
  type Shape,
  type TechFile,
} from '../core';
import {
  addDielectricSlabs,
  addSubstrateAndGrid,
  buildPolygonExtrudeGeom,
  createClipGuides,
  createSelectionBoxMesh,
  createStackThreeContext,
  mergeNonIndexedGeometries,
  pickStackObject,
  positionStackCamera,
  updateClipPlanes,
  type Picked3DShape,
  type StackBucketItem,
} from './stack3dGeom';
import {
  buildMergedEdgePositions,
  buildNetLookup,
  buildPdkProcessStack,
  computeLayerZSpan,
  getLayerPbrMaterialParams,
  resolveContactLowerLayer,
  type Box3DTransform,
  type MaterialVisualMode,
} from './techStack';

export type CameraPreset = 'iso' | 'top' | 'front' | 'side' | 'fit';
export type { Picked3DShape };

export interface Stack3DBuildOptions {
  readonly library: Library;
  readonly tech: TechFile;
  readonly pdkId: string;
  readonly activeCellName: string;
  readonly zScale: number;
  readonly explodeFrac: number;
  readonly materialMode: MaterialVisualMode;
  readonly showDielectric: boolean;
  readonly layerOpacities: Readonly<Partial<Record<LayerId, number>>>;
}

export interface Built3DStackHandle {
  readonly domElement: HTMLCanvasElement;
  readonly isEmpty: boolean;
  readonly shapeCount: number;
  readonly setClipPercents: (xPct: number, yPct: number) => void;
  readonly applyCameraPreset: (preset: CameraPreset) => void;
  readonly pickAtNdc: (ndcX: number, ndcY: number) => Picked3DShape | null;
  readonly highlightPick: (pick: Picked3DShape | null) => void;
  readonly renderFrame: () => void;
  readonly resize: (width: number, height: number) => void;
  readonly dispose: () => void;
}

export function mount3DProcessStack(
  container: HTMLElement,
  opts: Stack3DBuildOptions,
): Built3DStackHandle {
  const { renderer, scene, camera, controls, keyLight, fillLight, envRT } =
    createStackThreeContext(container);

  const planeX = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e6);
  const planeY = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e6);
  const clipPlanes = [planeX, planeY];

  const flattened = flattenCell(opts.library, opts.activeCellName);
  const bbox = flattened.bbox ?? { x1: 0, y1: 0, x2: 2400, y2: 4000 };
  const cxUm = (bbox.x1 + bbox.x2) / 2000;
  const czUm = (bbox.y1 + bbox.y2) / 2000;
  const spanXUm = Math.max(2.0, (bbox.x2 - bbox.x1) / 1000);
  const spanZUm = Math.max(2.0, (bbox.y2 - bbox.y1) / 1000);
  const minX = bbox.x1 / 1000 - cxUm;
  const maxX = bbox.x2 / 1000 - cxUm;
  const minZ = -(bbox.y2 / 1000 - czUm);
  const maxZ = -(bbox.y1 / 1000 - czUm);

  const disposables: Array<{ dispose: () => void }> = [envRT];
  const stackGroup = new THREE.Group();
  scene.add(stackGroup);

  const subH = addSubstrateAndGrid(
    stackGroup,
    scene,
    spanXUm,
    spanZUm,
    opts.zScale,
    clipPlanes,
    disposables,
  );

  const stack = buildPdkProcessStack(opts.pdkId);
  const resolveNet = buildNetLookup(opts.library, opts.activeCellName, opts.tech);
  const polyRects: Rect[] = [];
  for (const fs of flattened.shapes) {
    if (fs.shape.layer === 'poly') polyRects.push(shapeBoundingBox(fs.shape));
  }

  const rectBuckets = new Map<string, StackBucketItem[]>();
  const polyBuckets = new Map<
    LayerId,
    Array<{ shape: Extract<Shape, { kind: 'polygon' }>; id: string; rectDbu: Rect }>
  >();
  let maxTopY = 1.0;

  for (const fs of flattened.shapes) {
    const layerId = fs.shape.layer;
    if (layerId === 'labels' || !opts.tech.layers[layerId].visible) continue;
    const spec = stack[layerId];
    if (!spec) continue;

    const r = shapeBoundingBox(fs.shape);
    const lowerOverride =
      layerId === 'contact' ? resolveContactLowerLayer(r, polyRects) : undefined;
    const span = computeLayerZSpan(spec, stack, opts.zScale, opts.explodeFrac, lowerOverride);
    maxTopY = Math.max(maxTopY, span.zMaxUm);

    if (fs.shape.kind === 'rect') {
      const bucketKey = lowerOverride ? `${layerId}:${lowerOverride}` : layerId;
      const w = Math.max(0.015, (r.x2 - r.x1) / 1000);
      const d = Math.max(0.015, (r.y2 - r.y1) / 1000);
      const cx = (r.x1 + r.x2) / 2000 - cxUm;
      const cz = -((r.y1 + r.y2) / 2000 - czUm);
      const box: Box3DTransform = {
        cx,
        cy: span.zMinUm + span.thicknessUm / 2,
        cz,
        w,
        h: span.thicknessUm,
        d,
      };
      const item: StackBucketItem = {
        shapeId: fs.shape.id,
        layerId,
        layerLabel: spec.label,
        rectDbu: r,
        netName: resolveNet(layerId, r),
        zMinUm: span.zMinUm,
        zMaxUm: span.zMaxUm,
        box,
      };
      const arr = rectBuckets.get(bucketKey);
      if (arr) arr.push(item);
      else rectBuckets.set(bucketKey, [item]);
    } else {
      const arr = polyBuckets.get(layerId);
      if (arr) arr.push({ shape: fs.shape, id: fs.shape.id, rectDbu: r });
      else polyBuckets.set(layerId, [{ shape: fs.shape, id: fs.shape.id, rectDbu: r }]);
    }
  }

  const unitBoxGeom = new THREE.BoxGeometry(1, 1, 1);
  const edgeMat = new THREE.LineBasicMaterial({
    color: '#0c0f14',
    transparent: true,
    opacity: 0.55,
    clippingPlanes: clipPlanes,
  });
  disposables.push(unitBoxGeom, edgeMat);

  const pickables: THREE.Object3D[] = [];
  const instancedMeta = new Map<string, StackBucketItem[]>();
  const polyMeta = new Map<string, Picked3DShape>();
  const dummy = new THREE.Object3D();

  for (const items of rectBuckets.values()) {
    const first = items[0];
    if (!first) continue;
    const pbr = getLayerPbrMaterialParams(
      first.layerId,
      opts.tech,
      opts.materialMode,
      opts.layerOpacities[first.layerId],
    );
    const mat = new THREE.MeshStandardMaterial({
      color: pbr.color,
      metalness: pbr.metalness,
      roughness: pbr.roughness,
      transparent: pbr.transparent,
      opacity: pbr.opacity,
      depthWrite: pbr.depthWrite,
      polygonOffset: pbr.polygonOffset,
      polygonOffsetFactor: pbr.polygonOffset ? 1 : 0,
      polygonOffsetUnits: pbr.polygonOffset ? 1 : 0,
      clippingPlanes: clipPlanes,
      side: THREE.DoubleSide,
    });
    const im = new THREE.InstancedMesh(unitBoxGeom, mat, items.length);
    items.forEach((it, idx) => {
      dummy.position.set(it.box.cx, it.box.cy, it.box.cz);
      dummy.scale.set(it.box.w, it.box.h, it.box.d);
      dummy.updateMatrix();
      im.setMatrixAt(idx, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingBox();
    im.computeBoundingSphere();
    stackGroup.add(im);
    pickables.push(im);
    instancedMeta.set(im.uuid, items);
    disposables.push(im, mat);

    if (first.layerId !== 'nwell' && first.layerId !== 'pwell') {
      const edgePositions = buildMergedEdgePositions(items.map((x) => x.box));
      const edgeGeom = new THREE.BufferGeometry();
      edgeGeom.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
      const lines = new THREE.LineSegments(edgeGeom, edgeMat);
      scene.add(lines);
      disposables.push(edgeGeom);
    }
  }

  for (const [layerId, polyList] of polyBuckets.entries()) {
    const spec = stack[layerId];
    if (!spec) continue;
    const span = computeLayerZSpan(spec, stack, opts.zScale, opts.explodeFrac);
    const geoms = polyList.map((p) =>
      buildPolygonExtrudeGeom(p.shape, cxUm, czUm, span.zMinUm, span.thicknessUm),
    );
    const merged = mergeNonIndexedGeometries(geoms);
    geoms.forEach((g) => {
      g.dispose();
    });
    const pbr = getLayerPbrMaterialParams(
      layerId,
      opts.tech,
      opts.materialMode,
      opts.layerOpacities[layerId],
    );
    const mat = new THREE.MeshStandardMaterial({
      color: pbr.color,
      metalness: pbr.metalness,
      roughness: pbr.roughness,
      transparent: pbr.transparent,
      opacity: pbr.opacity,
      depthWrite: pbr.depthWrite,
      clippingPlanes: clipPlanes,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(merged, mat);
    stackGroup.add(mesh);
    pickables.push(mesh);
    const firstPoly = polyList[0];
    if (firstPoly) {
      polyMeta.set(mesh.uuid, {
        shapeId: firstPoly.id,
        layerId,
        layerLabel: spec.label,
        netName: resolveNet(layerId, firstPoly.rectDbu),
        rectDbu: firstPoly.rectDbu,
        zMinUm: span.zMinUm,
        zMaxUm: span.zMaxUm,
        center3D: {
          cx: 0,
          cy: span.zMinUm + span.thicknessUm / 2,
          cz: 0,
          w: 1,
          h: span.thicknessUm,
          d: 1,
        },
      });
    }
    disposables.push(merged, mat);
  }

  if (opts.showDielectric) {
    addDielectricSlabs(
      scene,
      stack,
      spanXUm,
      spanZUm,
      opts.zScale,
      opts.explodeFrac,
      clipPlanes,
      disposables,
    );
  }

  const { guideX, guideY } = createClipGuides(
    scene,
    spanXUm,
    spanZUm,
    maxTopY + subH + 0.4,
    disposables,
  );

  const selectionBox = createSelectionBoxMesh();
  scene.add(selectionBox.obj);
  disposables.push(selectionBox);

  const box3 = new THREE.Box3().setFromObject(stackGroup);
  const sphere = box3.getBoundingSphere(new THREE.Sphere());
  const center = box3.getCenter(new THREE.Vector3());
  const radius = Math.max(1.5, sphere.radius);
  keyLight.position.set(center.x + radius * 1.4, center.y + radius * 2.2, center.z + radius * 1.2);
  fillLight.position.set(center.x - radius * 1.4, center.y + radius * 0.9, center.z - radius * 1.1);

  const applyCameraPreset = (preset: CameraPreset) => {
    positionStackCamera(camera, controls, center, radius, preset);
  };
  applyCameraPreset('iso');

  const raycaster = new THREE.Raycaster();
  return {
    domElement: renderer.domElement,
    isEmpty: flattened.shapes.length === 0,
    shapeCount: flattened.shapes.length,
    setClipPercents: (xPct, yPct) => {
      updateClipPlanes(
        xPct,
        yPct,
        { minX, maxX, minZ, maxZ, midY: (maxTopY - subH) / 2 },
        planeX,
        planeY,
        guideX,
        guideY,
      );
    },
    applyCameraPreset,
    pickAtNdc: (ndcX, ndcY) =>
      pickStackObject(
        raycaster,
        camera,
        ndcX,
        ndcY,
        pickables,
        planeX,
        planeY,
        instancedMeta,
        polyMeta,
      ),
    highlightPick: (pick) => {
      if (!pick) selectionBox.clear();
      else
        selectionBox.setBox(
          pick.center3D.cx,
          pick.center3D.cy,
          pick.center3D.cz,
          pick.center3D.w,
          pick.center3D.h,
          pick.center3D.d,
        );
    },
    renderFrame: () => {
      controls.update();
      renderer.render(scene, camera);
    },
    resize: (width, height) => {
      const w = Math.max(100, width);
      const h = Math.max(100, height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    },
    dispose: () => {
      controls.dispose();
      disposables.forEach((d) => {
        d.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === container)
        container.removeChild(renderer.domElement);
    },
  };
}
