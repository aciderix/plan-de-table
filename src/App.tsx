import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Edit2,
  FolderPlus,
  Layers,
  PanelLeft,
  PanelRight,
  Plus,
  Printer,
  Redo2,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { CompareView } from './components/CompareView';
import { Editor2D } from './components/Editor2D';
import { ExportModal, CustomPrintHeader } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LeftPalette } from './components/LeftPalette';
import { LibraryView } from './components/LibraryView';
import { ResidentsView } from './components/ResidentsView';
import { FixedElementSvg, TableShapeSvg } from './components/TableShapeSvg';
import { View3D } from './components/View3D';
import { createInitialAppState, FIXED_ELEMENT_CATALOG } from './data/defaults';
import { PMR_NORMALIZED_POINTS, PMR_TABLE_DEFAULT_DEPTH, PMR_TABLE_DEFAULT_WIDTH } from './data/pmrGeometry';
import {
  AppDataState,
  AppViewMode,
  CustomTableTemplate,
  FixedElement,
  FixedElementType,
  House,
  Point2D,
  Resident,
  RoomConfiguration,
  Seat,
  SeatType,
  SelectionItem,
  TableItem,
  TableShapeType,
} from './types/plan';
import { buildDefaultSeatsForShape, getRoomBounds, getRoomPolygon, uid } from './utils/geometry';
import { exportBackupJson, loadAppState, saveAppState, validateBackupPayload } from './utils/storage';

