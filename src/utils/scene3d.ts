import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FloorStyle, House, Point2D, Resident, RoomConfiguration, TableItem } from '../types/plan';
import { degToRad, getInitials, getRoomBounds, getRoomPolygon, getTableLocalPolygon } from './geometry';

export type CameraPreset3D = 'isometric' | 'top' | 'human';

let cachedPmrGlb: THREE.Group | null = null;
let pmrGlbPromise: Promise<THREE.Group | null> | null = null;

export function loadPmrGlbTemplate(): Promise<THREE.Group | null> {
  if (cachedPmrGlb) return Promise.resolve(cachedPmrGlb);
  if (pmrGlbPromise) return pmrGlbPromise;
  const loader = new GLTFLoader();
  pmrGlbPromise = new Promise((resolve) => {
    loader.load(
      `${import.meta.env.BASE_URL}models/table-pmr.glb`,
      (gltf) => {
        const root = new THREE.Group();
        const model = gltf.scene;
        model.rotation.x = -Math.PI / 2;
        root.add(model);
        cachedPmrGlb = root;
        resolve(root);
      },
      undefined,
      () => resolve(null),
    );
  });
  return pmrGlbPromise;
}

export function createProceduralFloorTexture(style: FloorStyle, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (style === 'oak') {
    ctx.fillStyle = '#DFC7A7';
    ctx.fillRect(0, 0, 512, 512);
    const plankH = 64;
    for (let y = 0; y < 512; y += plankH) {
      ctx.fillStyle = (y / plankH) % 2 === 0 ? '#D9BF9B' : '#E3CCA9';
      ctx.fillRect(0, y, 512, plankH - 2);
      ctx.fillStyle = '#B89B74';
      ctx.fillRect(0, y + plankH - 2, 512, 2);
      const splitX = ((y * 3) % 380) + 64;
      ctx.fillRect(splitX, y, 2, plankH);
      ctx.strokeStyle = 'rgba(130, 95, 55, 0.08)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 6; g++) {
        ctx.beginPath();
        ctx.moveTo(0, y + 8 + g * 9);
        ctx.bezierCurveTo(170, y + 6 + g * 9, 340, y + 12 + g * 9, 512, y + 8 + g * 9);
        ctx.stroke();
      }
    }
  } else if (style === 'linoleum') {
    ctx.fillStyle = '#E8EEF2';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(148,163,184,0.22)' : 'rgba(255,255,255,0.45)';
      ctx.fillRect((i * 73) % 512, (i * 137) % 512, 3, 3);
    }
  } else {
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, 0, 512, 512);
    const step = 128;
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 4;
    for (let x = 0; x <= 512; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    for (let y = 0; y <= 512; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAniso;
  return tex;
}

function isConvexPolygon(pts: Point2D[]): boolean {
  if (pts.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const c = pts[(i + 2) % pts.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-3) {
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
  }
  return true;
}

function buildWallClippingPlanes(poly: Point2D[]): THREE.Plane[] {
  if (!isConvexPolygon(poly)) {
    // Use bounding box planes for concave polygons so external overhang is cropped
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), -minX / 100),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), maxX / 100),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), -minY / 100),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), maxY / 100),
    ];
  }

  // Compute centroid to ensure each edge plane points inward
  let cx = 0;
  let cz = 0;
  for (const p of poly) {
    cx += p.x / 100;
    cz += p.y / 100;
  }
  cx /= poly.length;
  cz /= poly.length;

  const planes: THREE.Plane[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    const x1 = p1.x / 100;
    const z1 = p1.y / 100;
    const x2 = p2.x / 100;
    const z2 = p2.y / 100;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const normal = new THREE.Vector3(-dz / len, 0, dx / len);
    const pt = new THREE.Vector3(x1, 0, z1);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, pt);
    if (plane.distanceToPoint(new THREE.Vector3(cx, 0, cz)) < 0) {
      plane.negate();
    }
    planes.push(plane);
  }
  return planes;
}

