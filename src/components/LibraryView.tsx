import React, { useRef, useState } from 'react';
import { Accessibility, Check, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { TABLE_FINISH_COLORS } from '../data/defaults';
import { PMR_NORMALIZED_POINTS } from '../data/pmrGeometry';
import { CustomTableTemplate, Point2D, Seat } from '../types/plan';
import { uid } from '../utils/geometry';

interface LibraryViewProps {
  templates: CustomTableTemplate[];
  onSaveTemplate: (tpl: CustomTableTemplate) => void;
  onDeleteTemplate: (id: string) => void;
  onInsertToPlan: (tpl: CustomTableTemplate) => void;
}

const DEFAULT_CUSTOM_POINTS: Point2D[] = [
  { x: -0.45, y: -0.45 },
  { x: 0.45, y: -0.45 },
  { x: 0.45, y: 0.45 },
  { x: -0.45, y: 0.45 },
];

export function LibraryView({
  templates,
  onSaveTemplate,
  onDeleteTemplate,
  onInsertToPlan,
}: LibraryViewProps) {
  const [name, setName] = useState('Table Ergonomique Sur Mesure');
  const [width, setWidth] = useState(190);
  const [depth, setDepth] = useState(120);
  const [color, setColor] = useState(TABLE_FINISH_COLORS[0].hex);
  const [points, setPoints] = useState<Point2D[]>(DEFAULT_CUSTOM_POINTS);
  const [seats, setSeats] = useState<Omit<Seat, 'id' | 'residentId'>[]>([
    { x: 0, y: -78, angle: 180, type: 'wheelchair' },
    { x: -115, y: 0, angle: 90, type: 'wheelchair' },
    { x: 115, y: 0, angle: 270, type: 'wheelchair' },
    { x: 0, y: 78, angle: 0, type: 'chair' },
  ]);
  const [symmetryX, setSymmetryX] = useState(false);
  const [dragPtIdx, setDragPtIdx] = useState<number | null>(null);
  const [dragSeatIdx, setDragSeatIdx] = useState<number | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const canvasW = 460;
  const canvasH = 340;
  const scale = Math.min((canvasW - 110) / width, (canvasH - 110) / depth);

  const normToSvg = (pt: Point2D) => ({
    x: canvasW / 2 + pt.x * width * scale,
    y: canvasH / 2 + pt.y * depth * scale,
  });

  const cmToSvg = (cmX: number, cmY: number) => ({
    x: canvasW / 2 + cmX * scale,
    y: canvasH / 2 + cmY * scale,
  });

  const clientToNorm = (clientX: number, clientY: number): Point2D => {
    const rect = svgRef.current!.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const nx = Math.max(-0.5, Math.min(0.5, (sx - canvasW / 2) / (width * scale)));
    const ny = Math.max(-0.5, Math.min(0.5, (sy - canvasH / 2) / (depth * scale)));
    return { x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) };
  };

  const clientToCm = (clientX: number, clientY: number): Point2D => {
    const rect = svgRef.current!.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: Math.round((sx - canvasW / 2) / scale),
      y: Math.round((sy - canvasH / 2) / scale),
    };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragPtIdx !== null) {
      const p = clientToNorm(e.clientX, e.clientY);
      setPoints((prev) => {
        const next = [...prev];
        next[dragPtIdx] = p;
        if (symmetryX) {
          const mirrorIdx = prev.findIndex(
            (other, idx) => idx !== dragPtIdx && Math.abs(other.x + prev[dragPtIdx].x) < 0.08 && Math.abs(other.y - prev[dragPtIdx].y) < 0.08,
          );
          if (mirrorIdx !== -1) {
            next[mirrorIdx] = { x: -p.x, y: p.y };
          }
        }
        return next;
      });
    } else if (dragSeatIdx !== null) {
      const cm = clientToCm(e.clientX, e.clientY);
      const angle = Math.round(((Math.atan2(-cm.y, -cm.x) * 180) / Math.PI + 90 + 360) % 360);
      setSeats((prev) => prev.map((s, idx) => (idx === dragSeatIdx ? { ...s, x: cm.x, y: cm.y, angle } : s)));
    }
  };

  const handleSvgPointerUp = () => {
    setDragPtIdx(null);
    setDragSeatIdx(null);
  };

  const applyPreset = (preset: 'rect' | 'u_cutout' | 'pmr') => {
    if (preset === 'rect') {
      setPoints(DEFAULT_CUSTOM_POINTS);
    } else if (preset === 'u_cutout') {
      setPoints([
        { x: -0.48, y: -0.45 },
        { x: -0.18, y: -0.45 },
        { x: -0.18, y: -0.1 },
        { x: 0.18, y: -0.1 },
        { x: 0.18, y: -0.45 },
        { x: 0.48, y: -0.45 },
        { x: 0.48, y: 0.45 },
        { x: -0.48, y: 0.45 },
      ]);
    } else {
      setPoints(PMR_NORMALIZED_POINTS);
      setWidth(195);
      setDepth(121);
    }
  };

  const handleSave = (andInsert: boolean) => {
    const tpl: CustomTableTemplate = {
      id: uid('tpl'),
      name: name.trim() || 'Table personnalisée',
      shape: 'custom',
      defaultWidth: width,
      defaultDepth: depth,
      color,
      points,
      defaultSeats: seats,
    };
    onSaveTemplate(tpl);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
    if (andInsert) {
      onInsertToPlan(tpl);
    }
  };

  const polyPath =
    points
      .map((p, i) => {
        const s = normToSvg(p);
        return `${i === 0 ? 'M' : 'L'} ${s.x.toFixed(1)} ${s.y.toFixed(1)}`;
      })
      .join(' ') + ' Z';

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Bibliothèque de mobilier & éditeur sur mesure</h1>
          <p className="text-sm text-slate-600">
            Dessinez des plateaux personnalisés avec découpes PMR, placez les assises et réutilisez vos modèles dans toutes vos maisons.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Custom Shape Builder */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-700" />
                <h2 className="text-sm font-bold text-slate-900">Dessiner un plateau personnalisé</h2>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset('rect')}
                  className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded text-slate-700"
                >
                  Base carrée
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('u_cutout')}
                  className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded text-slate-700"
                >
                  Découpe en U
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('pmr')}
                  className="px-2.5 py-1 text-xs font-medium bg-amber-50 hover:bg-amber-100 rounded text-amber-800"
                >
                  Base PMR MAS
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg bg-slate-50 overflow-hidden flex justify-center">
              <svg
                ref={svgRef}
                width={canvasW}
                height={canvasH}
                className="touch-none select-none cursor-crosshair"
                onPointerMove={handleSvgPointerMove}
                onPointerUp={handleSvgPointerUp}
                onPointerLeave={handleSvgPointerUp}
              >
                <defs>
                  <pattern id="customGrid" width={20} height={20} patternUnits="userSpaceOnUse">
                    <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#E2E8F0" strokeWidth={0.8} />
                  </pattern>
                </defs>
                <rect width={canvasW} height={canvasH} fill="url(#customGrid)" />

                {/* Bounding box guide */}
                <rect
                  x={canvasW / 2 - (width * scale) / 2}
                  y={canvasH / 2 - (depth * scale) / 2}
                  width={width * scale}
                  height={depth * scale}
                  fill="none"
                  stroke="#94A3B8"
                  strokeDasharray="4 4"
                />

                {/* Tabletop polygon */}
                <path d={polyPath} fill={color} stroke="#0F766E" strokeWidth={2.2} />

                {/* Edge midpoints to insert vertices */}
                {points.length < 40 &&
                  points.map((p1, idx) => {
                    const p2 = points[(idx + 1) % points.length];
                    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
                    const s = normToSvg(mid);
                    return (
                      <circle
                        key={`mid_${idx}`}
                        cx={s.x}
                        cy={s.y}
                        r={5}
                        fill="#FFFFFF"
                        stroke="#0284C7"
                        strokeWidth={1.5}
                        className="cursor-pointer"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const next = [...points];
                          next.splice(idx + 1, 0, mid);
                          setPoints(next);
                        }}
                      />
                    );
                  })}

                {/* Contour vertices */}
                {points.map((pt, idx) => {
                  const s = normToSvg(pt);
                  return (
                    <circle
                      key={`pt_${idx}`}
                      cx={s.x}
                      cy={s.y}
                      r={6.5}
                      fill="#0F766E"
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      className="cursor-move"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDragPtIdx(idx);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (points.length > 3) {
                          setPoints(points.filter((_, i) => i !== idx));
                        }
                      }}
                    />
                  );
                })}

                {/* Seats preview */}
                {seats.map((seat, idx) => {
                  const s = cmToSvg(seat.x, seat.y);
                  return (
                    <g
                      key={`seat_${idx}`}
                      transform={`translate(${s.x}, ${s.y}) rotate(${seat.angle})`}
                      className="cursor-move"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDragSeatIdx(idx);
                      }}
                    >
                      <rect
                        x={-14}
                        y={-12}
                        width={28}
                        height={24}
                        rx={5}
                        fill={seat.type === 'wheelchair' ? '#FEF3C7' : '#FFFFFF'}
                        stroke={seat.type === 'wheelchair' ? '#D97706' : '#475569'}
                        strokeWidth={1.8}
                      />
                      <rect x={-12} y={10} width={24} height={4} rx={2} fill="#475569" />
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>Glissez les points verts pour sculpter le plateau · Point bleu = ajouter un sommet · Double-clic = supprimer</span>
              <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={symmetryX}
                  onChange={(e) => setSymmetryX(e.target.checked)}
                  className="accent-teal-700"
                />
                Symétrie gauche/droite
              </label>
            </div>

            {/* Form fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              <label className="block sm:col-span-1">
                <span className="text-xs font-medium text-slate-600">Nom du modèle</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Largeur (cm)</span>
                <input
                  type="number"
                  min={60}
                  max={400}
                  value={width}
                  onChange={(e) => setWidth(Math.max(60, Number(e.target.value) || 60))}
                  className="mt-1 w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Profondeur (cm)</span>
                <input
                  type="number"
                  min={60}
                  max={400}
                  value={depth}
                  onChange={(e) => setDepth(Math.max(60, Number(e.target.value) || 60))}
                  className="mt-1 w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-nums"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-600">Finition :</span>
                {TABLE_FINISH_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setColor(c.hex)}
                    className={`w-6 h-6 rounded-full border-2 ${
                      color === c.hex ? 'border-teal-700 scale-110' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSeats((s) => [...s, { x: 0, y: depth / 2 + 28, angle: 0, type: 'chair' }])}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 rounded-md text-slate-700 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Chaise
                </button>
                <button
                  type="button"
                  onClick={() => setSeats((s) => [...s, { x: 0, y: -depth / 2 - 28, angle: 180, type: 'wheelchair' }])}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 rounded-md text-amber-800 flex items-center gap-1"
                >
                  <Accessibility className="w-3.5 h-3.5" />
                  PMR
                </button>
                <button
                  type="button"
                  onClick={() => setSeats((s) => s.slice(0, -1))}
                  disabled={seats.length === 0}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600 disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => handleSave(false)}
                className="px-4 py-2 text-sm font-semibold border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-lg flex items-center gap-1.5"
              >
                <Check className="w-4 h-4 text-teal-700" />
                {savedToast ? 'Modèle enregistré' : 'Enregistrer dans la bibliothèque'}
              </button>
              <button
                type="button"
                onClick={() => handleSave(true)}
                className="px-4 py-2 text-sm font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg"
              >
                Enregistrer et placer sur le plan
              </button>
            </div>
          </div>

          {/* Saved Templates List */}
          <div className="lg:col-span-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Modèles enregistrés ({templates.length})</h2>
            <div className="space-y-3">
              {templates.map((tpl) => {
                const tplPath =
                  tpl.points
                    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(p.x * 90 + 55).toFixed(1)} ${(p.y * 65 + 42).toFixed(1)}`)
                    .join(' ') + ' Z';
                return (
                  <div
                    key={tpl.id}
                    className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-4"
                  >
                    <div className="w-24 h-20 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                      {tpl.shape === 'pmr' ? (
                        <img
                          src={`${import.meta.env.BASE_URL}images/table-pmr.png`}
                          alt={tpl.name}
                          className="w-full h-full object-contain p-1"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <svg width={110} height={84}>
                          <path d={tplPath} fill={tpl.color} stroke="#475569" strokeWidth={1.5} />
                        </svg>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{tpl.name}</div>
                      <div className="text-xs text-slate-500 font-mono-nums mt-0.5">
                        {tpl.defaultWidth} × {tpl.defaultDepth} cm · {tpl.defaultSeats.length} places
                      </div>
                      <div className="flex items-center gap-2 mt-3">
                        <button
                          type="button"
                          onClick={() => onInsertToPlan(tpl)}
                          className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-md"
                        >
                          Ajouter au plan
                        </button>
                        {tpl.id !== 'tpl_pmr_standard' && (
                          <button
                            type="button"
                            onClick={() => onDeleteTemplate(tpl.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                            title="Supprimer ce modèle"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