export function App() {
  const [state, setState] = useState<AppDataState>(() => createInitialAppState());
  const [hydrated, setHydrated] = useState(false);
  const [viewMode, setViewMode] = useState<AppViewMode>('editor2d');
  const [selection, setSelection] = useState<SelectionItem[]>([]);
  const [editRoomShape, setEditRoomShape] = useState(false);
  const [draggingResidentId, setDraggingResidentId] = useState<string | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showLeftDrawer, setShowLeftDrawer] = useState(true);
  const [showRightDrawer, setShowRightDrawer] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string>('Stockage local actif');

  // Inline modal states for creating/renaming houses & configs without window.prompt
  const [houseModal, setHouseModal] = useState<{
    mode: 'create' | 'rename' | 'batch';
    name: string;
    batchNames: string;
    width: number;
    depth: number;
  } | null>(null);
  const [configModal, setConfigModal] = useState<{ mode: 'create' | 'rename'; name: string } | null>(null);
  const [customHeader, setCustomHeader] = useState<CustomPrintHeader>({
    enabled: true,
    title: '',
    subtitle: '',
  });

  // Undo / Redo stacks for configuration edits
  const [undoStack, setUndoStack] = useState<RoomConfiguration[]>([]);
  const [redoStack, setRedoStack] = useState<RoomConfiguration[]>([]);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  // Load persisted IndexedDB / localStorage data on mount
  useEffect(() => {
    let alive = true;
    loadAppState().then((loaded) => {
      if (!alive) return;
      if (loaded && loaded.houses.length > 0) {
        setState(loaded);
      }
      setHydrated(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Auto-save whenever state changes after hydration
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      saveAppState(state).then(() => {
        setStatusMessage('Enregistré localement');
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [state, hydrated]);

  const activeHouse = useMemo(
    () => state.houses.find((h) => h.id === state.activeHouseId) || state.houses[0],
    [state.houses, state.activeHouseId],
  );

  const houseConfigs = useMemo(
    () => state.configurations.filter((c) => c.houseId === activeHouse.id),
    [state.configurations, activeHouse.id],
  );

  const activeConfig = useMemo(
    () => houseConfigs.find((c) => c.id === activeHouse.activeConfigId) || houseConfigs[0],
    [houseConfigs, activeHouse.activeConfigId],
  );

  const houseResidents = useMemo(
    () => state.residents.filter((r) => r.houseId === activeHouse.id),
    [state.residents, activeHouse.id],
  );

  const assignedResidentIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeConfig) return set;
    for (const t of activeConfig.tables) {
      for (const s of t.seats) {
        if (s.residentId) set.add(s.residentId);
      }
    }
    return set;
  }, [activeConfig]);

  const updateActiveConfig = useCallback(
    (updater: (c: RoomConfiguration) => RoomConfiguration, recordHistory = true) => {
      setState((prev) => {
        const curHouse = prev.houses.find((h) => h.id === prev.activeHouseId) || prev.houses[0];
        const cfgIdx = prev.configurations.findIndex((c) => c.id === curHouse.activeConfigId);
        if (cfgIdx === -1) return prev;
        const current = prev.configurations[cfgIdx];
        if (recordHistory) {
          setUndoStack((u) => [...u.slice(-24), current]);
          setRedoStack([]);
        }
        const updated = updater(current);
        const nextConfigs = [...prev.configurations];
        nextConfigs[cfgIdx] = updated;
        return { ...prev, configurations: nextConfigs };
      });
    },
    [],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0 || !activeConfig) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, activeConfig]);
    setState((prev) => ({
      ...prev,
      configurations: prev.configurations.map((c) => (c.id === previous.id ? previous : c)),
    }));
  }, [undoStack, activeConfig]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0 || !activeConfig) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, activeConfig]);
    setState((prev) => ({
      ...prev,
      configurations: prev.configurations.map((c) => (c.id === next.id ? next : c)),
    }));
  }, [redoStack, activeConfig]);

  const handleUpdateRoom = useCallback((updater: (room: House['room']) => House['room']) => {
    setState((prev) => ({
      ...prev,
      houses: prev.houses.map((h) => (h.id === prev.activeHouseId ? { ...h, room: updater(h.room) } : h)),
    }));
  }, []);

  const handleAddTable = (shape: TableShapeType, template?: CustomTableTemplate) => {
    const bounds = getRoomBounds(activeHouse.room);
    const cx = Math.round((bounds.minX + bounds.maxX) / 2);
    const cy = Math.round((bounds.minY + bounds.maxY) / 2);

    const w =
      template?.defaultWidth ??
      (shape === 'pmr'
        ? PMR_TABLE_DEFAULT_WIDTH
        : shape === 'square'
          ? 90
          : shape === 'round'
            ? 120
            : shape === 'oval'
              ? 190
              : 160);
    const d =
      template?.defaultDepth ??
      (shape === 'pmr'
        ? PMR_TABLE_DEFAULT_DEPTH
        : shape === 'square'
          ? 90
          : shape === 'round'
            ? 120
            : shape === 'oval'
              ? 105
              : 85);

    const seats: Seat[] = template
      ? template.defaultSeats.map((s) => ({ ...s, id: uid('seat'), residentId: null }))
      : buildDefaultSeatsForShape(shape, w, d);

    const newTable: TableItem = {
      id: uid('tbl'),
      name: template?.name || `Table ${(activeConfig?.tables.length || 0) + 1}`,
      shape,
      x: cx,
      y: cy,
      width: w,
      depth: d,
      rotation: 0,
      color: template?.color || '#E3D4BC',
      customPoints: template?.points || (shape === 'pmr' ? PMR_NORMALIZED_POINTS : undefined),
      customTemplateId: template?.id,
      seats,
    };

    updateActiveConfig((c) => ({ ...c, tables: [...c.tables, newTable], updatedAt: new Date().toISOString() }), true);
    setSelection([{ kind: 'table', id: newTable.id }]);
  };

  const handleAddFixedElement = (type: FixedElementType) => {
    const spec = FIXED_ELEMENT_CATALOG.find((i) => i.type === type) || FIXED_ELEMENT_CATALOG[0];
    const bounds = getRoomBounds(activeHouse.room);
    const el: FixedElement = {
      id: uid('fix'),
      type,
      label: spec.label,
      x: Math.round((bounds.minX + bounds.maxX) / 2),
      y: Math.round((bounds.minY + bounds.maxY) / 2),
      width: spec.defaultWidth,
      depth: spec.defaultDepth,
      rotation: 0,
      locked: false,
    };
    updateActiveConfig(
      (c) => ({ ...c, fixedElements: [...c.fixedElements, el], updatedAt: new Date().toISOString() }),
      true,
    );
    setSelection([{ kind: 'fixed', id: el.id }]);
  };

  const handleDuplicateSelected = useCallback(() => {
    if (selection.length === 0 || !activeConfig) return;
    const newSel: SelectionItem[] = [];
    const newTables: TableItem[] = [];
    const newFixed: FixedElement[] = [];

    for (const s of selection) {
      if (s.kind === 'table') {
        const orig = activeConfig.tables.find((t) => t.id === s.id);
        if (orig) {
          const copy: TableItem = {
            ...orig,
            id: uid('tbl'),
            name: `${orig.name} (copie)`,
            x: orig.x + 35,
            y: orig.y + 35,
            seats: orig.seats.map((st) => ({ ...st, id: uid('seat'), residentId: null })),
          };
          newTables.push(copy);
          newSel.push({ kind: 'table', id: copy.id });
        }
      } else if (s.kind === 'fixed') {
        const orig = activeConfig.fixedElements.find((f) => f.id === s.id);
        if (orig) {
          const copy: FixedElement = {
            ...orig,
            id: uid('fix'),
            x: orig.x + 30,
            y: orig.y + 30,
            locked: false,
          };
          newFixed.push(copy);
          newSel.push({ kind: 'fixed', id: copy.id });
        }
      }
    }

    if (newTables.length > 0 || newFixed.length > 0) {
      updateActiveConfig(
        (c) => ({
          ...c,
          tables: [...c.tables, ...newTables],
          fixedElements: [...c.fixedElements, ...newFixed],
          updatedAt: new Date().toISOString(),
        }),
        true,
      );
      setSelection(newSel);
    }
  }, [selection, activeConfig, updateActiveConfig]);

  const handleDeleteSelected = useCallback(() => {
    if (selection.length === 0) return;
    const tblIds = new Set(selection.filter((s) => s.kind === 'table').map((s) => s.id));
    const fixIds = new Set(selection.filter((s) => s.kind === 'fixed').map((s) => s.id));
    const seatSel = selection.find((s) => s.kind === 'seat');

    updateActiveConfig(
      (c) => ({
        ...c,
        tables: c.tables
          .filter((t) => !tblIds.has(t.id))
          .map((t) =>
            seatSel && seatSel.kind === 'seat' && t.id === seatSel.tableId
              ? { ...t, seats: t.seats.filter((st) => st.id !== seatSel.seatId) }
              : t,
          ),
        fixedElements: c.fixedElements.filter((f) => !fixIds.has(f.id)),
        updatedAt: new Date().toISOString(),
      }),
      true,
    );
    setSelection([]);
  }, [selection, updateActiveConfig]);

  // Global keyboard shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+D, Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (viewMode === 'editor2d' && selection.length > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleDuplicateSelected, handleDeleteSelected, viewMode, selection]);

  const handleAssignResident = useCallback(
    (tableId: string, seatId: string, residentId: string | null) => {
      updateActiveConfig(
        (c) => ({
          ...c,
          tables: c.tables.map((t) => ({
            ...t,
            seats: t.seats.map((s) => {
              // Ensure resident is never assigned to two places simultaneously
              if (residentId && s.residentId === residentId && !(t.id === tableId && s.id === seatId)) {
                return { ...s, residentId: null };
              }
              if (t.id === tableId && s.id === seatId) {
                return { ...s, residentId };
              }
              return s;
            }),
          })),
          updatedAt: new Date().toISOString(),
        }),
        true,
      );
    },
    [updateActiveConfig],
  );

  // House CRUD
  const handleSaveHouseModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!houseModal) return;
    if (houseModal.mode === 'batch') {
      const names = houseModal.batchNames
        .split(/\r?\n/)
        .map((n) => n.trim())
        .filter(Boolean);
      if (names.length === 0) return;

      const w = Math.max(250, houseModal.width || 1000);
      const d = Math.max(250, houseModal.depth || 750);
      const newHouses: House[] = [];
      const newConfigs: RoomConfiguration[] = [];

      for (const nm of names) {
        const hId = uid('house');
        const cfgId = uid('cfg');
        newHouses.push({
          id: hId,
          name: nm,
          activeConfigId: cfgId,
          room: {
            shapeMode: 'rectangle',
            width: w,
            depth: d,
            points: [
              { x: 0, y: 0 },
              { x: w, y: 0 },
              { x: w, y: d },
              { x: 0, y: d },
            ],
            floorStyle: 'oak',
            wallThickness: 18,
          },
        });
        newConfigs.push({
          id: cfgId,
          houseId: hId,
          name: 'Repas habituel',
          updatedAt: new Date().toISOString(),
          tables: [],
          fixedElements: [],
        });
      }

      setState((prev) => ({
        ...prev,
        houses: [...prev.houses, ...newHouses],
        configurations: [...prev.configurations, ...newConfigs],
        activeHouseId: newHouses[0].id,
      }));
      setSelection([]);
    } else if (houseModal.mode === 'create') {
      if (!houseModal.name.trim()) return;
      const hId = uid('house');
      const cfgId = uid('cfg');
      const newHouse: House = {
        id: hId,
        name: houseModal.name.trim(),
        activeConfigId: cfgId,
        room: {
          shapeMode: 'rectangle',
          width: 1000,
          depth: 750,
          points: [
            { x: 0, y: 0 },
            { x: 1000, y: 0 },
            { x: 1000, y: 750 },
            { x: 0, y: 750 },
          ],
          floorStyle: 'oak',
          wallThickness: 18,
        },
      };
      const newCfg: RoomConfiguration = {
        id: cfgId,
        houseId: hId,
        name: 'Repas habituel',
        updatedAt: new Date().toISOString(),
        tables: [],
        fixedElements: [],
      };
      setState((prev) => ({
        ...prev,
        houses: [...prev.houses, newHouse],
        configurations: [...prev.configurations, newCfg],
        activeHouseId: hId,
      }));
      setSelection([]);
    } else {
      if (!houseModal.name.trim()) return;
      setState((prev) => ({
        ...prev,
        houses: prev.houses.map((h) => (h.id === prev.activeHouseId ? { ...h, name: houseModal.name.trim() } : h)),
      }));
    }
    setHouseModal(null);
  };

  // Config CRUD
  const handleSaveConfigModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!configModal || !configModal.name.trim()) return;
    if (configModal.mode === 'create') {
      const cfgId = uid('cfg');
      const newCfg: RoomConfiguration = {
        id: cfgId,
        houseId: activeHouse.id,
        name: configModal.name.trim(),
        updatedAt: new Date().toISOString(),
        tables: [],
        fixedElements: activeConfig
          ? activeConfig.fixedElements.map((f) => ({ ...f, id: uid('fix') }))
          : [],
      };
      setState((prev) => ({
        ...prev,
        configurations: [...prev.configurations, newCfg],
        houses: prev.houses.map((h) => (h.id === activeHouse.id ? { ...h, activeConfigId: cfgId } : h)),
      }));
      setSelection([]);
    } else if (activeConfig) {
      setState((prev) => ({
        ...prev,
        configurations: prev.configurations.map((c) =>
          c.id === activeConfig.id ? { ...c, name: configModal.name.trim(), updatedAt: new Date().toISOString() } : c,
        ),
      }));
    }
    setConfigModal(null);
  };

  const handleDuplicateConfig = () => {
    if (!activeConfig) return;
    const cfgId = uid('cfg');
    const copy: RoomConfiguration = {
      ...activeConfig,
      id: cfgId,
      name: `${activeConfig.name} (copie)`,
      updatedAt: new Date().toISOString(),
      tables: activeConfig.tables.map((t) => ({
        ...t,
        id: uid('tbl'),
        seats: t.seats.map((s) => ({ ...s, id: uid('seat') })),
      })),
      fixedElements: activeConfig.fixedElements.map((f) => ({ ...f, id: uid('fix') })),
    };
    setState((prev) => ({
      ...prev,
      configurations: [...prev.configurations, copy],
      houses: prev.houses.map((h) => (h.id === activeHouse.id ? { ...h, activeConfigId: cfgId } : h)),
    }));
  };

  const handleDeleteConfig = () => {
    if (!activeConfig || houseConfigs.length <= 1) return;
    const remaining = houseConfigs.filter((c) => c.id !== activeConfig.id);
    setState((prev) => ({
      ...prev,
      configurations: prev.configurations.filter((c) => c.id !== activeConfig.id),
      houses: prev.houses.map((h) =>
        h.id === activeHouse.id ? { ...h, activeConfigId: remaining[0].id } : h,
      ),
    }));
    setSelection([]);
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateBackupPayload(JSON.parse(text));
      if (parsed) {
        setState(parsed);
        setSelection([]);
        setStatusMessage('Sauvegarde restaurée');
      } else {
        setStatusMessage('Fichier de sauvegarde invalide');
      }
    } catch {
      setStatusMessage('Erreur lors de la lecture du fichier');
    }
    e.target.value = '';
  };

  const selectedSeatInSelection = selection.length === 1 && selection[0].kind === 'seat' ? selection[0] : null;
  const selectedTableIdFor3D =
    selection.length === 1 && selection[0].kind === 'table' ? selection[0].id : null;

  const residentsById = useMemo(() => new Map(state.residents.map((r) => [r.id, r])), [state.residents]);
  const printPoly = getRoomPolygon(activeHouse.room);
  const printBounds = getRoomBounds(activeHouse.room);
  const printPolyPath = printPoly.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* TOP BAR CONTRACT: 1-row, 3-zone */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-8 no-print">
        <a
          href="#plan"
          onClick={(e) => {
            e.preventDefault();
            setViewMode('editor2d');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
        >
          PlanRepas MAS
        </a>

        <nav className="flex items-center gap-6 overflow-x-auto">
          {(
            [
              ['editor2d', 'Plan 2D'],
              ['view3d', 'Vue 3D'],
              ['residents', 'Résidents'],
              ['library', 'Bibliothèque'],
              ['compare', 'Comparer'],
            ] as [AppViewMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={`py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                viewMode === mode
                  ? 'border-teal-700 text-teal-800'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Exporter / Imprimer
          </button>
        </div>
      </header>

      {/* WORKSPACE CONTEXT STRIP */}
      <div className="h-11 shrink-0 bg-slate-50 border-b border-slate-200 px-4 flex items-center justify-between gap-4 overflow-x-auto no-print">
        <div className="flex items-center gap-2 shrink-0">
          {/* Mobile/Tablet drawer toggles */}
          {viewMode === 'editor2d' && (
            <button
              type="button"
              onClick={() => setShowLeftDrawer((v) => !v)}
              className="lg:hidden p-1.5 rounded border border-slate-200 bg-white text-slate-700"
              title="Afficher/Masquer la palette"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          {/* House selector */}
          <div className="flex items-center gap-1">
            <select
              value={activeHouse.id}
              onChange={(e) => {
                setState((prev) => ({ ...prev, activeHouseId: e.target.value }));
                setSelection([]);
                setUndoStack([]);
                setRedoStack([]);
              }}
              className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
            >
              {state.houses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                setHouseModal({
                  mode: 'create',
                  name: `Maison ${state.houses.length + 1}`,
                  batchNames: 'M3\nM4\nM5\nM6',
                  width: 1000,
                  depth: 750,
                })
              }
              className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
              title="Ajouter une ou plusieurs maisons"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setHouseModal({
                  mode: 'rename',
                  name: activeHouse.name,
                  batchNames: '',
                  width: activeHouse.room.width,
                  depth: activeHouse.room.depth,
                })
              }
              className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
              title="Renommer cette maison"
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="w-px h-5 bg-slate-200 mx-1" />

          {/* Configuration selector */}
          <div className="flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-slate-400 mr-0.5" />
            <select
              value={activeConfig?.id || ''}
              onChange={(e) => {
                const cfgId = e.target.value;
                setState((prev) => ({
                  ...prev,
                  houses: prev.houses.map((h) =>
                    h.id === activeHouse.id ? { ...h, activeConfigId: cfgId } : h,
                  ),
                }));
                setSelection([]);
                setUndoStack([]);
                setRedoStack([]);
              }}
              className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
            >
              {houseConfigs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setConfigModal({ mode: 'create', name: 'Nouvelle configuration' })}
              className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
              title="Nouvelle configuration"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDuplicateConfig}
              className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
              title="Dupliquer la configuration"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => activeConfig && setConfigModal({ mode: 'rename', name: activeConfig.name })}
              className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
              title="Renommer la configuration"
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
            {houseConfigs.length > 1 && (
              <button
                type="button"
                onClick={handleDeleteConfig}
                className="p-1.5 rounded border border-slate-200 bg-white hover:bg-red-50 text-slate-500 hover:text-red-600"
                title="Supprimer cette configuration"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {viewMode === 'editor2d' && (
            <>
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                className="px-2 py-1 text-xs font-medium bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 flex items-center gap-1"
                title="Annuler (Ctrl+Z)"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Annuler
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                className="px-2 py-1 text-xs font-medium bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 flex items-center gap-1"
                title="Rétablir (Ctrl+Y)"
              >
                <Redo2 className="w-3.5 h-3.5" />
                Rétablir
              </button>
              <div className="w-px h-5 bg-slate-200 mx-1" />
            </>
          )}

          <button
            type="button"
            onClick={() => exportBackupJson(state)}
            className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded hover:bg-slate-100 flex items-center gap-1 whitespace-nowrap"
            title="Télécharger une sauvegarde complète JSON"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            Sauvegarder
          </button>
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded hover:bg-slate-100 flex items-center gap-1 whitespace-nowrap"
            title="Restaurer depuis un fichier JSON"
          >
            <Upload className="w-3.5 h-3.5 text-slate-600" />
            Restaurer
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleRestoreJson}
            className="hidden"
          />

          <span className="hidden xl:inline text-[11px] text-slate-500 pl-1">{statusMessage}</span>

          {viewMode === 'editor2d' && (
            <button
              type="button"
              onClick={() => setShowRightDrawer((v) => !v)}
              className="lg:hidden p-1.5 rounded border border-slate-200 bg-white text-slate-700"
              title="Afficher/Masquer les propriétés"
            >
              <PanelRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* MAIN VIEWPORT */}
      <main className="flex-1 flex min-h-0 overflow-hidden relative no-print">
        {viewMode === 'editor2d' && activeConfig && (
          <>
            {showLeftDrawer && (
              <LeftPalette
                residents={houseResidents}
                assignedResidentIds={assignedResidentIds}
                customTemplates={state.customTemplates}
                activeHouseName={activeHouse.name}
                onAddTable={handleAddTable}
                onAddFixedElement={handleAddFixedElement}
                onOpenCustomTableEditor={() => setViewMode('library')}
                onDragResidentStart={(resId) => setDraggingResidentId(resId)}
                hasSelectedSeat={Boolean(selectedSeatInSelection)}
                onAssignResidentToSelectedSeat={(resId) => {
                  if (selectedSeatInSelection) {
                    handleAssignResident(selectedSeatInSelection.tableId, selectedSeatInSelection.seatId, resId);
                  }
                }}
              />
            )}

            <Editor2D
              house={activeHouse}
              config={activeConfig}
              residents={state.residents}
              selection={selection}
              onSelect={setSelection}
              onUpdateConfig={updateActiveConfig}
              onUpdateRoomPoints={(pts: Point2D[]) =>
                handleUpdateRoom((r) => ({ ...r, points: pts }))
              }
              editRoomShape={editRoomShape}
              draggingResidentId={draggingResidentId}
              onDropResidentOnSeat={(resId, tableId, seatId) => handleAssignResident(tableId, seatId, resId)}
              onClearDraggingResident={() => setDraggingResidentId(null)}
              onDuplicateSelected={handleDuplicateSelected}
              onDeleteSelected={handleDeleteSelected}
              onSwitchTo3D={() => setViewMode('view3d')}
            />

            {showRightDrawer && (
              <InspectorPanel
                house={activeHouse}
                config={activeConfig}
                residents={houseResidents}
                selection={selection}
                editRoomShape={editRoomShape}
                onToggleEditRoomShape={() => setEditRoomShape((v) => !v)}
                onUpdateRoom={handleUpdateRoom}
                onUpdateTable={(tableId, updater) =>
                  updateActiveConfig(
                    (c) => ({
                      ...c,
                      tables: c.tables.map((t) => (t.id === tableId ? updater(t) : t)),
                      updatedAt: new Date().toISOString(),
                    }),
                    true,
                  )
                }
                onDuplicateSelected={handleDuplicateSelected}
                onDeleteSelected={handleDeleteSelected}
                onSaveTableAsTemplate={(table) => {
                  const tpl: CustomTableTemplate = {
                    id: uid('tpl'),
                    name: `${table.name} (modèle)`,
                    shape: table.shape,
                    defaultWidth: table.width,
                    defaultDepth: table.depth,
                    color: table.color,
                    points: table.customPoints || [
                      { x: -0.5, y: -0.5 },
                      { x: 0.5, y: -0.5 },
                      { x: 0.5, y: 0.5 },
                      { x: -0.5, y: 0.5 },
                    ],
                    defaultSeats: table.seats.map(({ x, y, angle, type }) => ({ x, y, angle, type })),
                  };
                  setState((prev) => ({ ...prev, customTemplates: [...prev.customTemplates, tpl] }));
                  setStatusMessage('Modèle enregistré dans la bibliothèque');
                }}
                onUpdateSeat={(tableId, seatId, updater) =>
                  updateActiveConfig(
                    (c) => ({
                      ...c,
                      tables: c.tables.map((t) =>
                        t.id === tableId
                          ? { ...t, seats: t.seats.map((s) => (s.id === seatId ? updater(s) : s)) }
                          : t,
                      ),
                      updatedAt: new Date().toISOString(),
                    }),
                    true,
                  )
                }
                onAddSeat={(tableId, type: SeatType) =>
                  updateActiveConfig(
                    (c) => ({
                      ...c,
                      tables: c.tables.map((t) =>
                        t.id === tableId
                          ? {
                              ...t,
                              seats: [
                                ...t.seats,
                                {
                                  id: uid('seat'),
                                  x: 0,
                                  y: Math.round(t.depth / 2 + 28),
                                  angle: 0,
                                  type,
                                  residentId: null,
                                },
                              ],
                            }
                          : t,
                      ),
                      updatedAt: new Date().toISOString(),
                    }),
                    true,
                  )
                }
                onDeleteSeat={(tableId, seatId) => {
                  updateActiveConfig(
                    (c) => ({
                      ...c,
                      tables: c.tables.map((t) =>
                        t.id === tableId ? { ...t, seats: t.seats.filter((s) => s.id !== seatId) } : t,
                      ),
                      updatedAt: new Date().toISOString(),
                    }),
                    true,
                  );
                  setSelection([{ kind: 'table', id: tableId }]);
                }}
                onAssignResident={handleAssignResident}
                onUpdateFixed={(id, updater) =>
                  updateActiveConfig(
                    (c) => ({
                      ...c,
                      fixedElements: c.fixedElements.map((f) => (f.id === id ? updater(f) : f)),
                      updatedAt: new Date().toISOString(),
                    }),
                    true,
                  )
                }
                onUpdatePhotoRadius={(radius) =>
                  updateActiveConfig(
                    (c) => ({ ...c, photoRadius: radius, updatedAt: new Date().toISOString() }),
                    false,
                  )
                }
                onSelect={setSelection}
              />
            )}
          </>
        )}

        {viewMode === 'view3d' && activeConfig && (
          <View3D
            house={activeHouse}
            config={activeConfig}
            residents={state.residents}
            selectedTableId={selectedTableIdFor3D}
            onSelectTable={(tblId) => setSelection(tblId ? [{ kind: 'table', id: tblId }] : [])}
            onUpdateTable={(tableId, updater) =>
              updateActiveConfig(
                (c) => ({
                  ...c,
                  tables: c.tables.map((t) => (t.id === tableId ? updater(t) : t)),
                  updatedAt: new Date().toISOString(),
                }),
                true,
              )
            }
            onUpdatePhotoRadius={(radius) =>
              updateActiveConfig(
                (c) => ({ ...c, photoRadius: radius, updatedAt: new Date().toISOString() }),
                true,
              )
            }
            onExportPngReady={undefined}
          />
        )}

        {viewMode === 'residents' && activeConfig && (
          <ResidentsView
            houses={state.houses}
            activeHouseId={activeHouse.id}
            activeConfig={activeConfig}
            residents={state.residents}
            onAddResident={(res: Resident) =>
              setState((prev) => ({ ...prev, residents: [...prev.residents, res] }))
            }
            onAddResidentsBatch={(items: Resident[]) =>
              setState((prev) => ({ ...prev, residents: [...prev.residents, ...items] }))
            }
            onUpdateResident={(res: Resident) =>
              setState((prev) => ({
                ...prev,
                residents: prev.residents.map((r) => (r.id === res.id ? res : r)),
              }))
            }
            onDeleteResident={(id: string) =>
              setState((prev) => ({
                ...prev,
                residents: prev.residents.filter((r) => r.id !== id),
                configurations: prev.configurations.map((cfg) => ({
                  ...cfg,
                  tables: cfg.tables.map((t) => ({
                    ...t,
                    seats: t.seats.map((s) => (s.residentId === id ? { ...s, residentId: null } : s)),
                  })),
                })),
              }))
            }
          />
        )}

        {viewMode === 'library' && (
          <LibraryView
            templates={state.customTemplates}
            onSaveTemplate={(tpl) =>
              setState((prev) => ({ ...prev, customTemplates: [...prev.customTemplates, tpl] }))
            }
            onDeleteTemplate={(id) =>
              setState((prev) => ({
                ...prev,
                customTemplates: prev.customTemplates.filter((t) => t.id !== id),
              }))
            }
            onInsertToPlan={(tpl) => {
              handleAddTable(tpl.shape, tpl);
              setViewMode('editor2d');
            }}
          />
        )}

        {viewMode === 'compare' && (
          <CompareView
            house={activeHouse}
            configurations={houseConfigs}
            residents={state.residents}
            onActivateConfig={(cfgId) => {
              setState((prev) => ({
                ...prev,
                houses: prev.houses.map((h) => (h.id === activeHouse.id ? { ...h, activeConfigId: cfgId } : h)),
              }));
              setViewMode('editor2d');
            }}
          />
        )}
      </main>

      {/* PRINT-ONLY CLEAN ARCHITECTURAL SHEET */}
      {activeConfig && (
        <div className="hidden print-only p-4 bg-white">
          {customHeader.enabled && (customHeader.title.trim() || customHeader.subtitle.trim()) && (
            <div className="border-b border-slate-300 pb-2 mb-3">
              {customHeader.title.trim() && (
                <h1 className="text-lg font-bold text-slate-900">{customHeader.title}</h1>
              )}
              {customHeader.subtitle.trim() && (
                <div className="text-xs text-slate-600">{customHeader.subtitle}</div>
              )}
            </div>
          )}

          <svg
            viewBox={`${printBounds.minX - 70} ${printBounds.minY - 70} ${printBounds.width + 140} ${printBounds.depth + 140}`}
            className="w-full h-[155mm]"
          >
            <defs>
              <clipPath id="printRoomClip">
                <path d={printPolyPath} />
              </clipPath>
            </defs>
            <path d={printPolyPath} fill="#FAF5EE" />
            <g clipPath="url(#printRoomClip)">
              {activeConfig.fixedElements
                .filter((f) => f.type === 'kitchen_zone')
                .map((f) => (
                  <FixedElementSvg key={f.id} el={f} />
                ))}
              {activeConfig.tables.map((t) => (
                <TableShapeSvg
                  key={t.id}
                  table={t}
                  residentsById={residentsById}
                  showDimensions
                  defaultPhotoRadius={activeConfig.photoRadius ?? 23}
                />
              ))}
              {activeConfig.fixedElements
                .filter((f) => f.type !== 'kitchen_zone' && f.type !== 'door' && f.type !== 'window' && f.type !== 'bay_window')
                .map((f) => (
                  <FixedElementSvg key={f.id} el={f} />
                ))}
            </g>
            <path d={printPolyPath} fill="none" stroke="#1E293B" strokeWidth={16} />
            {activeConfig.fixedElements
              .filter((f) => f.type === 'door' || f.type === 'window' || f.type === 'bay_window')
              .map((f) => (
                <FixedElementSvg key={f.id} el={f} />
              ))}
          </svg>
        </div>
      )}

      {/* EXPORT & PRINT MODAL */}
      {showExportModal && activeConfig && (
        <ExportModal
          house={activeHouse}
          config={activeConfig}
          residents={state.residents}
          customHeader={customHeader}
          onChangeCustomHeader={setCustomHeader}
          onUpdatePhotoRadius={(radius) =>
            updateActiveConfig(
              (c) => ({ ...c, photoRadius: radius, updatedAt: new Date().toISOString() }),
              false,
            )
          }
          onClose={() => setShowExportModal(false)}
        />
      )}

      {/* HOUSE CREATE / BATCH / RENAME MODAL */}
      {houseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 no-print">
          <form onSubmit={handleSaveHouseModal} className="bg-white rounded-xl border border-slate-200 shadow-lg p-5 w-full max-w-md space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {houseModal.mode === 'rename' ? 'Renommer la maison' : 'Ajouter des maisons'}
              </h3>
              {houseModal.mode !== 'rename' && (
                <div className="flex gap-1 p-0.5 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setHouseModal({ ...houseModal, mode: 'create' })}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded ${
                      houseModal.mode === 'create' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Une maison
                  </button>
                  <button
                    type="button"
                    onClick={() => setHouseModal({ ...houseModal, mode: 'batch' })}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded ${
                      houseModal.mode === 'batch' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Plusieurs maisons
                  </button>
                </div>
              )}
            </div>

            {houseModal.mode === 'batch' ? (
              <div className="space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Noms des maisons (1 par ligne)</span>
                  <textarea
                    rows={5}
                    autoFocus
                    required
                    value={houseModal.batchNames}
                    onChange={(e) => setHouseModal({ ...houseModal, batchNames: e.target.value })}
                    placeholder={'M3\nM4\nM5\nM6'}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-500">Largeur par défaut (cm)</span>
                    <input
                      type="number"
                      min={250}
                      max={3000}
                      value={houseModal.width}
                      onChange={(e) => setHouseModal({ ...houseModal, width: Number(e.target.value) || 1000 })}
                      className="mt-1 w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-500">Profondeur par défaut (cm)</span>
                    <input
                      type="number"
                      min={250}
                      max={3000}
                      value={houseModal.depth}
                      onChange={(e) => setHouseModal({ ...houseModal, depth: Number(e.target.value) || 750 })}
                      className="mt-1 w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-nums"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <input
                type="text"
                autoFocus
                required
                value={houseModal.name}
                onChange={(e) => setHouseModal({ ...houseModal, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setHouseModal(null)} className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">
                Annuler
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800">
                {houseModal.mode === 'batch' ? 'Créer les maisons' : 'Valider'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONFIG CREATE/RENAME MODAL */}
      {configModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 no-print">
          <form onSubmit={handleSaveConfigModal} className="bg-white rounded-xl border border-slate-200 shadow-lg p-5 w-full max-w-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              {configModal.mode === 'create' ? 'Nouvelle configuration' : 'Renommer la configuration'}
            </h3>
            <input
              type="text"
              autoFocus
              required
              value={configModal.name}
              onChange={(e) => setConfigModal({ ...configModal, name: e.target.value })}
              placeholder="Ex. Anniversaire, Repas de fête..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfigModal(null)} className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">
                Annuler
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800">
                Valider
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default App;
