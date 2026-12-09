import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  RotateCw,
  Tag,
} from 'lucide-react';
import { FloorStyle, House, Resident, RoomConfiguration, TableItem } from '../types/plan';
import { degToRad, getRoomBounds, getRoomPolygon, getTableLocalPolygon } from '../utils/geometry';

export type CameraPreset3D = 'isometric' | 'top' | 'human';

interface View3DProps {
  house: House;
  config: RoomConfiguration;
  residents: Resident[];
  selectedTableId: string | null;
  onSelectTable: (tableId: string | null) => void;
  onUpdateTable: (tableId: string, updater: (t: TableItem) => TableItem) => void;
  onExportPngReady?: (captureFn: (preset?: CameraPreset3D) => string | null) => void;
}

// Reusable math scratchpad outside render loop
const _vec3 = new THREE.Vector3();

function createProceduralFloorTexture(style: FloorStyle, maxAniso: number): THREE.CanvasTexture {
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

function buildChairMesh(occupiedColor?: string): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
  const cushionMat = new THREE.MeshStandardMaterial({
    color: occupiedColor ? new THREE.Color(occupiedColor) : new THREE.Color(0x64748b),
    roughness: 0.72,
    metalness: 0.05,
  });

  // 4 legs
  const legGeo = new THREE.CylinderGeometry(0.016, 0.014, 0.44, 10);
  const offsets = [
    [-0.18, -0.18],
    [0.18, -0.18],
    [-0.18, 0.18],
    [0.18, 0.18],
  ];
  for (const [lx, lz] of offsets) {
    const leg = new THREE.Mesh(legGeo, metalMat);
    leg.position.set(lx, 0.22, lz);
    leg.castShadow = true;
    g.add(leg);
  }

  // Seat cushion
  const seatGeo = new THREE.BoxGeometry(0.42, 0.055, 0.42);
  const seatMesh = new THREE.Mesh(seatGeo, cushionMat);
  seatMesh.position.set(0, 0.46, 0);
  seatMesh.castShadow = true;
  seatMesh.receiveShadow = true;
  g.add(seatMesh);

  // Backrest posts + curved back (at +Z so front faces -Z)
  const postGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.4, 10);
  const postL = new THREE.Mesh(postGeo, metalMat);
  postL.position.set(-0.18, 0.66, 0.19);
  const postR = new THREE.Mesh(postGeo, metalMat);
  postR.position.set(0.18, 0.66, 0.19);
  g.add(postL, postR);

  const backGeo = new THREE.BoxGeometry(0.42, 0.24, 0.045);
  const backMesh = new THREE.Mesh(backGeo, cushionMat);
  backMesh.position.set(0, 0.76, 0.19);
  backMesh.castShadow = true;
  g.add(backMesh);

  return g;
}

function buildWheelchairMesh(occupiedColor?: string): THREE.Group {
  const g = new THREE.Group();
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.05 });
  const fabricMat = new THREE.MeshStandardMaterial({
    color: occupiedColor ? new THREE.Color(occupiedColor) : new THREE.Color(0xd97706),
    roughness: 0.78,
    metalness: 0.05,
  });

  // Main rear wheels (left and right)
  const wheelGeo = new THREE.TorusGeometry(0.28, 0.028, 12, 28);
  const hubGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.04, 12);
  for (const side of [-1, 1]) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(side * 0.29, 0.28, 0.06);
    wheel.castShadow = true;
    g.add(wheel);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.012, 8, 24), chromeMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(side * 0.305, 0.28, 0.06);
    g.add(rim);

    const hub = new THREE.Mesh(hubGeo, chromeMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(side * 0.28, 0.28, 0.06);
    g.add(hub);

    // Front casters
    const caster = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 14), tireMat);
    caster.rotation.z = Math.PI / 2;
    caster.position.set(side * 0.22, 0.08, -0.22);
    g.add(caster);
  }

  // Seat & backrest
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.44), fabricMat);
  seat.position.set(0, 0.48, 0.02);
  seat.castShadow = true;
  g.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.05), fabricMat);
  back.position.set(0, 0.72, 0.22);
  back.castShadow = true;
  g.add(back);

  // Armrests
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.36), tireMat);
    arm.position.set(side * 0.25, 0.68, 0.04);
    g.add(arm);
  }

  // Footrest
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.025, 0.14), chromeMat);
  foot.position.set(0, 0.14, -0.28);
  g.add(foot);

  return g;
}

