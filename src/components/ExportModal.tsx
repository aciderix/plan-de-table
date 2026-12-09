import React, { useMemo, useRef, useState } from 'react';
import { Box, Download, FileImage, FileText, Printer, X } from 'lucide-react';
import { House, Resident, RoomConfiguration } from '../types/plan';
import { exportPlan2D, exportPlan3D } from '../utils/exportUtils';
import { getRoomBounds, getRoomPolygon } from '../utils/geometry';
import { CameraPreset3D } from '../utils/scene3d';
import { FixedElementSvg, TableShapeSvg } from './TableShapeSvg';

export interface CustomPrintHeader {
  enabled: boolean;
  title: string;
  subtitle: string;
}

interface ExportModalProps {
  house: House;
  config: RoomConfiguration;
  residents: Resident[];
  customHeader: CustomPrintHeader;
  onChangeCustomHeader: (h: CustomPrintHeader) => void;
  onUpdatePhotoRadius: (radius: number) => void;
  onClose: () => void;
}

export function ExportModal({
  house,
  config,
  residents,
  customHeader,
  onChangeCustomHeader,
  onUpdatePhotoRadius,
  onClose,
}: ExportModalProps) {
  const [showDimensions, setShowDimensions] = useState(true);
  const [showResidentNames, setShowResidentNames] = useState(true);
  const [showResidentPhotos, setShowResidentPhotos] = useState(true);
  const [includeLegend, setIncludeLegend] = useState(false);

  const [preset3D, setPreset3D] = useState<CameraPreset3D>('isometric');
  const [show3DPhotosNames, setShow3DPhotosNames] = useState(true);
  const [show3DAnnotations, setShow3DAnnotations] = useState(true);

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
        showCustomHeader: customHeader.enabled,
        customTitle: customHeader.title,
        customSubtitle: customHeader.subtitle,
        includeLegend,
      });
    } finally {
      setExporting(false);
    }
  };

  const handle3D = async (format: 'png' | 'jpeg' | 'pdf') => {
    setExporting(true);
    try {
      await exportPlan3D(house, config, residents, {
        format,
        preset: preset3D,
        showResidentBadges: show3DPhotosNames,
        showAnnotations: show3DAnnotations,
        showCustomHeader: customHeader.enabled,
        customTitle: customHeader.title,
        customSubtitle: customHeader.subtitle,
      });
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Exporter & imprimer</h2>
            <p className="text-xs text-slate-500">
              {house.name} · {config.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Live print sheet preview & custom header */}
          <div className="lg:col-span-7 space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Texte personnalisé du document</span>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customHeader.enabled}
                    onChange={(e) => onChangeCustomHeader({ ...customHeader, enabled: e.target.checked })}
                    className="accent-teal-700"
                  />
                  Afficher le texte
                </label>
              </div>
              {customHeader.enabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={customHeader.title}
                    onChange={(e) => onChangeCustomHeader({ ...customHeader, title: e.target.value })}
                    placeholder="Titre libre (ex. Salle à manger M6)"
                    className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                  <input
                    type="text"
                    value={customHeader.subtitle}
                    onChange={(e) => onChangeCustomHeader({ ...customHeader, subtitle: e.target.value })}
                    placeholder="Sous-titre / note libre (facultatif)"
                    className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </div>
              )}
            </div>

            <div className="border border-slate-200 rounded-xl p-4 bg-white shadow-xs space-y-3">
              {customHeader.enabled && (customHeader.title.trim() || customHeader.subtitle.trim()) && (
                <div className="border-b border-slate-100 pb-2">
                  {customHeader.title.trim() && (
                    <div className="text-sm font-bold text-slate-900">{customHeader.title}</div>
                  )}
                  {customHeader.subtitle.trim() && (
                    <div className="text-xs text-slate-600">{customHeader.subtitle}</div>
                  )}
                </div>
              )}

              <svg
                ref={previewSvgRef}
                width={1200}
                height={760}
                viewBox={`${bounds.minX - pad} ${bounds.minY - pad} ${bounds.width + pad * 2} ${bounds.depth + pad * 2}`}
                className="w-full h-auto max-h-[340px] bg-white"
              >
                <defs>
                  <clipPath id="exportRoomClip">
                    <path d={polyPath} />
                  </clipPath>
                </defs>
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
                />

                <g clipPath="url(#exportRoomClip)">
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
                      defaultPhotoRadius={config.photoRadius ?? 23}
                    />
                  ))}

                  {config.fixedElements
                    .filter((f) => f.type !== 'kitchen_zone' && f.type !== 'door' && f.type !== 'window' && f.type !== 'bay_window')
                    .map((f) => (
                      <FixedElementSvg key={f.id} el={f} />
                    ))}
                </g>

                <path
                  d={polyPath}
                  fill="none"
                  stroke="#1E293B"
                  strokeWidth={house.room.wallThickness || 16}
                />

                {config.fixedElements
                  .filter((f) => f.type === 'door' || f.type === 'window' || f.type === 'bay_window')
                  .map((f) => (
                    <FixedElementSvg key={f.id} el={f} />
                  ))}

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
              </svg>
            </div>
          </div>

          {/* Options & Export Actions */}
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-800">Options du plan 2D</div>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDimensions}
                  onChange={(e) => setShowDimensions(e.target.checked)}
                  className="accent-teal-700"
                />
                Afficher les cotes (m / cm)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showResidentNames}
                  onChange={(e) => setShowResidentNames(e.target.checked)}
                  className="accent-teal-700"
                />
                Afficher les noms des résidents
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showResidentPhotos}
                  onChange={(e) => setShowResidentPhotos(e.target.checked)}
                  className="accent-teal-700"
                />
                Afficher les photos des résidents
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeLegend}
                  onChange={(e) => setIncludeLegend(e.target.checked)}
                  className="accent-teal-700"
                />
                Inclure une légende en bas de page
              </label>

              <div className="pt-1">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-slate-700">Taille des cercles photo</span>
                  <span className="text-xs font-mono-nums font-semibold text-slate-800">
                    {config.photoRadius ?? 23} cm
                  </span>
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

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handle2D('png')}
                  className="px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5"
                >
                  <FileImage className="w-4 h-4 text-teal-700" />
                  2D PNG HD
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handle2D('jpeg')}
                  className="px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-teal-700" />
                  2D JPEG
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handle2D('pdf')}
                  className="px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <FileText className="w-4 h-4" />
                  2D PDF A4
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

            <div className="space-y-3 pt-3 border-t border-slate-200">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Box className="w-4 h-4 text-teal-700" />
                Exporter la vue 3D (avec photos, noms & annotations)
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['isometric', 'Isométrique'],
                    ['top', 'Supérieure'],
                    ['human', 'Perspective'],
                  ] as [CameraPreset3D, string][]
                ).map(([p, lbl]) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPreset3D(p)}
                    className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      preset3D === p ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={show3DPhotosNames}
                  onChange={(e) => setShow3DPhotosNames(e.target.checked)}
                  className="accent-teal-700"
                />
                Photos et noms des résidents en 3D
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={show3DAnnotations}
                  onChange={(e) => setShow3DAnnotations(e.target.checked)}
                  className="accent-teal-700"
                />
                Annotations simples (baie vitrée, porte, etc.)
              </label>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handle3D('png')}
                  className="px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1"
                >
                  <FileImage className="w-3.5 h-3.5 text-teal-700" />
                  3D PNG
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handle3D('jpeg')}
                  className="px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1"
                >
                  <Download className="w-3.5 h-3.5 text-teal-700" />
                  3D JPEG
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handle3D('pdf')}
                  className="px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" />
                  3D PDF
                </button>
              </div>
              {exporting && (
                <div className="text-[11px] text-teal-700 font-medium">Génération de l’export en cours...</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
