import React, { useMemo, useRef, useState } from 'react';
import { Box, Download, FileImage, FileText, Printer, X } from 'lucide-react';
import { House, Resident, RoomConfiguration } from '../types/plan';
import { exportPlan2D } from '../utils/exportUtils';
import { getRoomBounds, getRoomPolygon } from '../utils/geometry';
import { CameraPreset3D } from './View3D';
import { FixedElementSvg, TableShapeSvg } from './TableShapeSvg';

interface ExportModalProps {
  house: House;
  config: RoomConfiguration;
  residents: Resident[];
  onClose: () => void;
  onCapture3D?: (preset: CameraPreset3D) => string | null;
  is3DActive: boolean;
  onSwitchTo3D: () => void;
}

export function ExportModal({
  house,
  config,
  residents,
  onClose,
  onCapture3D,
  is3DActive,
  onSwitchTo3D,
}: ExportModalProps) {
  const [showDimensions, setShowDimensions] = useState(true);
  const [showResidentNames, setShowResidentNames] = useState(true);
  const [showResidentPhotos, setShowResidentPhotos] = useState(true);
  const [includeLegend, setIncludeLegend] = useState(true);
  const [scaleMode, setScaleMode] = useState<'fit' | '1:50' | '1:100'>('fit');
  const [exporting, setExporting] = useState(false);

  const previewSvgRef = useRef<SVGSVGElement>(null);
  const residentsById = useMemo(() => new Map(residents.map((r) => [r.id, r])), [residents]);
  const poly = getRoomPolygon(house.room);
  const bounds = getRoomBounds(house.room);
  const polyPath = poly.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';
  const pad = 80;

  const handle2D = async (format: 'png' | 'jpeg' | 'pdf') => {
    if (!previewSvgRef.current) return;
    setExporting(true);
    try {
      await exportPlan2D(previewSvgRef.current, house, config, residents, {
        format,
        showDimensions,
        showResidentNames,
        showResidentPhotos,
        includeLegend,
        scaleMode,
      });
    } finally {
      setExporting(false);
    }
  };

  const handle3DCapture = (preset: CameraPreset3D, label: string) => {
    if (!onCapture3D) return;
    const dataUrl = onCapture3D(preset);
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `planrepas-3d-${label}-${house.name.toLowerCase().replace(/\s+/g, '-')}.png`;
    a.click();
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Exporter & imprimer le plan</h2>
            <p className="text-xs text-slate-500">
              {house.name} · {config.name}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Live print sheet preview */}
          <div className="lg:col-span-7 space-y-3">
            <div className="text-xs font-semibold text-slate-500">Aperçu du document 2D</div>
            <div className="border border-slate-200 rounded-xl p-4 bg-white shadow-xs space-y-3">
              <div className="flex items-baseline justify-between border-b border-slate-100 pb-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">{house.name}</div>
                  <div className="text-xs text-slate-500">
                    {config.name} · {(bounds.width / 100).toFixed(2)} m × {(bounds.depth / 100).toFixed(2)} m
                  </div>
                </div>
                <div className="text-[11px] text-slate-400">
                  {new Date().toLocaleDateString('fr-FR')}
                </div>
              </div>

              <svg
                ref={previewSvgRef}
                width={1200}
                height={760}
                viewBox={`${bounds.minX - pad} ${bounds.minY - pad} ${bounds.width + pad * 2} ${bounds.depth + pad * 2}`}
                className="w-full h-auto max-h-[340px] bg-white"
              >
                <rect
                  x={bounds.minX - pad}
                  y={bounds.minY - pad}
                  width={bounds.width + pad * 2}
                  height={bounds.depth + pad * 2}
                  fill="#FFFFFF"
                />
                <path
                  d={polyPath}
                  fill={house.room.floorStyle === 'oak' ? '#FAF5EE' : '#F8FAFC'}
                  stroke="#1E293B"
                  strokeWidth={house.room.wallThickness || 16}
                />
                {showDimensions &&
                  poly.map((p1, idx) => {
                    const p2 = poly[(idx + 1) % poly.length];
                    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
                    const mx = (p1.x + p2.x) / 2;
                    const my = (p1.y + p2.y) / 2;
                    return (
                      <text
                        key={idx}
                        x={mx}
                        y={my - 14}
                        textAnchor="middle"
                        fontSize={13}
                        fontWeight={600}
                        fill="#334155"
                        style={{ fontFamily: 'monospace' }}
                      >
                        {(len / 100).toFixed(2)} m
                      </text>
                    );
                  })}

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
                    showDimensions={showDimensions}
                    showResidentNames={showResidentNames}
                    showResidentPhotos={showResidentPhotos}
                  />
                ))}

                {config.fixedElements
                  .filter((f) => f.type !== 'kitchen_zone')
                  .map((f) => (
                    <FixedElementSvg key={f.id} el={f} />
                  ))}
              </svg>

              {includeLegend && (
                <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                  <span className="font-semibold text-slate-800">{config.tables.length} tables</span>
                  <span>{config.tables.reduce((a, t) => a + t.seats.length, 0)} places</span>
                  <span>
                    {config.tables.reduce((a, t) => a + t.seats.filter((s) => Boolean(s.residentId)).length, 0)} résidents placés
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Options & Export Actions */}
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-800">Options du plan 2D</div>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={showDimensions} onChange={(e) => setShowDimensions(e.target.checked)} className="accent-teal-700" />
                Afficher les dimensions (m / cm)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={showResidentNames} onChange={(e) => setShowResidentNames(e.target.checked)} className="accent-teal-700" />
                Afficher les noms des résidents
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={showResidentPhotos} onChange={(e) => setShowResidentPhotos(e.target.checked)} className="accent-teal-700" />
                Afficher les photos des résidents
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={includeLegend} onChange={(e) => setIncludeLegend(e.target.checked)} className="accent-teal-700" />
                Inclure la légende des places et tables
              </label>

              <label className="block pt-1">
                <span className="text-[11px] font-medium text-slate-500">Échelle d’impression</span>
                <select
                  value={scaleMode}
                  onChange={(e) => setScaleMode(e.target.value as 'fit' | '1:50' | '1:100')}
                  className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="fit">Ajuster automatiquement à la page A4</option>
                  <option value="1:50">Échelle 1:50 (2 cm / mètre)</option>
                  <option value="1:100">Échelle 1:100 (1 cm / mètre)</option>
                </select>
              </label>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-800">Télécharger le plan 2D</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handle2D('png')}
                  className="px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5"
                >
                  <FileImage className="w-4 h-4 text-teal-700" />
                  PNG HD
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handle2D('jpeg')}
                  className="px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-teal-700" />
                  JPEG
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handle2D('pdf')}
                  className="px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <FileText className="w-4 h-4" />
                  PDF A4
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  Imprimer
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-800">Export 3D (PNG haute résolution)</div>
              {is3DActive && onCapture3D ? (
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => handle3DCapture('isometric', 'isometrique')}
                    className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center justify-between"
                  >
                    <span>Vue isométrique 3D</span>
                    <Download className="w-3.5 h-3.5 text-teal-700" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handle3DCapture('top', 'superieure')}
                    className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center justify-between"
                  >
                    <span>Vue supérieure 3D</span>
                    <Download className="w-3.5 h-3.5 text-teal-700" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handle3DCapture('human', 'perspective')}
                    className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center justify-between"
                  >
                    <span>Vue en perspective (hauteur humaine)</span>
                    <Download className="w-3.5 h-3.5 text-teal-700" />
                  </button>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <p className="text-[11px] text-slate-600">
                    Basculez vers la vue 3D pour capturer des rendus haute résolution sous l’angle souhaité.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSwitchTo3D();
                    }}
                    className="w-full py-1.5 px-3 rounded-md bg-slate-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Box className="w-3.5 h-3.5" />
                    Ouvrir la vue 3D
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