function buildProceduralTableMesh(table: TableItem, clippingPlanes: THREE.Plane[]): THREE.Group {
  const g = new THREE.Group();
  const wM = table.width / 100;
  const dM = table.depth / 100;

  const localPts = getTableLocalPolygon(table);
  const shape = new THREE.Shape();
  localPts.forEach((p, idx) => {
    const x = p.x / 100;
    const y = -p.y / 100;
    if (idx === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();

  const topGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  topGeo.rotateX(-Math.PI / 2);

  const topMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(table.color || '#E3D4BC'),
    roughness: 0.48,
    metalness: 0.04,
    clippingPlanes,
  });
  const topMesh = new THREE.Mesh(topGeo, topMat);
  topMesh.position.y = 0.71;
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  g.add(topMesh);

  const legMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.78,
    roughness: 0.28,
    clippingPlanes,
  });
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    clippingPlanes,
  });
  const lx = Math.max(0.18, wM * 0.36);
  const lz = Math.max(0.18, dM * 0.36);

  const legGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.69, 14);
  const plateGeo = new THREE.BoxGeometry(0.1, 0.014, 0.1);
  const padGeo = new THREE.CylinderGeometry(0.028, 0.03, 0.02, 14);

  for (const [px, pz] of [
    [-lx, -lz],
    [lx, -lz],
    [-lx, lz],
    [lx, lz],
  ]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(px, 0.355, pz);
    leg.castShadow = true;
    g.add(leg);

    const plate = new THREE.Mesh(plateGeo, legMat);
    plate.position.set(px, 0.703, pz);
    g.add(plate);

    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(px, 0.01, pz);
    g.add(pad);
  }

  return g;
}

function createResidentBadgeSprite(
  resident: Resident,
  photoRadius = 23,
  onLoaded?: () => void,
  pendingImages?: Promise<void>[],
): { sprite: THREE.Sprite; scaleFactor: number } {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const scaleFactor = Math.max(0.55, Math.min(2.4, photoRadius / 23));

  const draw = (img?: HTMLImageElement) => {
    ctx.clearRect(0, 0, 512, 384);

    // Subtle ground connector stem
    ctx.strokeStyle = resident.color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(256, 330);
    ctx.lineTo(256, 380);
    ctx.stroke();

    const cx = 256;
    const cy = 138;
    const r = 104;

    // Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy + 6, r + 6, 0, Math.PI * 2);
    ctx.fill();

    // White outer ring
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
    ctx.fill();

    // Colored ring
    ctx.fillStyle = resident.color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r - 7, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - (r - 7), cy - (r - 7), (r - 7) * 2, (r - 7) * 2);
      ctx.restore();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 84px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(getInitials(resident.firstName, resident.lastName), cx, cy + 4);
    }

    // Readable Name Banner
    const fullName = `${resident.firstName} ${resident.lastName}`.trim();
    ctx.font = '700 40px "Plus Jakarta Sans", sans-serif';
    const textW = Math.min(440, Math.max(210, ctx.measureText(fullName).width + 48));
    const bx = (512 - textW) / 2;
    const by = 264;
    const bh = 66;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.strokeStyle = resident.color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(bx, by, textW, bh, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fullName.slice(0, 18), 256, by + bh / 2 + 2);

    texture.needsUpdate = true;
  };

  draw();

  if (resident.photo) {
    const p = new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => {
        draw(img);
        onLoaded?.();
        resolve();
      };
      img.onerror = () => resolve();
      img.src = resident.photo!;
    });
    pendingImages?.push(p);
  }

  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.92 * scaleFactor, 0.69 * scaleFactor, 1);
  return { sprite, scaleFactor };
}

function createAnnotationSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.font = '600 32px "DM Sans", sans-serif';
  const w = Math.min(400, Math.max(140, ctx.measureText(text).width + 44));
  const x = (420 - w) / 2;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.beginPath();
  ctx.roundRect(x, 16, w, 62, 14);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 24), 210, 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.15, 0.26, 1);
  sprite.renderOrder = 20;
  return sprite;
}

export interface BuildSceneResult {
  interactiveMeshes: { mesh: THREE.Object3D; tableId: string }[];
  pendingImages: Promise<void>[];
}

