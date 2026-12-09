import React from 'react';
import {
  Accessibility,
  BookmarkPlus,
  Copy,
  FlipHorizontal2,
  Lock,
  Plus,
  RotateCw,
  Trash2,
  Unlock,
  UserMinus,
} from 'lucide-react';
import { TABLE_FINISH_COLORS } from '../data/defaults';
import {
  FixedElement,
  FloorStyle,
  House,
  Resident,
  RoomConfiguration,
  Seat,
  SeatType,
  SelectionItem,
  TableItem,
} from '../types/plan';

interface InspectorPanelProps {
  house: House;
  config: RoomConfiguration;
  residents: Resident[];
  selection: SelectionItem[];
  editRoomShape: boolean;
  onToggleEditRoomShape: () => void;
  onUpdateRoom: (updater: (room: House['room']) => House['room']) => void;
  onUpdateTable: (tableId: string, updater: (t: TableItem) => TableItem) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onSaveTableAsTemplate: (table: TableItem) => void;
  onUpdateSeat: (tableId: string, seatId: string, updater: (s: Seat) => Seat) => void;
  onAddSeat: (tableId: string, type: SeatType) => void;
  onDeleteSeat: (tableId: string, seatId: string) => void;
  onAssignResident: (tableId: string, seatId: string, residentId: string | null) => void;
  onUpdateFixed: (id: string, updater: (el: FixedElement) => FixedElement) => void;
  onUpdatePhotoRadius: (radius: number) => void;
  onSelect: (sel: SelectionItem[]) => void;
}

