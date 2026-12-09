import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Check } from 'lucide-react';
import { House, Resident, RoomConfiguration } from '../types/plan';
import { getRoomBounds, getRoomPolygon } from '../utils/geometry';
import { FixedElementSvg, TableShapeSvg } from './TableShapeSvg';

interface CompareViewProps {
  house: House;
  configurations: RoomConfiguration[];
  residents: Resident[];
  onActivateConfig: (configId: string) => void;
}

function ConfigMiniPlan({
  house,
  config,
  residentsById,
}: {
  house: House;
  config: RoomConfiguration;
  residentsById: Map<string, Resident>;
}) {
  const poly = getRoomPolygon(house.room);
  const bounds = getRoomBounds(house.room);
  const polyPath = poly.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';
  const pad = 65;

  const clipId = `cmp_clip_${config.id}`;

  return (
    <svg
      viewBox={`${bounds.minX - pad} ${bounds.minY - pad} ${bounds.width + pad * 2} ${bounds.depth + pad * 2}`}
      className="w-full h-72 bg-slate-50 rounded-lg border border-slate-200"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={polyPath} />
        </clipPath>
      </defs>
      <path d={polyPath} fill="#FAF5EE" />
      <g clipPath={`url(#${clipId})`}>
        {config.fixedElements
          .filter((f) => f.type === 'kitchen_zone')
          .map((f) => (
            <FixedElementSvg key={f.id} el={f} />
          ))}
        {config.tables.map((t) => (
          <TableShapeSvg
            key={t.id}
            table={t}
            residentsById={residentsById}
            showDimensions={false}
            showResidentPhotos={true}
            defaultPhotoRadius={config.photoRadius ?? 23}
          />
        ))}
        {config.fixedElements
          .filter((f) => f.type !== 'kitchen_zone' && f.type !== 'door' && f.type !== 'window' && f.type !== 'bay_window')
          .map((f) => (
            <FixedElementSvg key={f.id} el={f} />
          ))}
      </g>
      <path d={polyPath} fill="none" stroke="#1E293B" strokeWidth={house.room.wallThickness || 16} />
      {config.fixedElements
        .filter((f) => f.type === 'door' || f.type === 'window' || f.type === 'bay_window')
        .map((f) => (
          <FixedElementSvg key={f.id} el={f} />
        ))}
    </svg>
  );
}

export function CompareView({ house, configurations, residents, onActivateConfig }: CompareViewProps) {
  const [leftId, setLeftId] = useState(configurations[0]?.id || '');
  const [rightId, setRightId] = useState(configurations[1]?.id || configurations[0]?.id || '');

  const leftCfg = configurations.find((c) => c.id === leftId) || configurations[0];
  const rightCfg = configurations.find((c) => c.id === rightId) || configurations[0];
  const residentsById = useMemo(() => new Map(residents.map((r) => [r.id, r])), [residents]);

  const summarize = (cfg?: RoomConfiguration) => {
    if (!cfg) return { tables: 0, seats: 0, pmr: 0, occupied: 0 };
    const seats = cfg.tables.reduce((a, t) => a + t.seats.length, 0);
    const pmr = cfg.tables.reduce((a, t) => a + t.seats.filter((s) => s.type === 'wheelchair').length, 0);
    const occupied = cfg.tables.reduce((a, t) => a + t.seats.filter((s) => Boolean(s.residentId)).length, 0);
    return { tables: cfg.tables.length, seats, pmr, occupied };
  };

  const getSeatMap = (cfg?: RoomConfiguration) => {
    const map = new Map<string, string>();
    if (!cfg) return map;
    for (const t of cfg.tables) {
      for (const s of t.seats) {
        if (s.residentId) map.set(s.residentId, t.name);
      }
    }
    return map;
  };

  const leftMap = getSeatMap(leftCfg);
  const rightMap = getSeatMap(rightCfg);
  const houseResidents = residents.filter((r) => r.houseId === house.id);

  if (configurations.length === 0) {
    return (
      <div className="flex-1 p-8 text-center text-slate-500">Aucune configuration à comparer pour cette maison.</div>
    );
  }

  const leftStats = summarize(leftCfg);
  const rightStats = summarize(rightCfg);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Comparer les configurations · {house.name}</h1>
            <p className="text-sm text-slate-600">
              Visualisez côte à côte deux aménagements et vérifiez les changements de placement des résidents.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <ArrowRightLeft className="w-4 h-4 text-teal-700" />
            <span>{configurations.length} configuration(s) enregistrée(s)</span>
          </div>
        </div>

        {/* Two columns */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[
            { label: 'Configuration A', cfg: leftCfg, stats: leftStats, val: leftId, setVal: setLeftId },
            { label: 'Configuration B', cfg: rightCfg, stats: rightStats, val: rightId, setVal: setRightId },
          ].map((col, idx) => (
            <div key={idx} className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <select
                  value={col.val}
                  onChange={(e) => col.setVal(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm font-semibold border border-slate-200 rounded-lg bg-white"
                >
                  {configurations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {col.cfg && (
                  <button
                    type="button"
                    onClick={() => onActivateConfig(col.cfg.id)}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
                      house.activeConfigId === col.cfg.id
                        ? 'bg-teal-50 text-teal-800 border border-teal-200'
                        : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {house.activeConfigId === col.cfg.id && <Check className="w-3.5 h-3.5" />}
                    {house.activeConfigId === col.cfg.id ? 'Active' : 'Ouvrir dans l’éditeur'}
                  </button>
                )}
              </div>

              {col.cfg && <ConfigMiniPlan house={house} config={col.cfg} residentsById={residentsById} />}

              <div className="grid grid-cols-4 gap-2 text-center pt-1">
                <div className="p-2 rounded-lg bg-slate-50">
                  <div className="text-[11px] text-slate-500">Tables</div>
                  <div className="text-sm font-bold font-mono-nums text-slate-900">{col.stats.tables}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50">
                  <div className="text-[11px] text-slate-500">Places</div>
                  <div className="text-sm font-bold font-mono-nums text-slate-900">{col.stats.seats}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50">
                  <div className="text-[11px] text-slate-500">Places PMR</div>
                  <div className="text-sm font-bold font-mono-nums text-amber-700">{col.stats.pmr}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50">
                  <div className="text-[11px] text-slate-500">Occupées</div>
                  <div className="text-sm font-bold font-mono-nums text-teal-700">{col.stats.occupied}</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Placement comparison table */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-800">
            Comparatif des placements par résident ({houseResidents.length})
          </div>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Résident</th>
                <th className="py-2.5 px-4">{leftCfg?.name || 'Config A'}</th>
                <th className="py-2.5 px-4">{rightCfg?.name || 'Config B'}</th>
                <th className="py-2.5 px-4">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {houseResidents.map((res) => {
                const a = leftMap.get(res.id) || 'Non placé';
                const b = rightMap.get(res.id) || 'Non placé';
                const changed = a !== b;
                return (
                  <tr key={res.id} className={changed ? 'bg-amber-50/35' : ''}>
                    <td className="py-2 px-4 font-medium text-slate-900">
                      {res.firstName} {res.lastName}
                    </td>
                    <td className="py-2 px-4 text-xs text-slate-700">{a}</td>
                    <td className="py-2 px-4 text-xs text-slate-700">{b}</td>
                    <td className="py-2 px-4 text-xs">
                      {changed ? (
                        <span className="font-semibold text-amber-700">Modifié</span>
                      ) : (
                        <span className="text-slate-400">Identique</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
