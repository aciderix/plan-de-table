import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  MessageSquare,
  Minus,
  Plus,
  RotateCw,
  Tag,
  Users,
} from 'lucide-react';
import { House, Resident, RoomConfiguration, TableItem } from '../types/plan';
import {
  CameraPreset3D,
  computePresetCamera,
  loadPmrGlbTemplate,
  populateRoomScene3D,
} from '../utils/scene3d';

export type { CameraPreset3D };

interface View3DProps {
  house: House;
  config: RoomConfiguration;
  residents: Resident[];
  selectedTableId: string | null;
  onSelectTable: (tableId: string | null) => void;
  onUpdateTable: (tableId: string, updater: (t: TableItem) => TableItem) => void;
  onUpdatePhotoRadius: (radius: number) => void;
  onExportPngReady?: (captureFn: (preset?: CameraPreset3D) => string | null) => void;
}

export function View3D({
  house,
  config,
  residents,
  selectedTableId,
  onSelectTable,
  onUpdateTable,
  onUpdatePhotoRadius,
  onExportPngReady,
}: View3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [preset, setPreset] = useState<CameraPreset3D>('isometric');
  const [showLabels, setShowLabels] = useState(true);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [showResidentBadges, setShowResidentBadges] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const propsRef = useRef({
    house,
    config,
    residents,
    selectedTableId,
    showAnnotations,
    showResidentBadges,
    onSelectTable,
  });
  propsRef.current = {
    house,
    config,
    residents,
    selectedTableId,
    showAnnotations,
    showResidentBadges,
    onSelectTable,
  };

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
    renderer.localClippingEnabled = true;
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

    let pmrGlbTemplate: THREE.Group | null = null;
    const targetCamPos = new THREE.Vector3();
    const targetCtrlTarget = new THREE.Vector3();
    let camTransitionActive = false;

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

    const applyPreset = (p: CameraPreset3D, immediate = false) => {
      const cam = computePresetCamera(propsRef.current.house, p);
      targetCamPos.copy(cam.pos);
      targetCtrlTarget.copy(cam.target);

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

    controls.addEventListener('start', () => {
      camTransitionActive = false;
    });
    controls.addEventListener('change', requestRender);

    let interactiveMeshes: { mesh: THREE.Object3D; tableId: string }[] = [];

    const rebuildScene = () => {
      const cur = propsRef.current;
      const res = populateRoomScene3D({
        dynamicRoot,
        house: cur.house,
        config: cur.config,
        residents: cur.residents,
        selectedTableId: cur.selectedTableId,
        pmrGlbTemplate,
        maxAniso: renderer.capabilities.getMaxAnisotropy(),
        showAnnotations: cur.showAnnotations,
        showResidentBadges: cur.showResidentBadges,
        onTextureUpdated: requestRender,
      });
      interactiveMeshes = res.interactiveMeshes;
      requestRender();
    };

    loadPmrGlbTemplate().then((tpl) => {
      if (tpl) {
        pmrGlbTemplate = tpl;
        rebuildScene();
      }
    });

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
  }, [house, config, residents, selectedTableId, showAnnotations, showResidentBadges]);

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
          {config.name} · {config.tables.length} tables
        </div>
      </div>

      {/* Selected Table Overlay */}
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
                  <span className="text-slate-500">Place {idx + 1}</span>
                  <span className={r ? 'font-semibold text-slate-800' : 'text-slate-400'}>
                    {r ? `${r.firstName} ${r.lastName}` : 'Libre'}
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
              Perspective
            </button>
          </div>

          <div className="w-px h-6 bg-slate-200" />

          <button
            type="button"
            onClick={() => setShowResidentBadges((s) => !s)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              showResidentBadges ? 'bg-teal-50 border-teal-200 text-teal-800' : 'border-slate-200 text-slate-600'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Photos & noms
          </button>

          {showResidentBadges && (
            <div
              className="flex items-center gap-1 px-1.5 py-1 rounded-lg bg-slate-50 border border-slate-200"
              title="Taille du cercle photo des résidents"
            >
              <button
                type="button"
                onClick={() => onUpdatePhotoRadius(Math.max(12, (config.photoRadius ?? 23) - 2))}
                className="p-1 rounded hover:bg-slate-200/70 text-slate-700"
                title="Réduire la taille des photos"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="text-[11px] font-mono-nums font-semibold text-slate-700 w-6 text-center">
                {config.photoRadius ?? 23}
              </span>
              <button
                type="button"
                onClick={() => onUpdatePhotoRadius(Math.min(48, (config.photoRadius ?? 23) + 2))}
                className="p-1 rounded hover:bg-slate-200/70 text-slate-700"
                title="Agrandir la taille des photos"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowAnnotations((s) => !s)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              showAnnotations ? 'bg-teal-50 border-teal-200 text-teal-800' : 'border-slate-200 text-slate-600'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Annotations
          </button>

          <button
            type="button"
            onClick={() => setShowLabels((s) => !s)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              showLabels ? 'bg-teal-50 border-teal-200 text-teal-800' : 'border-slate-200 text-slate-600'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            Sélection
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
