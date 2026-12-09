import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  Box,
  Copy,
  Grid,
  Lock,
  Maximize2,
  Minus,
  Plus,
  Ruler,
  Trash2,
  Unlock,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  FixedElement,
  House,
  Point2D,
  Resident,
  RoomConfiguration,
  SelectionItem,
  TableItem,
} from '../types/plan';
import {
  getInitials,
  getRoomBounds,
  getRoomPolygon,
  getSeatWorldPos,
  rotatePoint,
  snapValue,
  worldToTableLocal,
} from '../utils/geometry';
import { FixedElementSvg, TableShapeSvg } from './TableShapeSvg';

interface Editor2DProps {
  house: House;
  config: RoomConfiguration;
  residents: Resident[];
  selection: SelectionItem[];
  onSelect: (sel: SelectionItem[]) => void;
  onUpdateConfig: (updater: (c: RoomConfiguration) => RoomConfiguration, recordHistory?: boolean) => void;
  onUpdateRoomPoints: (pts: Point2D[]) => void;
  editRoomShape: boolean;
  draggingResidentId: string | null;
  onDropResidentOnSeat: (residentId: string, tableId: string, seatId: string) => void;
  onClearDraggingResident: () => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onSwitchTo3D: () => void;
}

type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

type DragState =
  | { mode: 'pan'; startClientX: number; startClientY: number; startPanX: number; startPanY: number }
  | {
      mode: 'moveItems';
      startWorld: Point2D;
      initialTables: Map<string, Point2D>;
      initialFixed: Map<string, Point2D>;
    }
  | {
      mode: 'rotateItem';
      kind: 'table' | 'fixed';
      id: string;
      center: Point2D;
    }
  | {
      mode: 'resizeItem';
      kind: 'table' | 'fixed';
      id: string;
      handle: ResizeHandle;
      startWorld: Point2D;
      initialX: number;
      initialY: number;
      initialW: number;
      initialD: number;
      rotation: number;
    }
  | {
      mode: 'moveSeat';
      tableId: string;
      seatId: string;
    }
  | {
      mode: 'moveRoomVertex';
      index: number;
    }
  | {
      mode: 'marquee';
      startWorld: Point2D;
      currWorld: Point2D;
    };