export function populateRoomScene3D(params: {
  dynamicRoot: THREE.Group;
  house: House;
  config: RoomConfiguration;
  residents: Resident[];
  selectedTableId: string | null;
  pmrGlbTemplate: THREE.Group | null;
  maxAniso: number;
  showAnnotations: boolean;
  showResidentBadges: boolean;
  onTextureUpdated?: () => void;
}): BuildSceneResult {
  const {
    dynamicRoot,
    house,
    config,
    residents,
    selectedTableId,
    pmrGlbTemplate,
    maxAniso,
    showAnnotations,
    showResidentBadges,
    onTextureUpdated,
  } = params;

  while (dynamicRoot.children.length > 0) {
    dynamicRoot.remove(dynamicRoot.children[0]);
  }

  const interactiveMeshes: { mesh: THREE.Object3D; tableId: string }[] = [];
  const pendingImages: Promise<void>[] = [];
  const residentsById = new Map(residents.map((r) => [r.id, r]));
  const poly = getRoomPolygon(house.room);
  const clippingPlanes = buildWallClippingPlanes(poly);

  // 1. Floor
  const floorShape = new THREE.Shape();
  poly.forEach((p, idx) => {
    const x = p.x / 100;
    const y = -p.y / 100;
    if (idx === 0) floorShape.moveTo(x, y);
    else floorShape.lineTo(x, y);
  });
  floorShape.closePath();

  const floorGeo = new THREE.ShapeGeometry(floorShape);
  floorGeo.rotateX(-Math.PI / 2);
  const floorTex = createProceduralFloorTexture(house.room.floorStyle, maxAniso);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.02 });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = 0;
  floorMesh.receiveShadow = true;
  dynamicRoot.add(floorMesh);

  // 2. Perimeter Walls
  const wallH = 2.55;
  const wallThick = (house.room.wallThickness || 18) / 100;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85, metalness: 0.02 });

  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    const x1 = p1.x / 100;
    const z1 = p1.y / 100;
    const x2 = p2.x / 100;
    const z2 = p2.y / 100;
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.05) continue;

    const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(len, wallH, wallThick), wallMat);
    wallMesh.position.set((x1 + x2) / 2, wallH / 2, (z1 + z2) / 2);
    wallMesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    dynamicRoot.add(wallMesh);
  }

  // 3. Fixed Architectural Elements (with wall clipping + simple annotations)
  for (const el of config.fixedElements) {
    const w = el.width / 100;
    const d = el.depth / 100;
    const x = el.x / 100;
    const z = el.y / 100;
    const rotY = -degToRad(el.rotation);

    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    let labelY = 1.65;

    if (el.type === 'pillar') {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, wallH, d),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7, clippingPlanes }),
      );
      m.position.y = wallH / 2;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      labelY = 2.75;
    } else if (el.type === 'wall') {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, 2.2, d),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85, clippingPlanes }),
      );
      m.position.y = 1.1;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      labelY = 2.4;
    } else if (el.type === 'door') {
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
      const leafMat = new THREE.MeshStandardMaterial({ color: 0xd8b98d, roughness: 0.6, clippingPlanes });
      const doorH = 2.08;
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, d + 0.04), frameMat);
      postL.position.set(-w / 2, doorH / 2, 0);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, d + 0.04), frameMat);
      postR.position.set(w / 2, doorH / 2, 0);
      const header = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.08, d + 0.04), frameMat);
      header.position.set(0, doorH, 0);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, doorH - 0.04, 0.045), leafMat);
      leaf.position.set(-w / 2 + 0.04, doorH / 2, w * 0.45 * (el.flipSwing ? -1 : 1));
      leaf.rotation.y = (Math.PI / 3) * (el.flipSwing ? -1 : 1);
      leaf.castShadow = true;
      group.add(postL, postR, header, leaf);
      labelY = 2.35;
    } else if (el.type === 'window' || el.type === 'bay_window') {
      const winH = el.type === 'bay_window' ? 2.15 : 1.25;
      const sillY = el.type === 'bay_window' ? 0.05 : 0.9;
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.35 });
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.42,
        roughness: 0.1,
        metalness: 0.1,
      });
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, winH, d + 0.04), frameMat);
      frame.position.y = sillY + winH / 2;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, winH - 0.08, 0.02), glassMat);
      glass.position.y = sillY + winH / 2;
      group.add(frame, glass);
      labelY = sillY + winH + 0.25;
    } else if (el.type === 'radiator') {
      const rad = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.65, d),
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.2, clippingPlanes }),
      );
      rad.position.y = 0.42;
      rad.castShadow = true;
      group.add(rad);
      labelY = 1.05;
    } else if (el.type === 'kitchen_zone') {
      const zone = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.015, d),
        new THREE.MeshStandardMaterial({
          color: 0xdbeafe,
          roughness: 0.85,
          transparent: true,
          opacity: 0.5,
          clippingPlanes,
        }),
      );
      zone.position.y = 0.012;
      zone.receiveShadow = true;
      group.add(zone);
      labelY = 0.65;
    } else if (el.type === 'counter' || el.type === 'fixed_furniture') {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.86, d),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, clippingPlanes }),
      );
      base.position.y = 0.43;
      base.castShadow = true;
      base.receiveShadow = true;
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.03, 0.04, d + 0.03),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.15, clippingPlanes }),
      );
      top.position.y = 0.88;
      top.castShadow = true;
      group.add(base, top);
      labelY = 1.25;
    } else if (el.type === 'sink') {
      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.86, d),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6, clippingPlanes }),
      );
      cab.position.y = 0.43;
      cab.castShadow = true;
      const basin = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.72, 0.06, d * 0.68),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22, clippingPlanes }),
      );
      basin.position.y = 0.87;
      const faucet = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, 0.22, 10),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.15, clippingPlanes }),
      );
      faucet.position.set(0, 0.98, -d * 0.28);
      group.add(cab, basin, faucet);
      labelY = 1.35;
    }

    if (showAnnotations && el.label) {
      const anno = createAnnotationSprite(el.label);
      anno.position.set(0, labelY, 0);
      group.add(anno);
    }

    dynamicRoot.add(group);
  }

  // 4. Tables + Resident Photo/Name Badges (NO chairs or wheelchairs!)
  for (const table of config.tables) {
    const tableGroup = new THREE.Group();
    tableGroup.position.set(table.x / 100, 0, table.y / 100);
    tableGroup.rotation.y = -degToRad(table.rotation);

    let bodyMesh: THREE.Group;
    if (table.shape === 'pmr' && pmrGlbTemplate) {
      bodyMesh = pmrGlbTemplate.clone();
      bodyMesh.scale.set(table.width / 194.7, 1, table.depth / 121.2);
      bodyMesh.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          if (mesh.name.toLowerCase().includes('tabletop')) {
            mesh.material = new THREE.MeshStandardMaterial({
              color: new THREE.Color(table.color || '#E3D4BC'),
              roughness: 0.45,
              metalness: 0.04,
              clippingPlanes,
            });
          } else if (mesh.material) {
            const clonedMat = (mesh.material as THREE.Material).clone();
            clonedMat.clippingPlanes = clippingPlanes;
            mesh.material = clonedMat;
          }
        }
      });
    } else {
      bodyMesh = buildProceduralTableMesh(table, clippingPlanes);
    }
    tableGroup.add(bodyMesh);

    if (selectedTableId === table.id) {
      const ringGeo = new THREE.RingGeometry(
        Math.max(table.width, table.depth) / 200 + 0.08,
        Math.max(table.width, table.depth) / 200 + 0.14,
        40,
      );
      ringGeo.rotateX(-Math.PI / 2);
      const ringMesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0x0f766e, side: THREE.DoubleSide, clippingPlanes }),
      );
      ringMesh.position.y = 0.015;
      tableGroup.add(ringMesh);
    }

    // Resident photo + name sprites at seats (no chairs/wheelchairs!)
    for (const seat of table.seats) {
      const res = seat.residentId ? residentsById.get(seat.residentId) : undefined;
      const sx = seat.x / 100;
      const sz = seat.y / 100;

      if (res && showResidentBadges) {
        // Subtle floor marker ring
        const dotGeo = new THREE.CircleGeometry(0.16, 24);
        dotGeo.rotateX(-Math.PI / 2);
        const dotMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(res.color),
          transparent: true,
          opacity: 0.28,
          clippingPlanes,
        });
        const dot = new THREE.Mesh(dotGeo, dotMat);
        dot.position.set(sx, 0.015, sz);
        tableGroup.add(dot);

        const effectiveRadius = seat.photoRadius ?? config.photoRadius ?? 23;
        const { sprite: badge, scaleFactor } = createResidentBadgeSprite(
          res,
          effectiveRadius,
          onTextureUpdated,
          pendingImages,
        );
        badge.position.set(sx, 0.735 + (0.69 * scaleFactor) / 2, sz);
        tableGroup.add(badge);
      } else {
        // Minimal free spot ring on the floor
        const freeGeo = new THREE.RingGeometry(0.12, 0.15, 24);
        freeGeo.rotateX(-Math.PI / 2);
        const freeMat = new THREE.MeshBasicMaterial({
          color: seat.type === 'wheelchair' ? 0xd97706 : 0x94a3b8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.45,
          clippingPlanes,
        });
        const ring = new THREE.Mesh(freeGeo, freeMat);
        ring.position.set(sx, 0.015, sz);
        tableGroup.add(ring);
      }
    }

    dynamicRoot.add(tableGroup);
    interactiveMeshes.push({ mesh: bodyMesh, tableId: table.id });
  }

  return { interactiveMeshes, pendingImages };
}