export function InspectorPanel({
  house,
  config,
  residents,
  selection,
  editRoomShape,
  onToggleEditRoomShape,
  onUpdateRoom,
  onUpdateTable,
  onDuplicateSelected,
  onDeleteSelected,
  onSaveTableAsTemplate,
  onUpdateSeat,
  onAddSeat,
  onDeleteSeat,
  onAssignResident,
  onUpdateFixed,
  onUpdatePhotoRadius,
  onSelect,
}: InspectorPanelProps) {
  const single = selection.length === 1 ? selection[0] : null;
  const selectedTable = single?.kind === 'table' ? config.tables.find((t) => t.id === single.id) : null;
  const selectedFixed = single?.kind === 'fixed' ? config.fixedElements.find((f) => f.id === single.id) : null;
  const selectedSeatParent =
    single?.kind === 'seat' ? config.tables.find((t) => t.id === single.tableId) : null;
  const selectedSeat =
    single?.kind === 'seat' && selectedSeatParent
      ? selectedSeatParent.seats.find((s) => s.id === single.seatId)
      : null;

  const totalSeats = config.tables.reduce((acc, t) => acc + t.seats.length, 0);
  const occupiedSeats = config.tables.reduce(
    (acc, t) => acc + t.seats.filter((s) => Boolean(s.residentId)).length,
    0,
  );
  const assignedIds = new Set(
    config.tables.flatMap((t) => t.seats.map((s) => s.residentId).filter(Boolean) as string[]),
  );

  return (
    <aside className="w-[288px] shrink-0 bg-white border-l border-slate-200 flex flex-col h-full overflow-y-auto no-print">
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <h2 className="text-xs font-bold text-slate-800">
          {selection.length > 1
            ? `Sélection multiple (${selection.length})`
            : selectedTable
              ? 'Propriétés de la table'
              : selectedSeat
                ? 'Propriétés de la place'
                : selectedFixed
                  ? 'Élément fixe'
                  : 'Propriétés de la salle'}
        </h2>
      </div>

      <div className="p-4 space-y-5 text-xs">
        {/* Multi-selection summary */}
        {selection.length > 1 && (
          <div className="space-y-3">
            <p className="text-slate-600">
              {selection.length} éléments sélectionnés. Utilisez la barre d’alignement en haut du plan ou agissez sur le groupe :
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onDuplicateSelected}
                className="flex-1 py-2 px-3 rounded-md border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                Dupliquer
              </button>
              <button
                type="button"
                onClick={onDeleteSelected}
                className="flex-1 py-2 px-3 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 font-semibold text-red-700 flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Supprimer
              </button>
            </div>
          </div>
        )}

        {/* Room Properties (nothing selected) */}
        {selection.length === 0 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Largeur (cm)</span>
                <input
                  type="number"
                  min={250}
                  max={3000}
                  step={10}
                  value={house.room.width}
                  onChange={(e) => {
                    const w = Math.max(250, Number(e.target.value) || 250);
                    onUpdateRoom((r) => ({
                      ...r,
                      width: w,
                      points:
                        r.shapeMode === 'rectangle'
                          ? [
                              { x: 0, y: 0 },
                              { x: w, y: 0 },
                              { x: w, y: r.depth },
                              { x: 0, y: r.depth },
                            ]
                          : r.points,
                    }));
                  }}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums focus:outline-none focus:border-teal-600"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Profondeur (cm)</span>
                <input
                  type="number"
                  min={250}
                  max={3000}
                  step={10}
                  value={house.room.depth}
                  onChange={(e) => {
                    const d = Math.max(250, Number(e.target.value) || 250);
                    onUpdateRoom((r) => ({
                      ...r,
                      depth: d,
                      points:
                        r.shapeMode === 'rectangle'
                          ? [
                              { x: 0, y: 0 },
                              { x: r.width, y: 0 },
                              { x: r.width, y: d },
                              { x: 0, y: d },
                            ]
                          : r.points,
                    }));
                  }}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums focus:outline-none focus:border-teal-600"
                />
              </label>
            </div>

            <div>
              <span className="text-[11px] font-medium text-slate-500 block mb-1.5">Forme de la pièce</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateRoom((r) => ({
                      ...r,
                      shapeMode: 'rectangle',
                      points: [
                        { x: 0, y: 0 },
                        { x: r.width, y: 0 },
                        { x: r.width, y: r.depth },
                        { x: 0, y: r.depth },
                      ],
                    }))
                  }
                  className={`py-1.5 rounded text-[11px] font-semibold ${
                    house.room.shapeMode === 'rectangle' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Rectangulaire
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateRoom((r) => ({
                      ...r,
                      shapeMode: 'polygon',
                      points:
                        r.points.length >= 3
                          ? r.points
                          : [
                              { x: 0, y: 0 },
                              { x: r.width, y: 0 },
                              { x: r.width, y: r.depth },
                              { x: 0, y: r.depth },
                            ],
                    }))
                  }
                  className={`py-1.5 rounded text-[11px] font-semibold ${
                    house.room.shapeMode === 'polygon' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Personnalisée
                </button>
              </div>
              {house.room.shapeMode === 'polygon' && (
                <button
                  type="button"
                  onClick={onToggleEditRoomShape}
                  className={`mt-2 w-full py-2 px-3 rounded-md font-semibold border transition-colors ${
                    editRoomShape
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {editRoomShape ? 'Terminer les murs' : 'Modifier les sommets sur le plan'}
                </button>
              )}
            </div>

            <div>
              <span className="text-[11px] font-medium text-slate-500 block mb-1.5">Revêtement de sol</span>
              <select
                value={house.room.floorStyle}
                onChange={(e) => onUpdateRoom((r) => ({ ...r, floorStyle: e.target.value as FloorStyle }))}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white focus:outline-none focus:border-teal-600"
              >
                <option value="oak">Parquet chêne chaleureux</option>
                <option value="linoleum">Sol souple médical clair</option>
                <option value="tile">Carrelage grès cérame</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-slate-500">Taille des cercles photo</span>
                <span className="font-mono-nums font-semibold text-slate-700">{config.photoRadius ?? 23} cm</span>
              </div>
              <input
                type="range"
                min={12}
                max={48}
                step={1}
                value={config.photoRadius ?? 23}
                onChange={(e) => onUpdatePhotoRadius(Number(e.target.value))}
                className="w-full accent-teal-700"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="text-[11px] font-semibold text-slate-500">Résumé de la configuration</div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Tables installées</span>
                <span className="font-mono-nums font-semibold text-slate-900">{config.tables.length}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Places totales</span>
                <span className="font-mono-nums font-semibold text-slate-900">{totalSeats}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Résidents placés</span>
                <span className="font-mono-nums font-semibold text-teal-700">
                  {occupiedSeats} / {totalSeats}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-600">Éléments fixes</span>
                <span className="font-mono-nums font-semibold text-slate-900">{config.fixedElements.length}</span>
              </div>
            </div>
          </div>
        )}

        {/* Table Inspector */}
        {selectedTable && (
          <div className="space-y-4">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-500">Nom de la table</span>
              <input
                type="text"
                value={selectedTable.name}
                onChange={(e) => onUpdateTable(selectedTable.id, (t) => ({ ...t, name: e.target.value }))}
                className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-medium focus:outline-none focus:border-teal-600"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Largeur (cm)</span>
                <input
                  type="number"
                  min={50}
                  max={500}
                  value={Math.round(selectedTable.width)}
                  onChange={(e) =>
                    onUpdateTable(selectedTable.id, (t) => ({ ...t, width: Math.max(50, Number(e.target.value) || 50) }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums focus:outline-none focus:border-teal-600"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Profondeur (cm)</span>
                <input
                  type="number"
                  min={50}
                  max={500}
                  value={Math.round(selectedTable.depth)}
                  onChange={(e) =>
                    onUpdateTable(selectedTable.id, (t) => ({ ...t, depth: Math.max(50, Number(e.target.value) || 50) }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums focus:outline-none focus:border-teal-600"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Position X (cm)</span>
                <input
                  type="number"
                  value={Math.round(selectedTable.x)}
                  onChange={(e) =>
                    onUpdateTable(selectedTable.id, (t) => ({ ...t, x: Number(e.target.value) || 0 }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums focus:outline-none focus:border-teal-600"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Position Y (cm)</span>
                <input
                  type="number"
                  value={Math.round(selectedTable.y)}
                  onChange={(e) =>
                    onUpdateTable(selectedTable.id, (t) => ({ ...t, y: Number(e.target.value) || 0 }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums focus:outline-none focus:border-teal-600"
                />
              </label>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-slate-500">Orientation</span>
                <span className="font-mono-nums text-slate-700 font-semibold">{Math.round(selectedTable.rotation)}°</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={359}
                  value={((selectedTable.rotation % 360) + 360) % 360}
                  onChange={(e) =>
                    onUpdateTable(selectedTable.id, (t) => ({ ...t, rotation: Number(e.target.value) }))
                  }
                  className="flex-1 accent-teal-700"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTable(selectedTable.id, (t) => ({ ...t, rotation: (t.rotation + 45) % 360 }))
                  }
                  className="p-1.5 rounded border border-slate-200 hover:bg-slate-50"
                  title="Pivoter +45°"
                >
                  <RotateCw className="w-3.5 h-3.5 text-slate-600" />
                </button>
              </div>
            </div>

            <div>
              <span className="text-[11px] font-medium text-slate-500 block mb-1.5">Finition du plateau</span>
              <div className="flex items-center gap-2">
                {TABLE_FINISH_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.label}
                    onClick={() => onUpdateTable(selectedTable.id, (t) => ({ ...t, color: c.hex }))}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      selectedTable.color === c.hex ? 'border-teal-700 scale-110' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            {/* Seats management */}
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600">
                  Places assises ({selectedTable.seats.length})
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => onAddSeat(selectedTable.id, 'chair')}
                    className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    Chaise
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddSeat(selectedTable.id, 'wheelchair')}
                    className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-[11px] font-semibold text-amber-800 flex items-center gap-1"
                  >
                    <Accessibility className="w-3 h-3" />
                    PMR
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {selectedTable.seats.map((seat, idx) => {
                  const res = seat.residentId ? residents.find((r) => r.id === seat.residentId) : null;
                  return (
                    <div
                      key={seat.id}
                      onClick={() => onSelect([{ kind: 'seat', tableId: selectedTable.id, seatId: seat.id }])}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-md border border-slate-200 hover:border-teal-600 cursor-pointer bg-slate-50/60"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 truncate">
                          Place {idx + 1} · {seat.type === 'wheelchair' ? 'PMR' : 'Chaise'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {res ? `${res.firstName} ${res.lastName}` : 'Place libre'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSeat(selectedTable.id, seat.id);
                        }}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title="Supprimer cette place"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2">
              <button
                type="button"
                onClick={() => onSaveTableAsTemplate(selectedTable)}
                className="w-full py-2 px-3 rounded-md border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 flex items-center justify-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-teal-700" />
                Enregistrer dans la bibliothèque
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onDuplicateSelected}
                  className="flex-1 py-2 px-3 rounded-md border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Dupliquer
                </button>
                <button
                  type="button"
                  onClick={onDeleteSelected}
                  className="flex-1 py-2 px-3 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 font-semibold text-red-700 flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Supprimer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Seat Inspector */}
        {selectedSeat && selectedSeatParent && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-medium">Table : {selectedSeatParent.name}</span>
              <button
                type="button"
                onClick={() => onSelect([{ kind: 'table', id: selectedSeatParent.id }])}
                className="text-teal-700 font-semibold hover:underline"
              >
                Voir table
              </button>
            </div>

            <div>
              <span className="text-[11px] font-medium text-slate-500 block mb-1.5">Type d’assise</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSeat(selectedSeatParent.id, selectedSeat.id, (s) => ({ ...s, type: 'chair' }))
                  }
                  className={`py-1.5 rounded text-[11px] font-semibold ${
                    selectedSeat.type === 'chair' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Chaise
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSeat(selectedSeatParent.id, selectedSeat.id, (s) => ({ ...s, type: 'wheelchair' }))
                  }
                  className={`py-1.5 rounded text-[11px] font-semibold ${
                    selectedSeat.type === 'wheelchair' ? 'bg-white text-amber-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Fauteuil PMR
                </button>
              </div>
            </div>

            <div>
              <span className="text-[11px] font-medium text-slate-500 block mb-1">Résident affecté</span>
              <div className="flex gap-1.5">
                <select
                  value={selectedSeat.residentId || ''}
                  onChange={(e) =>
                    onAssignResident(selectedSeatParent.id, selectedSeat.id, e.target.value || null)
                  }
                  className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-md bg-white focus:outline-none focus:border-teal-600"
                >
                  <option value="">— Place libre —</option>
                  {residents.map((r) => {
                    const placedElsewhere = assignedIds.has(r.id) && selectedSeat.residentId !== r.id;
                    return (
                      <option key={r.id} value={r.id}>
                        {r.firstName} {r.lastName}
                        {placedElsewhere ? ' (déjà placé)' : ''}
                      </option>
                    );
                  })}
                </select>
                {selectedSeat.residentId && (
                  <button
                    type="button"
                    onClick={() => onAssignResident(selectedSeatParent.id, selectedSeat.id, null)}
                    className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 text-slate-600"
                    title="Libérer la place"
                  >
                    <UserMinus className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Décalage X (cm)</span>
                <input
                  type="number"
                  value={Math.round(selectedSeat.x)}
                  onChange={(e) =>
                    onUpdateSeat(selectedSeatParent.id, selectedSeat.id, (s) => ({
                      ...s,
                      x: Number(e.target.value) || 0,
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Décalage Y (cm)</span>
                <input
                  type="number"
                  value={Math.round(selectedSeat.y)}
                  onChange={(e) =>
                    onUpdateSeat(selectedSeatParent.id, selectedSeat.id, (s) => ({
                      ...s,
                      y: Number(e.target.value) || 0,
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums"
                />
              </label>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-slate-500">Orientation</span>
                <span className="font-mono-nums font-semibold text-slate-700">{Math.round(selectedSeat.angle)}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={359}
                value={((selectedSeat.angle % 360) + 360) % 360}
                onChange={(e) =>
                  onUpdateSeat(selectedSeatParent.id, selectedSeat.id, (s) => ({
                    ...s,
                    angle: Number(e.target.value),
                  }))
                }
                className="w-full accent-teal-700"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-slate-500">Taille du cercle photo</span>
                <div className="flex items-center gap-2">
                  {selectedSeat.photoRadius !== undefined && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSeat(selectedSeatParent.id, selectedSeat.id, (s) => ({
                          ...s,
                          photoRadius: undefined,
                        }))
                      }
                      className="text-[10px] text-teal-700 hover:underline font-medium"
                    >
                      Défaut
                    </button>
                  )}
                  <span className="font-mono-nums font-semibold text-slate-700">
                    {selectedSeat.photoRadius ?? config.photoRadius ?? 23} cm
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={12}
                max={48}
                step={1}
                value={selectedSeat.photoRadius ?? config.photoRadius ?? 23}
                onChange={(e) =>
                  onUpdateSeat(selectedSeatParent.id, selectedSeat.id, (s) => ({
                    ...s,
                    photoRadius: Number(e.target.value),
                  }))
                }
                className="w-full accent-teal-700"
              />
            </div>

            <button
              type="button"
              onClick={() => onDeleteSeat(selectedSeatParent.id, selectedSeat.id)}
              className="w-full py-2 px-3 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 font-semibold text-red-700 flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Supprimer cette place
            </button>
          </div>
        )}

        {/* Fixed Element Inspector */}
        {selectedFixed && (
          <div className="space-y-4">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-500">Libellé</span>
              <input
                type="text"
                value={selectedFixed.label}
                onChange={(e) => onUpdateFixed(selectedFixed.id, (el) => ({ ...el, label: e.target.value }))}
                className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-medium"
              />
            </label>

            <button
              type="button"
              onClick={() => onUpdateFixed(selectedFixed.id, (el) => ({ ...el, locked: !el.locked }))}
              className={`w-full py-2 px-3 rounded-md border font-semibold flex items-center justify-center gap-2 ${
                selectedFixed.locked
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {selectedFixed.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              {selectedFixed.locked ? 'Élément verrouillé (cliquer pour déverrouiller)' : 'Verrouiller l’élément'}
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Largeur (cm)</span>
                <input
                  type="number"
                  min={10}
                  value={Math.round(selectedFixed.width)}
                  onChange={(e) =>
                    onUpdateFixed(selectedFixed.id, (el) => ({
                      ...el,
                      width: Math.max(10, Number(e.target.value) || 10),
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Profondeur (cm)</span>
                <input
                  type="number"
                  min={10}
                  value={Math.round(selectedFixed.depth)}
                  onChange={(e) =>
                    onUpdateFixed(selectedFixed.id, (el) => ({
                      ...el,
                      depth: Math.max(10, Number(e.target.value) || 10),
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Position X (cm)</span>
                <input
                  type="number"
                  value={Math.round(selectedFixed.x)}
                  onChange={(e) =>
                    onUpdateFixed(selectedFixed.id, (el) => ({ ...el, x: Number(e.target.value) || 0 }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-500">Position Y (cm)</span>
                <input
                  type="number"
                  value={Math.round(selectedFixed.y)}
                  onChange={(e) =>
                    onUpdateFixed(selectedFixed.id, (el) => ({ ...el, y: Number(e.target.value) || 0 }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono-nums"
                />
              </label>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-slate-500">Orientation</span>
                <span className="font-mono-nums font-semibold text-slate-700">{Math.round(selectedFixed.rotation)}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={359}
                value={((selectedFixed.rotation % 360) + 360) % 360}
                onChange={(e) =>
                  onUpdateFixed(selectedFixed.id, (el) => ({ ...el, rotation: Number(e.target.value) }))
                }
                className="w-full accent-teal-700"
              />
            </div>

            {selectedFixed.type === 'door' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateFixed(selectedFixed.id, (el) => ({ ...el, flipSwing: !el.flipSwing }))
                }
                className="w-full py-2 px-3 rounded-md border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 flex items-center justify-center gap-1.5"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                Inverser le sens d’ouverture
              </button>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onDuplicateSelected}
                className="flex-1 py-2 px-3 rounded-md border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                Dupliquer
              </button>
              <button
                type="button"
                onClick={onDeleteSelected}
                className="flex-1 py-2 px-3 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 font-semibold text-red-700 flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Supprimer
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