export function Editor2D({
  house,
  config,
  residents,
  selection,
  onSelect,
  onUpdateConfig,
  onUpdateRoomPoints,
  editRoomShape,
  draggingResidentId,
  onDropResidentOnSeat,
  onClearDraggingResident,
  onDuplicateSelected,
  onDeleteSelected,
  onSwitchTo3D,
}: Editor2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.78); // px per cm
  const [pan, setPan] = useState<Point2D>({ x: 70, y: 65 });
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [lockAllFixed, setLockAllFixed] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [pointerClient, setPointerClient] = useState<Point2D | null>(null);
  const [highlightedSeat, setHighlightedSeat] = useState<{ tableId: string; seatId: string } | null>(null);

  const residentsById = useMemo(() => new Map(residents.map((r) => [r.id, r])), [residents]);
  const roomPolygon = useMemo(() => getRoomPolygon(house.room), [house.room]);
  const roomBounds = useMemo(() => getRoomBounds(house.room), [house.room]);

  const fitView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 80;
    const zx = (rect.width - pad * 2) / roomBounds.width;
    const zy = (rect.height - pad * 2) / roomBounds.depth;
    const nextZoom = Math.max(0.25, Math.min(1.5, Math.min(zx, zy)));
    setZoom(nextZoom);
    setPan({
      x: (rect.width - roomBounds.width * nextZoom) / 2 - roomBounds.minX * nextZoom,
      y: (rect.height - roomBounds.depth * nextZoom) / 2 - roomBounds.minY * nextZoom,
    });
  }, [roomBounds]);

  useEffect(() => {
    fitView();
  }, [house.id, fitView]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): Point2D => {
      const el = containerRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom],
  );

  // Find nearest seat within 48 cm when dragging a resident
  const findNearestSeat = useCallback(
    (worldPt: Point2D): { tableId: string; seatId: string } | null => {
      let best: { tableId: string; seatId: string; dist: number } | null = null;
      for (const table of config.tables) {
        for (const seat of table.seats) {
          const wp = getSeatWorldPos(table, seat);
          const d = Math.hypot(wp.x - worldPt.x, wp.y - worldPt.y);
          if (d < 48 && (!best || d < best.dist)) {
            best = { tableId: table.id, seatId: seat.id, dist: d };
          }
        }
      }
      return best ? { tableId: best.tableId, seatId: best.seatId } : null;
    },
    [config.tables],
  );

  // Handle resident drag over & drop
  useEffect(() => {
    if (!draggingResidentId) {
      setHighlightedSeat(null);
      return;
    }

    const onMove = (e: PointerEvent) => {
      setPointerClient({ x: e.clientX, y: e.clientY });
      const worldPt = clientToWorld(e.clientX, e.clientY);
      setHighlightedSeat(findNearestSeat(worldPt));
    };

    const onUp = (e: PointerEvent) => {
      const worldPt = clientToWorld(e.clientX, e.clientY);
      const target = findNearestSeat(worldPt);
      if (target) {
        onDropResidentOnSeat(draggingResidentId, target.tableId, target.seatId);
      }
      setHighlightedSeat(null);
      setPointerClient(null);
      onClearDraggingResident();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingResidentId, clientToWorld, findNearestSeat, onDropResidentOnSeat, onClearDraggingResident]);

  // Handle canvas object dragging
  useEffect(() => {
    if (!dragState) return;

    const onMove = (e: PointerEvent) => {
      const world = clientToWorld(e.clientX, e.clientY);

      if (dragState.mode === 'pan') {
        setPan({
          x: dragState.startPanX + (e.clientX - dragState.startClientX),
          y: dragState.startPanY + (e.clientY - dragState.startClientY),
        });
        return;
      }

      if (dragState.mode === 'moveItems') {
        const dx = world.x - dragState.startWorld.x;
        const dy = world.y - dragState.startWorld.y;
        onUpdateConfig(
          (c) => ({
            ...c,
            tables: c.tables.map((t) => {
              const init = dragState.initialTables.get(t.id);
              if (!init) return t;
              return {
                ...t,
                x: snapValue(init.x + dx, 10, snapEnabled),
                y: snapValue(init.y + dy, 10, snapEnabled),
              };
            }),
            fixedElements: c.fixedElements.map((f) => {
              const init = dragState.initialFixed.get(f.id);
              if (!init) return f;
              return {
                ...f,
                x: snapValue(init.x + dx, 10, snapEnabled),
                y: snapValue(init.y + dy, 10, snapEnabled),
              };
            }),
          }),
          false,
        );
        return;
      }

      if (dragState.mode === 'rotateItem') {
        const rawAngle = (Math.atan2(world.y - dragState.center.y, world.x - dragState.center.x) * 180) / Math.PI + 90;
        const snapped = e.shiftKey ? Math.round(rawAngle / 15) * 15 : Math.round(rawAngle);
        const norm = ((snapped % 360) + 360) % 360;
        onUpdateConfig(
          (c) => ({
            ...c,
            tables:
              dragState.kind === 'table'
                ? c.tables.map((t) => (t.id === dragState.id ? { ...t, rotation: norm } : t))
                : c.tables,
            fixedElements:
              dragState.kind === 'fixed'
                ? c.fixedElements.map((f) => (f.id === dragState.id ? { ...f, rotation: norm } : f))
                : c.fixedElements,
          }),
          false,
        );
        return;
      }

      if (dragState.mode === 'resizeItem') {
        const dxW = world.x - dragState.startWorld.x;
        const dyW = world.y - dragState.startWorld.y;
        const rad = (dragState.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const localDx = dxW * cos + dyW * sin;
        const localDy = -dxW * sin + dyW * cos;

        const dirX = dragState.handle.includes('w') ? -1 : dragState.handle.includes('e') ? 1 : 0;
        const dirY = dragState.handle.includes('n') ? -1 : dragState.handle.includes('s') ? 1 : 0;

        const minW = dragState.kind === 'table' ? 40 : 12;
        const minD = dragState.kind === 'table' ? 40 : 10;
        const shouldSnap = snapEnabled && !e.shiftKey;
        const mult = e.altKey ? 2 : 1;

        const dwRaw = dirX !== 0 ? dirX * localDx * mult : 0;
        const ddRaw = dirY !== 0 ? dirY * localDy * mult : 0;

        const nw = dirX !== 0 ? Math.max(minW, snapValue(dragState.initialW + dwRaw, 5, shouldSnap)) : dragState.initialW;
        const nd = dirY !== 0 ? Math.max(minD, snapValue(dragState.initialD + ddRaw, 5, shouldSnap)) : dragState.initialD;

        const actualDw = nw - dragState.initialW;
        const actualDd = nd - dragState.initialD;

        const shiftLocalX = e.altKey ? 0 : dirX * (actualDw / 2);
        const shiftLocalY = e.altKey ? 0 : dirY * (actualDd / 2);
        const nextX = dragState.initialX + (shiftLocalX * cos - shiftLocalY * sin);
        const nextY = dragState.initialY + (shiftLocalX * sin + shiftLocalY * cos);

        onUpdateConfig(
          (c) => ({
            ...c,
            tables:
              dragState.kind === 'table'
                ? c.tables.map((t) =>
                    t.id === dragState.id ? { ...t, width: nw, depth: nd, x: nextX, y: nextY } : t,
                  )
                : c.tables,
            fixedElements:
              dragState.kind === 'fixed'
                ? c.fixedElements.map((f) =>
                    f.id === dragState.id ? { ...f, width: nw, depth: nd, x: nextX, y: nextY } : f,
                  )
                : c.fixedElements,
          }),
          false,
        );
        return;
      }

      if (dragState.mode === 'moveSeat') {
        const table = config.tables.find((t) => t.id === dragState.tableId);
        if (!table) return;
        const local = worldToTableLocal(table, world.x, world.y);
        const angleToCenter = Math.round(((Math.atan2(-local.y, -local.x) * 180) / Math.PI + 90 + 360) % 360);
        onUpdateConfig(
          (c) => ({
            ...c,
            tables: c.tables.map((t) =>
              t.id === dragState.tableId
                ? {
                    ...t,
                    seats: t.seats.map((s) =>
                      s.id === dragState.seatId
                        ? {
                            ...s,
                            x: snapValue(local.x, 5, snapEnabled),
                            y: snapValue(local.y, 5, snapEnabled),
                            angle: angleToCenter,
                          }
                        : s,
                    ),
                  }
                : t,
            ),
          }),
          false,
        );
        return;
      }

      if (dragState.mode === 'moveRoomVertex') {
        const nextPts = roomPolygon.map((p, idx) =>
          idx === dragState.index
            ? { x: snapValue(world.x, 10, snapEnabled), y: snapValue(world.y, 10, snapEnabled) }
            : p,
        );
        onUpdateRoomPoints(nextPts);
        return;
      }

      if (dragState.mode === 'marquee') {
        setDragState({ ...dragState, currWorld: world });
      }
    };

    const onUp = () => {
      if (dragState.mode === 'marquee') {
        const minX = Math.min(dragState.startWorld.x, dragState.currWorld.x);
        const maxX = Math.max(dragState.startWorld.x, dragState.currWorld.x);
        const minY = Math.min(dragState.startWorld.y, dragState.currWorld.y);
        const maxY = Math.max(dragState.startWorld.y, dragState.currWorld.y);
        if (maxX - minX > 10 || maxY - minY > 10) {
          const picked: SelectionItem[] = [];
          for (const t of config.tables) {
            if (t.x >= minX && t.x <= maxX && t.y >= minY && t.y <= maxY) {
              picked.push({ kind: 'table', id: t.id });
            }
          }
          if (!lockAllFixed) {
            for (const f of config.fixedElements) {
              if (!f.locked && f.x >= minX && f.x <= maxX && f.y >= minY && f.y <= maxY) {
                picked.push({ kind: 'fixed', id: f.id });
              }
            }
          }
          onSelect(picked);
        }
      } else if (dragState.mode !== 'pan') {
        // Commit final position to history
        onUpdateConfig((c) => ({ ...c, updatedAt: new Date().toISOString() }), true);
      }
      setDragState(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragState, clientToWorld, snapEnabled, config.tables, config.fixedElements, lockAllFixed, onSelect, onUpdateConfig, onUpdateRoomPoints, roomPolygon]);

  // Alignment & Distribution helpers for 2+ selected items
  const alignSelected = (mode: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' | 'distH' | 'distV') => {
    const selectedTableIds = new Set(selection.filter((s) => s.kind === 'table').map((s) => s.id));
    const selectedFixedIds = new Set(selection.filter((s) => s.kind === 'fixed').map((s) => s.id));
    const items: { kind: 'table' | 'fixed'; id: string; x: number; y: number }[] = [
      ...config.tables.filter((t) => selectedTableIds.has(t.id)).map((t) => ({ kind: 'table' as const, id: t.id, x: t.x, y: t.y })),
      ...config.fixedElements
        .filter((f) => selectedFixedIds.has(f.id) && !f.locked && !lockAllFixed)
        .map((f) => ({ kind: 'fixed' as const, id: f.id, x: f.x, y: f.y })),
    ];
    if (items.length < 2) return;

    const minX = Math.min(...items.map((i) => i.x));
    const maxX = Math.max(...items.map((i) => i.x));
    const minY = Math.min(...items.map((i) => i.y));
    const maxY = Math.max(...items.map((i) => i.y));
    const avgX = items.reduce((a, b) => a + b.x, 0) / items.length;
    const avgY = items.reduce((a, b) => a + b.y, 0) / items.length;

    const updates = new Map<string, Partial<Point2D>>();
    if (mode === 'left') items.forEach((i) => updates.set(i.id, { x: minX }));
    if (mode === 'right') items.forEach((i) => updates.set(i.id, { x: maxX }));
    if (mode === 'centerX') items.forEach((i) => updates.set(i.id, { x: Math.round(avgX) }));
    if (mode === 'top') items.forEach((i) => updates.set(i.id, { y: minY }));
    if (mode === 'bottom') items.forEach((i) => updates.set(i.id, { y: maxY }));
    if (mode === 'centerY') items.forEach((i) => updates.set(i.id, { y: Math.round(avgY) }));
    if (mode === 'distH' && items.length >= 3) {
      const sorted = [...items].sort((a, b) => a.x - b.x);
      const step = (sorted[sorted.length - 1].x - sorted[0].x) / (sorted.length - 1);
      sorted.forEach((it, idx) => updates.set(it.id, { x: Math.round(sorted[0].x + idx * step) }));
    }
    if (mode === 'distV' && items.length >= 3) {
      const sorted = [...items].sort((a, b) => a.y - b.y);
      const step = (sorted[sorted.length - 1].y - sorted[0].y) / (sorted.length - 1);
      sorted.forEach((it, idx) => updates.set(it.id, { y: Math.round(sorted[0].y + idx * step) }));
    }

    onUpdateConfig(
      (c) => ({
        ...c,
        tables: c.tables.map((t) => (updates.has(t.id) ? { ...t, ...updates.get(t.id) } : t)),
        fixedElements: c.fixedElements.map((f) => (updates.has(f.id) ? { ...f, ...updates.get(f.id) } : f)),
      }),
      true,
    );
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.bgFloor) return;
    const world = clientToWorld(e.clientX, e.clientY);

    if (e.button === 1 || e.altKey) {
      setDragState({ mode: 'pan', startClientX: e.clientX, startClientY: e.clientY, startPanX: pan.x, startPanY: pan.y });
      return;
    }

    if (e.shiftKey) {
      setDragState({ mode: 'marquee', startWorld: world, currWorld: world });
      return;
    }

    onSelect([]);
    setDragState({ mode: 'pan', startClientX: e.clientX, startClientY: e.clientY, startPanX: pan.x, startPanY: pan.y });
  };

  const handleTablePointerDown = (e: React.PointerEvent, tableId: string) => {
    e.stopPropagation();
    const world = clientToWorld(e.clientX, e.clientY);
    const alreadySelected = selection.some((s) => s.kind === 'table' && s.id === tableId);

    let nextSelection: SelectionItem[] = selection;
    if (e.shiftKey) {
      nextSelection = alreadySelected
        ? selection.filter((s) => !(s.kind === 'table' && s.id === tableId))
        : [...selection, { kind: 'table', id: tableId }];
      onSelect(nextSelection);
    } else if (!alreadySelected) {
      nextSelection = [{ kind: 'table', id: tableId }];
      onSelect(nextSelection);
    }

    const initialTables = new Map<string, Point2D>();
    const initialFixed = new Map<string, Point2D>();
    for (const s of nextSelection) {
      if (s.kind === 'table') {
        const t = config.tables.find((x) => x.id === s.id);
        if (t) initialTables.set(t.id, { x: t.x, y: t.y });
      }
      if (s.kind === 'fixed' && !lockAllFixed) {
        const f = config.fixedElements.find((x) => x.id === s.id);
        if (f && !f.locked) initialFixed.set(f.id, { x: f.x, y: f.y });
      }
    }
    if (initialTables.size > 0) {
      setDragState({ mode: 'moveItems', startWorld: world, initialTables, initialFixed });
    }
  };

  const handleFixedPointerDown = (e: React.PointerEvent, fixedId: string) => {
    e.stopPropagation();
    const el = config.fixedElements.find((f) => f.id === fixedId);
    if (!el) return;
    onSelect([{ kind: 'fixed', id: fixedId }]);
    if (lockAllFixed || el.locked) return;

    const world = clientToWorld(e.clientX, e.clientY);
    setDragState({
      mode: 'moveItems',
      startWorld: world,
      initialTables: new Map(),
      initialFixed: new Map([[el.id, { x: el.x, y: el.y }]]),
    });
  };

  const handleSeatPointerDown = (e: React.PointerEvent, tableId: string, seatId: string) => {
    e.stopPropagation();
    onSelect([{ kind: 'seat', tableId, seatId }]);
    setDragState({ mode: 'moveSeat', tableId, seatId });
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    const nextZoom = Math.max(0.2, Math.min(2.4, zoom * factor));
    const wx = (mx - pan.x) / zoom;
    const wy = (my - pan.y) / zoom;
    setZoom(nextZoom);
    setPan({ x: mx - wx * nextZoom, y: my - wy * nextZoom });
  };

  const firstSel = selection.length === 1 ? selection[0] : null;
  const selectedTableSingle =
    firstSel?.kind === 'table'
      ? config.tables.find((t) => t.id === firstSel.id)
      : null;

  const selectedFixedSingle =
    firstSel?.kind === 'fixed'
      ? config.fixedElements.find((f) => f.id === firstSel.id && !f.locked && !lockAllFixed)
      : null;

  const activeHandleItem: (TableItem | FixedElement) | null = selectedTableSingle || selectedFixedSingle || null;
  const activeHandleKind: 'table' | 'fixed' | null = selectedTableSingle ? 'table' : selectedFixedSingle ? 'fixed' : null;

  const draggingRes = draggingResidentId ? residentsById.get(draggingResidentId) : null;
  const roomPolyPath = roomPolygon.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';
  const floorFill =
    house.room.floorStyle === 'oak' ? '#FAF5EE' : house.room.floorStyle === 'linoleum' ? '#F8FAFC' : '#F1F5F9';

  return (
    <div
      ref={containerRef}
      className="relative flex-1 h-full bg-slate-100 overflow-hidden touch-none select-none"
      onWheel={handleWheel}
    >
      {/* Multi-selection Align & Distribute Floating Bar */}
      {selection.length >= 2 && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg shadow-sm">
          <span className="text-[11px] font-semibold text-slate-500 px-1.5">{selection.length} sélect.</span>
          <div className="w-px h-4 bg-slate-200 mx-1" />
          <button type="button" onClick={() => alignSelected('left')} title="Aligner à gauche" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
            <AlignStartHorizontal className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => alignSelected('centerX')} title="Centrer horizontalement" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
            <AlignCenterHorizontal className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => alignSelected('right')} title="Aligner à droite" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
            <AlignEndHorizontal className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => alignSelected('top')} title="Aligner en haut" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
            <AlignStartVertical className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => alignSelected('centerY')} title="Centrer verticalement" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
            <AlignCenterVertical className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => alignSelected('bottom')} title="Aligner en bas" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
            <AlignEndVertical className="w-3.5 h-3.5" />
          </button>
          {selection.length >= 3 && (
            <>
              <div className="w-px h-4 bg-slate-200 mx-1" />
              <button type="button" onClick={() => alignSelected('distH')} title="Répartir horizontalement" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                <AlignHorizontalDistributeCenter className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => alignSelected('distV')} title="Répartir verticalement" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
                <AlignVerticalDistributeCenter className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <div className="w-px h-4 bg-slate-200 mx-1" />
          <button type="button" onClick={onDuplicateSelected} title="Dupliquer" className="p-1.5 rounded hover:bg-slate-100 text-slate-700">
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onDeleteSelected} title="Supprimer" className="p-1.5 rounded hover:bg-red-50 text-red-600">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Architectural SVG Canvas */}
      <svg
        className="w-full h-full cursor-default"
        onPointerDown={handleCanvasPointerDown}
      >
        <defs>
          <pattern id="grid50" width={50} height={50} patternUnits="userSpaceOnUse">
            <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#E2E8F0" strokeWidth={1} />
          </pattern>
          <pattern id="grid10" width={10} height={10} patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#F1F5F9" strokeWidth={0.7} />
          </pattern>
          <clipPath id="roomClipEditor">
            <path d={roomPolyPath} />
          </clipPath>
        </defs>

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Room shadow */}
          <path d={roomPolyPath} fill="rgba(15, 23, 42, 0.06)" transform="translate(8, 10)" pointerEvents="none" />

          {/* Room floor */}
          <path d={roomPolyPath} fill={floorFill} data-bg-floor="true" />
          {zoom > 0.65 && <path d={roomPolyPath} fill="url(#grid10)" pointerEvents="none" />}
          <path d={roomPolyPath} fill="url(#grid50)" pointerEvents="none" />

          {/* Clipped room interior: everything outside walls is cropped */}
          <g clipPath="url(#roomClipEditor)">
            {/* Kitchen zones rendered below tables */}
            {config.fixedElements
              .filter((el) => el.type === 'kitchen_zone')
              .map((el) => (
                <FixedElementSvg
                  key={el.id}
                  el={el}
                  selected={selection.some((s) => s.kind === 'fixed' && s.id === el.id)}
                  onPointerDown={handleFixedPointerDown}
                />
              ))}

            {/* Tables & Seats */}
            {config.tables.map((table) => {
              const isTableSelected = selection.some((s) => s.kind === 'table' && s.id === table.id);
              const selectedSeat = selection.find((s) => s.kind === 'seat' && s.tableId === table.id);
              const hlSeat = highlightedSeat?.tableId === table.id ? highlightedSeat.seatId : null;
              return (
                <TableShapeSvg
                  key={table.id}
                  table={table}
                  residentsById={residentsById}
                  selectedTable={isTableSelected}
                  selectedSeatId={selectedSeat?.kind === 'seat' ? selectedSeat.seatId : null}
                  highlightedSeatId={hlSeat}
                  showDimensions={showDimensions}
                  defaultPhotoRadius={config.photoRadius ?? 23}
                  onTablePointerDown={handleTablePointerDown}
                  onSeatPointerDown={handleSeatPointerDown}
                />
              );
            })}

            {/* Interior Fixed architectural elements */}
            {config.fixedElements
              .filter((el) => el.type !== 'kitchen_zone' && el.type !== 'door' && el.type !== 'window' && el.type !== 'bay_window')
              .map((el) => (
                <FixedElementSvg
                  key={el.id}
                  el={el}
                  selected={selection.some((s) => s.kind === 'fixed' && s.id === el.id)}
                  onPointerDown={handleFixedPointerDown}
                />
              ))}
          </g>

          {/* Room outer walls */}
          <path
            d={roomPolyPath}
            fill="none"
            stroke="#1E293B"
            strokeWidth={house.room.wallThickness || 16}
            strokeLinejoin="miter"
            pointerEvents="none"
          />

          {/* Wall openings (doors, windows, bay windows) rendered on walls */}
          {config.fixedElements
            .filter((el) => el.type === 'door' || el.type === 'window' || el.type === 'bay_window')
            .map((el) => (
              <FixedElementSvg
                key={el.id}
                el={el}
                selected={selection.some((s) => s.kind === 'fixed' && s.id === el.id)}
                onPointerDown={handleFixedPointerDown}
              />
            ))}

          {/* Room dimensions on walls */}
          {showDimensions && (
            <g pointerEvents="none">
              {roomPolygon.map((p1, idx) => {
                const p2 = roomPolygon[(idx + 1) % roomPolygon.length];
                const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
                const mx = (p1.x + p2.x) / 2;
                const my = (p1.y + p2.y) / 2;
                const nx = -(p2.y - p1.y) / (len || 1);
                const ny = (p2.x - p1.x) / (len || 1);
                const lx = mx - nx * 24;
                const ly = my - ny * 24;
                return (
                  <g key={idx} transform={`translate(${lx}, ${ly})`}>
                    <rect x={-28} y={-9} width={56} height={18} rx={3} fill="rgba(255,255,255,0.9)" stroke="#CBD5E1" strokeWidth={0.8} />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={600}
                      fill="#334155"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {(len / 100).toFixed(2)} m
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {/* Rotation & 8-Handle Resize Gizmo for single selected table or unlocked fixed element */}
          {activeHandleItem && activeHandleKind && (() => {
            const hw = activeHandleItem.width / 2;
            const hd = activeHandleItem.depth / 2;
            const inv = 1 / zoom;
            const edgeLen = 24 * inv;
            const edgeThick = 8 * inv;
            const cornerSize = 11 * inv;
            const startResize = (e: React.PointerEvent, handle: ResizeHandle) => {
              e.stopPropagation();
              const world = clientToWorld(e.clientX, e.clientY);
              setDragState({
                mode: 'resizeItem',
                kind: activeHandleKind,
                id: activeHandleItem.id,
                handle,
                startWorld: world,
                initialX: activeHandleItem.x,
                initialY: activeHandleItem.y,
                initialW: activeHandleItem.width,
                initialD: activeHandleItem.depth,
                rotation: activeHandleItem.rotation,
              });
            };
            const isResizingThis = dragState?.mode === 'resizeItem' && dragState.id === activeHandleItem.id;
            const isRotatingThis = dragState?.mode === 'rotateItem' && dragState.id === activeHandleItem.id;

            return (
              <g transform={`translate(${activeHandleItem.x}, ${activeHandleItem.y}) rotate(${activeHandleItem.rotation})`}>
                {/* Crisp selection frame */}
                <rect
                  x={-hw}
                  y={-hd}
                  width={activeHandleItem.width}
                  height={activeHandleItem.depth}
                  fill="none"
                  stroke="#0F766E"
                  strokeWidth={1.6 * inv}
                  strokeDasharray={`${4 * inv} ${3 * inv}`}
                  pointerEvents="none"
                />

                {/* Rotation stem & knob */}
                <line
                  x1={0}
                  y1={-hd - 6 * inv}
                  x2={0}
                  y2={-hd - 32 * inv}
                  stroke="#0F766E"
                  strokeWidth={1.6 * inv}
                  strokeDasharray={`${3 * inv} ${2 * inv}`}
                  pointerEvents="none"
                />
                <circle
                  cx={0}
                  cy={-hd - 38 * inv}
                  r={7.5 * inv}
                  fill="#0F766E"
                  stroke="#FFFFFF"
                  strokeWidth={2 * inv}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragState({
                      mode: 'rotateItem',
                      kind: activeHandleKind,
                      id: activeHandleItem.id,
                      center: { x: activeHandleItem.x, y: activeHandleItem.y },
                    });
                  }}
                />

                {/* 4 Edge handles: Width (W/E) & Depth (N/S) */}
                <g className="cursor-ns-resize" onPointerDown={(e) => startResize(e, 'n')}>
                  <rect x={-edgeLen * 0.7} y={-hd - edgeThick} width={edgeLen * 1.4} height={edgeThick * 2} fill="transparent" />
                  <rect
                    x={-edgeLen / 2}
                    y={-hd - edgeThick / 2}
                    width={edgeLen}
                    height={edgeThick}
                    rx={edgeThick / 2}
                    fill="#FFFFFF"
                    stroke="#0F766E"
                    strokeWidth={1.8 * inv}
                  />
                </g>
                <g className="cursor-ns-resize" onPointerDown={(e) => startResize(e, 's')}>
                  <rect x={-edgeLen * 0.7} y={hd - edgeThick} width={edgeLen * 1.4} height={edgeThick * 2} fill="transparent" />
                  <rect
                    x={-edgeLen / 2}
                    y={hd - edgeThick / 2}
                    width={edgeLen}
                    height={edgeThick}
                    rx={edgeThick / 2}
                    fill="#FFFFFF"
                    stroke="#0F766E"
                    strokeWidth={1.8 * inv}
                  />
                </g>
                <g className="cursor-ew-resize" onPointerDown={(e) => startResize(e, 'w')}>
                  <rect x={-hw - edgeThick} y={-edgeLen * 0.7} width={edgeThick * 2} height={edgeLen * 1.4} fill="transparent" />
                  <rect
                    x={-hw - edgeThick / 2}
                    y={-edgeLen / 2}
                    width={edgeThick}
                    height={edgeLen}
                    rx={edgeThick / 2}
                    fill="#FFFFFF"
                    stroke="#0F766E"
                    strokeWidth={1.8 * inv}
                  />
                </g>
                <g className="cursor-ew-resize" onPointerDown={(e) => startResize(e, 'e')}>
                  <rect x={hw - edgeThick} y={-edgeLen * 0.7} width={edgeThick * 2} height={edgeLen * 1.4} fill="transparent" />
                  <rect
                    x={hw - edgeThick / 2}
                    y={-edgeLen / 2}
                    width={edgeThick}
                    height={edgeLen}
                    rx={edgeThick / 2}
                    fill="#FFFFFF"
                    stroke="#0F766E"
                    strokeWidth={1.8 * inv}
                  />
                </g>

                {/* 4 Corner handles: Width + Depth together */}
                {(
                  [
                    ['nw', -hw, -hd, 'cursor-nwse-resize'],
                    ['ne', hw, -hd, 'cursor-nesw-resize'],
                    ['sw', -hw, hd, 'cursor-nesw-resize'],
                    ['se', hw, hd, 'cursor-nwse-resize'],
                  ] as [ResizeHandle, number, number, string][]
                ).map(([h, cx, cy, cursorCls]) => (
                  <g key={h} className={cursorCls} onPointerDown={(e) => startResize(e, h)}>
                    <rect
                      x={cx - cornerSize}
                      y={cy - cornerSize}
                      width={cornerSize * 2}
                      height={cornerSize * 2}
                      fill="transparent"
                    />
                    <rect
                      x={cx - cornerSize / 2}
                      y={cy - cornerSize / 2}
                      width={cornerSize}
                      height={cornerSize}
                      rx={2.5 * inv}
                      fill="#FFFFFF"
                      stroke="#0F766E"
                      strokeWidth={2 * inv}
                    />
                  </g>
                ))}

                {/* Live dimensions / angle badge while resizing or rotating */}
                {(isResizingThis || isRotatingThis) && (
                  <g
                    transform={`translate(0, ${hd + 24 * inv}) rotate(${-activeHandleItem.rotation})`}
                    pointerEvents="none"
                  >
                    <rect
                      x={-54 * inv}
                      y={-11 * inv}
                      width={108 * inv}
                      height={22 * inv}
                      rx={6 * inv}
                      fill="#0F172A"
                    />
                    <text
                      x={0}
                      y={4 * inv}
                      textAnchor="middle"
                      fontSize={11 * inv}
                      fontWeight={700}
                      fill="#FFFFFF"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {isRotatingThis
                        ? `${Math.round(activeHandleItem.rotation)}°`
                        : `${Math.round(activeHandleItem.width)} × ${Math.round(activeHandleItem.depth)} cm`}
                    </text>
                  </g>
                )}
              </g>
            );
          })()}

          {/* Room polygon vertex editing handles */}
          {editRoomShape &&
            house.room.shapeMode === 'polygon' &&
            roomPolygon.map((pt, idx) => {
              const next = roomPolygon[(idx + 1) % roomPolygon.length];
              const mid = { x: (pt.x + next.x) / 2, y: (pt.y + next.y) / 2 };
              return (
                <g key={idx}>
                  {/* Midpoint add-vertex button */}
                  <circle
                    cx={mid.x}
                    cy={mid.y}
                    r={7}
                    fill="#FFFFFF"
                    stroke="#0284C7"
                    strokeWidth={2}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const copy = [...roomPolygon];
                      copy.splice(idx + 1, 0, { x: Math.round(mid.x), y: Math.round(mid.y) });
                      onUpdateRoomPoints(copy);
                    }}
                  />
                  {/* Draggable corner vertex */}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={10}
                    fill="#0F766E"
                    stroke="#FFFFFF"
                    strokeWidth={2.5}
                    className="cursor-move"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragState({ mode: 'moveRoomVertex', index: idx });
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (roomPolygon.length > 3) {
                        onUpdateRoomPoints(roomPolygon.filter((_, i) => i !== idx));
                      }
                    }}
                  />
                </g>
              );
            })}

          {/* Marquee selection box */}
          {dragState?.mode === 'marquee' && (
            <rect
              x={Math.min(dragState.startWorld.x, dragState.currWorld.x)}
              y={Math.min(dragState.startWorld.y, dragState.currWorld.y)}
              width={Math.abs(dragState.currWorld.x - dragState.startWorld.x)}
              height={Math.abs(dragState.currWorld.y - dragState.startWorld.y)}
              fill="rgba(15, 118, 110, 0.1)"
              stroke="#0F766E"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              pointerEvents="none"
            />
          )}
        </g>
      </svg>

      {/* Bottom Floating Canvas Toolbar */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-xl shadow-sm">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.2, z * 0.85))}
          className="p-1.5 rounded-md hover:bg-slate-100 text-slate-700"
          title="Dézoomer"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="text-xs font-mono-nums font-semibold text-slate-700 w-12 text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.4, z * 1.15))}
          className="p-1.5 rounded-md hover:bg-slate-100 text-slate-700"
          title="Zoomer"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={fitView}
          className="p-1.5 rounded-md hover:bg-slate-100 text-slate-700"
          title="Ajuster la vue à la salle"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-slate-200 mx-1" />

        <button
          type="button"
          onClick={() => setSnapEnabled((s) => !s)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
            snapEnabled ? 'bg-teal-50 text-teal-800 border border-teal-200' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
          Aimant
        </button>

        <button
          type="button"
          onClick={() => setShowDimensions((s) => !s)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
            showDimensions ? 'bg-teal-50 text-teal-800 border border-teal-200' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Ruler className="w-3.5 h-3.5" />
          Cotes
        </button>

        <button
          type="button"
          onClick={() => setLockAllFixed((s) => !s)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
            lockAllFixed ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'text-slate-600 hover:bg-slate-100'
          }`}
          title="Verrouiller ou déverrouiller tous les éléments fixes"
        >
          {lockAllFixed ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          Fixes
        </button>

        <div className="w-px h-5 bg-slate-200 mx-1" />

        <div
          className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-50 border border-slate-200"
          title="Taille du cercle photo des résidents"
        >
          <User className="w-3.5 h-3.5 text-teal-700" />
          <button
            type="button"
            onClick={() =>
              onUpdateConfig(
                (c) => ({
                  ...c,
                  photoRadius: Math.max(12, (c.photoRadius ?? 23) - 2),
                  updatedAt: new Date().toISOString(),
                }),
                true,
              )
            }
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
            onClick={() =>
              onUpdateConfig(
                (c) => ({
                  ...c,
                  photoRadius: Math.min(48, (c.photoRadius ?? 23) + 2),
                  updatedAt: new Date().toISOString(),
                }),
                true,
              )
            }
            className="p-1 rounded hover:bg-slate-200/70 text-slate-700"
            title="Agrandir la taille des photos"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>

        <div className="w-px h-5 bg-slate-200 mx-1" />

        <button
          type="button"
          onClick={onSwitchTo3D}
          className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <Box className="w-3.5 h-3.5" />
          Vue 3D
        </button>
      </div>

      {/* Dragging Resident Ghost Pill */}
      {draggingRes && pointerClient && (
        <div
          className="fixed z-50 pointer-events-none flex items-center gap-2 px-3 py-1.5 bg-white border-2 border-teal-600 rounded-full shadow-lg"
          style={{ left: pointerClient.x + 12, top: pointerClient.y - 16 }}
        >
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
            style={{ backgroundColor: draggingRes.color }}
          >
            {getInitials(draggingRes.firstName, draggingRes.lastName)}
          </div>
          <span className="text-xs font-semibold text-slate-900">
            {draggingRes.firstName} {draggingRes.lastName}
          </span>
        </div>
      )}

      {/* Subtle shortcut hint */}
      <div className="absolute bottom-4 right-4 hidden xl:block text-[11px] text-slate-500 bg-white/85 px-2.5 py-1 rounded-md border border-slate-200 pointer-events-none">
        Shift + glisser : sélection multiple · Molette : zoom · Glisser fond : déplacer la vue
      </div>
    </div>
  );
}
