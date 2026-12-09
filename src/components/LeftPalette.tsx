import React, { useState } from 'react';
import {
  Accessibility,
  Building2,
  Circle,
  Lock,
  Plus,
  Search,
  Sparkles,
  Square,
  Users,
} from 'lucide-react';
import { FIXED_ELEMENT_CATALOG } from '../data/defaults';
import {
  CustomTableTemplate,
  FixedElementType,
  Resident,
  TableShapeType,
} from '../types/plan';
import { getInitials } from '../utils/geometry';

interface LeftPaletteProps {
  residents: Resident[];
  assignedResidentIds: Set<string>;
  customTemplates: CustomTableTemplate[];
  activeHouseName: string;
  onAddTable: (shape: TableShapeType, template?: CustomTableTemplate) => void;
  onAddFixedElement: (type: FixedElementType) => void;
  onOpenCustomTableEditor: () => void;
  onDragResidentStart: (residentId: string, e: React.PointerEvent) => void;
  onAssignResidentToSelectedSeat?: (residentId: string) => void;
  hasSelectedSeat: boolean;
}

export function LeftPalette({
  residents,
  assignedResidentIds,
  customTemplates,
  activeHouseName,
  onAddTable,
  onAddFixedElement,
  onOpenCustomTableEditor,
  onDragResidentStart,
  onAssignResidentToSelectedSeat,
  hasSelectedSeat,
}: LeftPaletteProps) {
  const [tab, setTab] = useState<'tables' | 'architecture' | 'residents'>('tables');
  const [search, setSearch] = useState('');
  const [residentFilter, setResidentFilter] = useState<'all' | 'unassigned'>('all');

  const filteredResidents = residents.filter((r) => {
    const matchesSearch = `${r.firstName} ${r.lastName}`.toLowerCase().includes(search.toLowerCase());
    const isAssigned = assignedResidentIds.has(r.id);
    if (residentFilter === 'unassigned' && isAssigned) return false;
    return matchesSearch;
  });

  const unassignedCount = residents.filter((r) => !assignedResidentIds.has(r.id)).length;

  return (
    <aside className="w-[272px] shrink-0 bg-white border-r border-slate-200 flex flex-col h-full select-none no-print">
      {/* Segmented tabs */}
      <div className="p-2.5 border-b border-slate-200 bg-slate-50/70">
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('tables')}
            className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'tables' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tables
          </button>
          <button
            type="button"
            onClick={() => setTab('architecture')}
            className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'architecture' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Salle
          </button>
          <button
            type="button"
            onClick={() => setTab('residents')}
            className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'residents' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Résidents
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {tab === 'tables' && (
          <>
            <div>
              <div className="text-xs font-semibold text-slate-500 mb-2">Formes standards</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onAddTable('square')}
                  className="flex flex-col items-center gap-1.5 p-2.5 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 transition-colors text-left"
                >
                  <Square className="w-5 h-5 text-slate-600" />
                  <span className="text-xs font-medium text-slate-800">Carrée</span>
                  <span className="text-[11px] text-slate-500 font-mono-nums">90×90 cm</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddTable('rectangle')}
                  className="flex flex-col items-center gap-1.5 p-2.5 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 transition-colors text-left"
                >
                  <div className="w-7 h-4 border-2 border-slate-600 rounded-[2px]" />
                  <span className="text-xs font-medium text-slate-800">Rectangulaire</span>
                  <span className="text-[11px] text-slate-500 font-mono-nums">160×85 cm</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddTable('round')}
                  className="flex flex-col items-center gap-1.5 p-2.5 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 transition-colors text-left"
                >
                  <Circle className="w-5 h-5 text-slate-600" />
                  <span className="text-xs font-medium text-slate-800">Ronde</span>
                  <span className="text-[11px] text-slate-500 font-mono-nums">Ø 120 cm</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddTable('oval')}
                  className="flex flex-col items-center gap-1.5 p-2.5 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 transition-colors text-left"
                >
                  <div className="w-7 h-4 border-2 border-slate-600 rounded-full" />
                  <span className="text-xs font-medium text-slate-800">Ovale</span>
                  <span className="text-[11px] text-slate-500 font-mono-nums">190×105 cm</span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-500">Tables PMR & modèles</span>
                <button
                  type="button"
                  onClick={onOpenCustomTableEditor}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Dessiner
                </button>
              </div>

              <div className="space-y-2">
                {customTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onAddTable(tpl.shape, tpl)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 transition-colors text-left"
                  >
                    <div className="w-11 h-9 rounded bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                      {tpl.shape === 'pmr' ? (
                        <img
                          src={`${import.meta.env.BASE_URL}images/table-pmr.png`}
                          alt={tpl.name}
                          className="w-full h-full object-contain p-0.5"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <Accessibility className="w-4 h-4 text-amber-600" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-800 truncate">{tpl.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono-nums">
                        {tpl.defaultWidth}×{tpl.defaultDepth} cm · {tpl.defaultSeats.length} pl.
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenCustomTableEditor}
              className="w-full py-2.5 px-3 rounded-lg border border-dashed border-slate-300 hover:border-teal-600 hover:bg-teal-50/30 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-teal-700" />
              Créer une forme sur mesure
            </button>
          </>
        )}

        {tab === 'architecture' && (
          <div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-3">
              <Building2 className="w-3.5 h-3.5" />
              <span>Éléments fixes de la salle</span>
            </div>
            <div className="space-y-1.5">
              {FIXED_ELEMENT_CATALOG.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => onAddFixedElement(item.type)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-slate-50 transition-colors text-left"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-800">{item.label}</div>
                    <div className="text-[11px] text-slate-500 font-mono-nums">
                      {item.defaultWidth}×{item.defaultDepth} cm
                    </div>
                  </div>
                  <Plus className="w-4 h-4 text-slate-400" />
                </button>
              ))}
            </div>
            <div className="mt-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
              <span>Les éléments fixes peuvent être verrouillés depuis la barre d’outils pour éviter tout déplacement involontaire.</span>
            </div>
          </div>
        )}

        {tab === 'residents' && (
          <div className="space-y-3">
            <div>
              <div className="text-xs font-semibold text-slate-800 truncate">{activeHouseName}</div>
              <div className="text-[11px] text-slate-500">
                {unassignedCount} non affecté{unassignedCount > 1 ? 's' : ''} sur {residents.length}
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un résident..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setResidentFilter('all')}
                className={`py-1 text-[11px] font-medium rounded ${
                  residentFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Tous ({residents.length})
              </button>
              <button
                type="button"
                onClick={() => setResidentFilter('unassigned')}
                className={`py-1 text-[11px] font-medium rounded ${
                  residentFilter === 'unassigned' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Libres ({unassignedCount})
              </button>
            </div>

            <p className="text-[11px] text-slate-500">
              Glissez un résident vers une place du plan{hasSelectedSeat ? ' ou cliquez pour l’affecter à la place sélectionnée' : ''}.
            </p>

            {filteredResidents.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                <Users className="w-5 h-5 mx-auto mb-1 text-slate-400" />
                Aucun résident trouvé
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredResidents.map((res) => {
                  const isAssigned = assignedResidentIds.has(res.id);
                  return (
                    <div
                      key={res.id}
                      onPointerDown={(e) => onDragResidentStart(res.id, e)}
                      onClick={() => {
                        if (hasSelectedSeat && onAssignResidentToSelectedSeat) {
                          onAssignResidentToSelectedSeat(res.id);
                        }
                      }}
                      className={`flex items-center gap-2.5 p-2 rounded-lg border transition-colors cursor-grab active:cursor-grabbing ${
                        isAssigned
                          ? 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
                          : 'border-slate-200 bg-white hover:border-teal-600 hover:bg-teal-50/30'
                      }`}
                    >
                      <div
                        className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-[11px] font-bold text-white overflow-hidden"
                        style={{ backgroundColor: res.color }}
                      >
                        {res.photo ? (
                          <img src={res.photo} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          getInitials(res.firstName, res.lastName)
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          {res.firstName} {res.lastName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {isAssigned ? 'Placé' : 'Disponible'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