function buildProceduralTableMesh(table: TableItem): THREE.Group {
  const g = new THREE.Group();
  const wM = table.width / 100;
  const dM = table.depth / 100;

  const localPts = getTableLocalPolygon(table);
  const shape = new THREE.Shape();
  localPts.forEach((p, idx) => {
    const x = p.x / 100;
    const y = -p.y / 100; // Extrude rotated -PI/2 maps shape Y -> -Z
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
  });
  const topMesh = new THREE.Mesh(topGeo, topMat);
  topMesh.position.y = 0.71;
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  g.add(topMesh);

  // 4 steel legs + mounting plates + foot pads
  const legMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.78, roughness: 0.28 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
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

export function View3D({
  house,
  config,
  residents,
  selectedTableId,
  onSelectTable,
  onUpdateTable,
  onExportPngReady,
}: View3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [preset, setPreset] = useState<CameraPreset3D>('isometric');
  const [showLabels, setShowLabels] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const propsRef = useRef({ house, config, residents, selectedTableId, showLabels, onSelectTable });
  propsRef.current = { house, config, residents, selectedTableId, showLabels, onSelectTable };

  const sceneApiRef = useRef<{
    rebuildScene: () => void;
    applyPreset: (p: CameraPreset3D, immediate?: boolean) => void;
    capturePng: (p?: CameraPreset3D) => string | null;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', handleLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f5f9);
    scene.fog = new THREE.FogExp2(0xf1f5f9, 0.018);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 120);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 2;
    controls.maxDistance = 32;

    // 3-point warm/cool studio light rig
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0xd6cfc2, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.5);
    keyLight.position.set(10, 14, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
    rimLight.position.set(-9, 8, -9);
    scene.add(rimLight);

    // Infinite subtle architectural ground plane
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.95, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.025;
    ground.receiveShadow = true;
    scene.add(ground);

    const dynamicRoot = new THREE.Group();
    scene.add(dynamicRoot);

    // Cache GLB template of the real PMR table
    let pmrGlbTemplate: THREE.Group | null = null;
    const gltfLoader = new GLTFLoader();

    // Camera transition state
    const targetCamPos = new THREE.Vector3();
    const targetCtrlTarget = new THREE.Vector3();
    let camTransitionActive = false;

    const applyPreset = (p: CameraPreset3D, immediate = false) => {
      const bounds = getRoomBounds(propsRef.current.house.room);
      const cx = (bounds.minX + bounds.maxX) / 200;
      const cz = (bounds.minY + bounds.maxY) / 200;
      const span = Math.max(bounds.width, bounds.depth) / 100;

      targetCtrlTarget.set(cx, 0.65, cz);
      if (p === 'isometric') {
        targetCamPos.set(cx + span * 0.72, span * 0.78, cz + span * 0.82);
      } else if (p === 'top') {
        targetCtrlTarget.set(cx, 0, cz);
        targetCamPos.set(cx, span * 1.25, cz + 0.05);
      } else {
        targetCamPos.set(cx - span * 0.32, 1.65, cz + span * 0.42);
      }

      if (immediate) {
        camera.position.copy(targetCamPos);
        controls.target.copy(targetCtrlTarget);
        controls.update();
        camTransitionActive = false;
        requestRender();
      } else {
        camTransitionActive = true;
        requestRender();
      }
    };

    // Coalesced on-demand rendering + software WebGL pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const delta = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        if (camTransitionActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, 7, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, 7, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, 7, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, targetCtrlTarget.x, 7, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, targetCtrlTarget.y, 7, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, targetCtrlTarget.z, 7, delta);
          if (
            camera.position.distanceTo(targetCamPos) < 0.03 &&
            controls.target.distanceTo(targetCtrlTarget) < 0.03
          ) {
            camTransitionActive = false;
          } else {
            renderDirty = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('start', () => {
      camTransitionActive = false;
    });
    controls.addEventListener('change', requestRender);

    const interactiveMeshes: { mesh: THREE.Object3D; tableId: string }[] = [];

    const rebuildScene = () => {
      // Clear dynamicRoot safely
      while (dynamicRoot.children.length > 0) {
        const child = dynamicRoot.children[0];
        dynamicRoot.remove(child);
      }
      interactiveMeshes.length = 0;

      const { house: curHouse, config: curConfig, residents: curResidents, selectedTableId: curSelId } = propsRef.current;
      const residentsById = new Map(curResidents.map((r) => [r.id, r]));
      const poly = getRoomPolygon(curHouse.room);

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
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const floorTex = createProceduralFloorTexture(curHouse.room.floorStyle, maxAniso);
      const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.02 });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.position.y = 0;
      floorMesh.receiveShadow = true;
      dynamicRoot.add(floorMesh);

      // 2. Perimeter Walls
      const wallH = 2.55;
      const wallThick = (curHouse.room.wallThickness || 18) / 100;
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

      // 3. Fixed Architectural Elements
      for (const el of curConfig.fixedElements) {
        const w = el.width / 100;
        const d = el.depth / 100;
        const x = el.x / 100;
        const z = el.y / 100;
        const rotY = -degToRad(el.rotation);

        const group = new THREE.Group();
        group.position.set(x, 0, z);
        group.rotation.y = rotY;

        if (el.type === 'pillar') {
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(w, wallH, d),
            new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 }),
          );
          m.position.y = wallH / 2;
          m.castShadow = true;
          m.receiveShadow = true;
          group.add(m);
        } else if (el.type === 'wall') {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d), wallMat);
          m.position.y = 1.1;
          m.castShadow = true;
          m.receiveShadow = true;
          group.add(m);
        } else if (el.type === 'door') {
          const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
          const leafMat = new THREE.MeshStandardMaterial({ color: 0xd8b98d, roughness: 0.6 });
          const doorH = 2.08;
          const postL = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, d + 0.04), frameMat);
          postL.position.set(-w / 2, doorH / 2, 0);
          const postR = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, d + 0.04), frameMat);
          postR.position.set(w / 2, doorH / 2, 0);
          const header = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.08, d + 0.04), frameMat);
          header.position.set(0, doorH, 0);
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, doorH - 0.04, 0.045), leafMat);
          leaf.position.set(-w / 2 + 0.04, doorH / 2, (w * 0.45) * (el.flipSwing ? -1 : 1));
          leaf.rotation.y = (Math.PI / 3) * (el.flipSwing ? -1 : 1);
          leaf.castShadow = true;
          group.add(postL, postR, header, leaf);
        } else if (el.type === 'window' || el.type === 'bay_window') {
          const winH = el.type === 'bay_window' ? 2.15 : 1.25;
          const sillY = el.type === 'bay_window' ? 0.05 : 0.9;
          const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.35 });
          const glassMat = new THREE.MeshPhysicalMaterial({
            color: 0xbae6fd,
            transparent: true,
            opacity: 0.38,
            roughness: 0.1,
            metalness: 0.1,
          });
          const frame = new THREE.Mesh(new THREE.BoxGeometry(w, winH, d + 0.04), frameMat);
          frame.position.y = sillY + winH / 2;
          const glass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, winH - 0.08, 0.02), glassMat);
          glass.position.y = sillY + winH / 2;
          group.add(frame, glass);
        } else if (el.type === 'radiator') {
          const rad = new THREE.Mesh(
            new THREE.BoxGeometry(w, 0.65, d),
            new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.2 }),
          );
          rad.position.y = 0.42;
          rad.castShadow = true;
          group.add(rad);
        } else if (el.type === 'kitchen_zone') {
          const zone = new THREE.Mesh(
            new THREE.BoxGeometry(w, 0.015, d),
            new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.85, transparent: true, opacity: 0.5 }),
          );
          zone.position.y = 0.012;
          zone.receiveShadow = true;
          group.add(zone);
        } else if (el.type === 'counter' || el.type === 'fixed_furniture') {
          const base = new THREE.Mesh(
            new THREE.BoxGeometry(w, 0.86, d),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 }),
          );
          base.position.y = 0.43;
          base.castShadow = true;
          base.receiveShadow = true;
          const top = new THREE.Mesh(
            new THREE.BoxGeometry(w + 0.03, 0.04, d + 0.03),
            new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.15 }),
          );
          top.position.y = 0.88;
          top.castShadow = true;
          group.add(base, top);
        } else if (el.type === 'sink') {
          const cab = new THREE.Mesh(
            new THREE.BoxGeometry(w, 0.86, d),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 }),
          );
          cab.position.y = 0.43;
          cab.castShadow = true;
          const basin = new THREE.Mesh(
            new THREE.BoxGeometry(w * 0.72, 0.06, d * 0.68),
            new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 }),
          );
          basin.position.y = 0.87;
          const faucet = new THREE.Mesh(
            new THREE.CylinderGeometry(0.015, 0.015, 0.22, 10),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.15 }),
          );
          faucet.position.set(0, 0.98, -d * 0.28);
          group.add(cab, basin, faucet);
        }

        dynamicRoot.add(group);
      }

      // 4. Tables + Seats
      for (const table of curConfig.tables) {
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
                });
              }
            }
          });
        } else {
          bodyMesh = buildProceduralTableMesh(table);
        }
        tableGroup.add(bodyMesh);

        // Selection ring on floor when selected
        if (curSelId === table.id) {
          const ringGeo = new THREE.RingGeometry(
            Math.max(table.width, table.depth) / 200 + 0.08,
            Math.max(table.width, table.depth) / 200 + 0.14,
            40,
          );
          ringGeo.rotateX(-Math.PI / 2);
          const ringMesh = new THREE.Mesh(
            ringGeo,
            new THREE.MeshBasicMaterial({ color: 0x0f766e, side: THREE.DoubleSide }),
          );
          ringMesh.position.y = 0.015;
          tableGroup.add(ringMesh);
        }

        // Seats attached inside tableGroup so they follow table position & rotation
        for (const seat of table.seats) {
          const res = seat.residentId ? residentsById.get(seat.residentId) : undefined;
          const seatObj = seat.type === 'wheelchair' ? buildWheelchairMesh(res?.color) : buildChairMesh(res?.color);
          seatObj.position.set(seat.x / 100, 0, seat.y / 100);
          seatObj.rotation.y = -degToRad(seat.angle);
          tableGroup.add(seatObj);
        }

        dynamicRoot.add(tableGroup);
        interactiveMeshes.push({ mesh: bodyMesh, tableId: table.id });
      }

      requestRender();
    };

    // Load real table pmr 3d.glb once
    gltfLoader.load(
      '/models/table-pmr.glb',
      (gltf) => {
        const root = new THREE.Group();
        const model = gltf.scene;
        // GLB has Z up -> rotate -90 deg on X so Z becomes Y up and -Y becomes +Z matching 2D!
        model.rotation.x = -Math.PI / 2;
        root.add(model);
        pmrGlbTemplate = root;
        rebuildScene();
      },
      undefined,
      () => {
        // Fallback procedural contour already renders seamlessly
      },
    );

    // Raycast click to select table in 3D
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downPt = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      downPt = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      for (const item of interactiveMeshes) {
        const hits = raycaster.intersectObject(item.mesh, true);
        if (hits.length > 0) {
          propsRef.current.onSelectTable(item.tableId);
          return;
        }
      }
      propsRef.current.onSelectTable(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const resizeObs = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObs.observe(container);

    const capturePng = (p?: CameraPreset3D): string | null => {
      if (p) applyPreset(p, true);
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    };

    sceneApiRef.current = { rebuildScene, applyPreset, capturePng };
    rebuildScene();
    applyPreset('isometric', true);
    if (!isSoftwareGl) renderer.compile(scene, camera);
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleRestored);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    sceneApiRef.current?.rebuildScene();
  }, [house, config, residents, selectedTableId]);

  useEffect(() => {
    if (onExportPngReady && sceneApiRef.current) {
      onExportPngReady((p) => sceneApiRef.current?.capturePng(p) ?? null);
    }
  }, [onExportPngReady]);

  const selectPreset = (p: CameraPreset3D) => {
    setPreset(p);
    sceneApiRef.current?.applyPreset(p, false);
  };

  const handleDownload3DPng = () => {
    const dataUrl = sceneApiRef.current?.capturePng();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `planrepas-3d-${house.name.toLowerCase().replace(/\s+/g, '-')}.png`;
    a.click();
  };

  const selectedTable = selectedTableId ? config.tables.find((t) => t.id === selectedTableId) : null;
  const residentsById = new Map(residents.map((r) => [r.id, r]));

  return (
    <div className="relative flex-1 h-full bg-slate-100 overflow-hidden">
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full" />

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100 text-slate-700 text-sm">
          Contexte WebGL interrompu — restauration en cours...
        </div>
      )}

      {/* Minimal Top-Left Info Badge */}
      <div className="absolute top-4 left-4 z-10 pointer-events-none bg-white/95 border border-slate-200 rounded-lg px-3.5 py-2 shadow-xs">
        <div className="text-xs font-bold text-slate-900">{house.name}</div>
        <div className="text-[11px] text-slate-500">
          {config.name} · {config.tables.length} tables · Modèle GLB PMR intégré
        </div>
      </div>

      {/* Optional Resident Occupancy Summary Overlay (top-right, compact) */}
      {showLabels && selectedTable && (
        <div className="absolute top-4 right-4 z-10 bg-white/95 border border-slate-200 rounded-xl p-3.5 shadow-sm w-64 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">{selectedTable.name}</span>
            <span className="text-[11px] font-mono-nums text-slate-500">
              {selectedTable.width}×{selectedTable.depth} cm
            </span>
          </div>
          <div className="flex items-center justify-center gap-1 pt-1">
            <button
              type="button"
              onClick={() => onUpdateTable(selectedTable.id, (t) => ({ ...t, x: t.x - 20 }))}
              className="p-1.5 rounded border border-slate-200 hover:bg-slate-50"
              title="Déplacer à gauche"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateTable(selectedTable.id, (t) => ({ ...t, y: t.y - 20 }))}
              className="p-1.5 rounded border border-slate-200 hover:bg-slate-50"
              title="Déplacer vers le haut"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateTable(selectedTable.id, (t) => ({ ...t, y: t.y + 20 }))}
              className="p-1.5 rounded border border-slate-200 hover:bg-slate-50"
              title="Déplacer vers le bas"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateTable(selectedTable.id, (t) => ({ ...t, x: t.x + 20 }))}
              className="p-1.5 rounded border border-slate-200 hover:bg-slate-50"
              title="Déplacer à droite"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateTable(selectedTable.id, (t) => ({ ...t, rotation: (t.rotation + 15) % 360 }))}
              className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 ml-1"
              title="Pivoter +15°"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="border-t border-slate-100 pt-2 space-y-1 max-h-32 overflow-y-auto">
            {selectedTable.seats.map((s, idx) => {
              const r = s.residentId ? residentsById.get(s.residentId) : null;
              return (
                <div key={s.id} className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">
                    Place {idx + 1} ({s.type === 'wheelchair' ? 'PMR' : 'Chaise'})
                  </span>
                  <span className={r ? 'font-semibold text-slate-800' : 'text-slate-400'}>
                    {r ? `${r.firstName} ${r.lastName.charAt(0)}.` : 'Libre'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-20 transition-transform duration-200 ${
          dockCollapsed ? 'translate-y-[calc(100%+8px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="px-3 py-1 bg-white border border-slate-200 rounded-full shadow-xs text-[11px] font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {dockCollapsed ? 'Afficher contrôles 3D' : 'Masquer contrôles'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-xl shadow-md">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => selectPreset('isometric')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                preset === 'isometric' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Isométrique
            </button>
            <button
              type="button"
              onClick={() => selectPreset('top')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                preset === 'top' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Vue supérieure
            </button>
            <button
              type="button"
              onClick={() => selectPreset('human')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap flex items-center gap-1 ${
                preset === 'human' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Hauteur humaine
            </button>
          </div>

          <div className="w-px h-6 bg-slate-200" />

          <button
            type="button"
            onClick={() => setShowLabels((s) => !s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              showLabels ? 'bg-teal-50 border-teal-200 text-teal-800' : 'border-slate-200 text-slate-600'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            Fiche sélection
          </button>

          <button
            type="button"
            onClick={handleDownload3DPng}
            className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Capture PNG 3D
          </button>
        </div>
      </div>
    </div>
  );
}