export function computePresetCamera(house: House, preset: CameraPreset3D): { pos: THREE.Vector3; target: THREE.Vector3 } {
  const bounds = getRoomBounds(house.room);
  const cx = (bounds.minX + bounds.maxX) / 200;
  const cz = (bounds.minY + bounds.maxY) / 200;
  const span = Math.max(bounds.width, bounds.depth) / 100;

  if (preset === 'top') {
    return {
      target: new THREE.Vector3(cx, 0, cz),
      pos: new THREE.Vector3(cx, span * 1.25, cz + 0.05),
    };
  }
  if (preset === 'human') {
    return {
      target: new THREE.Vector3(cx, 0.85, cz),
      pos: new THREE.Vector3(cx - span * 0.34, 1.65, cz + span * 0.42),
    };
  }
  return {
    target: new THREE.Vector3(cx, 0.65, cz),
    pos: new THREE.Vector3(cx + span * 0.72, span * 0.78, cz + span * 0.82),
  };
}

/**
 * Offscreen 3D high-res snapshot generator so 3D views (with resident photos, names & annotations)
 * can be exported anytime from any tab.
 */
export async function capture3DSnapshot(
  house: House,
  config: RoomConfiguration,
  residents: Resident[],
  preset: CameraPreset3D,
  options: { showAnnotations: boolean; showResidentBadges: boolean; width?: number; height?: number },
): Promise<string> {
  const w = options.width ?? 1920;
  const h = options.height ?? 1080;

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.localClippingEnabled = true;
  renderer.setSize(w, h, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1f5f9);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xe0f2fe, 0xd6cfc2, 0.75);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.5);
  keyLight.position.set(10, 14, 9);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
  rimLight.position.set(-9, 8, -9);
  scene.add(rimLight);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.95, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.025;
  scene.add(ground);

  const dynamicRoot = new THREE.Group();
  scene.add(dynamicRoot);

  const pmrGlbTemplate = await loadPmrGlbTemplate();
  const { pendingImages } = populateRoomScene3D({
    dynamicRoot,
    house,
    config,
    residents,
    selectedTableId: null,
    pmrGlbTemplate,
    maxAniso: renderer.capabilities.getMaxAnisotropy(),
    showAnnotations: options.showAnnotations,
    showResidentBadges: options.showResidentBadges,
  });

  if (pendingImages.length > 0) {
    await Promise.all(pendingImages);
  }

  const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 120);
  const cam = computePresetCamera(house, preset);
  camera.position.copy(cam.pos);
  camera.lookAt(cam.target);
  camera.updateMatrixWorld();

  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  renderer.dispose();
  return dataUrl;
}
