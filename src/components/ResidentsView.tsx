import React, { useMemo, useRef, useState } from 'react';
import { Camera, Check, Edit3, Images, Plus, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { RESIDENT_COLORS } from '../data/defaults';
import { House, Resident, RoomConfiguration } from '../types/plan';
import { getInitials, uid } from '../utils/geometry';

interface ResidentsViewProps {
  houses: House[];
  activeHouseId: string;
  activeConfig: RoomConfiguration;
  residents: Resident[];
  onAddResident: (r: Resident) => void;
  onAddResidentsBatch: (items: Resident[]) => void;
  onUpdateResident: (r: Resident) => void;
  onDeleteResident: (id: string) => void;
}

interface BatchDraftRow {
  tempId: string;
  firstName: string;
  lastName: string;
  color: string;
  photo?: string;
}

async function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 200;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function parseNameFromString(raw: string): { firstName: string; lastName: string } {
  const cleaned = raw
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/[;,\t]+/g, ' ')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

export function ResidentsView({
  houses,
  activeHouseId,
  activeConfig,
  residents,
  onAddResident,
  onAddResidentsBatch,
  onUpdateResident,
  onDeleteResident,
}: ResidentsViewProps) {
  const [filterHouseId, setFilterHouseId] = useState<string>(activeHouseId);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Resident | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isBatchCreating, setIsBatchCreating] = useState(false);

  // Single create/edit state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [houseId, setHouseId] = useState(activeHouseId);
  const [color, setColor] = useState(RESIDENT_COLORS[0]);
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);

  // Batch create state
  const [batchHouseId, setBatchHouseId] = useState(activeHouseId);
  const [batchText, setBatchText] = useState('');
  const [batchRows, setBatchRows] = useState<BatchDraftRow[]>([]);
  const batchFilesRef = useRef<HTMLInputElement>(null);

  const houseById = useMemo(() => new Map(houses.map((h) => [h.id, h])), [houses]);

  const assignmentByResident = useMemo(() => {
    const map = new Map<string, string>();
    for (const tbl of activeConfig.tables) {
      for (const seat of tbl.seats) {
        if (seat.residentId) {
          map.set(seat.residentId, tbl.name);
        }
      }
    }
    return map;
  }, [activeConfig]);

  const filtered = residents.filter((r) => {
    if (filterHouseId !== 'all' && r.houseId !== filterHouseId) return false;
    return `${r.firstName} ${r.lastName}`.toLowerCase().includes(search.toLowerCase());
  });

  const openCreate = () => {
    setEditing(null);
    setIsBatchCreating(false);
    setIsCreating(true);
    setFirstName('');
    setLastName('');
    setHouseId(filterHouseId === 'all' ? activeHouseId : filterHouseId);
    setColor(RESIDENT_COLORS[residents.length % RESIDENT_COLORS.length]);
    setPhoto(undefined);
  };

  const openBatchCreate = () => {
    setEditing(null);
    setIsCreating(false);
    setIsBatchCreating(true);
    setBatchHouseId(filterHouseId === 'all' ? activeHouseId : filterHouseId);
    setBatchText('');
    setBatchRows([
      { tempId: uid('row'), firstName: '', lastName: '', color: RESIDENT_COLORS[0] },
      { tempId: uid('row'), firstName: '', lastName: '', color: RESIDENT_COLORS[1] },
      { tempId: uid('row'), firstName: '', lastName: '', color: RESIDENT_COLORS[2] },
    ]);
  };

  const openEdit = (r: Resident) => {
    setIsCreating(false);
    setIsBatchCreating(false);
    setEditing(r);
    setFirstName(r.firstName);
    setLastName(r.lastName);
    setHouseId(r.houseId);
    setColor(r.color);
    setPhoto(r.photo);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim()) return;
    if (editing) {
      onUpdateResident({
        ...editing,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        houseId,
        color,
        photo,
      });
      setEditing(null);
    } else {
      onAddResident({
        id: uid('res'),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        houseId,
        color,
        photo,
      });
      setIsCreating(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setPhoto(dataUrl);
    } catch {
      // Ignore invalid image
    }
  };

  const handleBatchTextImport = () => {
    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const parsedRows: BatchDraftRow[] = lines.map((line, idx) => {
      const { firstName: fn, lastName: ln } = parseNameFromString(line);
      return {
        tempId: uid('row'),
        firstName: fn,
        lastName: ln,
        color: RESIDENT_COLORS[(residents.length + batchRows.length + idx) % RESIDENT_COLORS.length],
      };
    });

    setBatchRows((prev) => [
      ...prev.filter((r) => r.firstName.trim() || r.lastName.trim() || r.photo),
      ...parsedRows,
    ]);
    setBatchText('');
  };

  const handleBatchPhotoFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const created: BatchDraftRow[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const dataUrl = await resizeImageToDataUrl(file);
        const { firstName: fn, lastName: ln } = parseNameFromString(file.name);
        created.push({
          tempId: uid('row'),
          firstName: fn || `Résident ${i + 1}`,
          lastName: ln,
          color: RESIDENT_COLORS[(residents.length + batchRows.length + i) % RESIDENT_COLORS.length],
          photo: dataUrl,
        });
      } catch {
        // Skip invalid image
      }
    }
    setBatchRows((prev) => [
      ...prev.filter((r) => r.firstName.trim() || r.lastName.trim() || r.photo),
      ...created,
    ]);
    e.target.value = '';
  };

  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();
    // Also include any un-converted text lines in batchText
    const extraFromText: BatchDraftRow[] = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const { firstName: fn, lastName: ln } = parseNameFromString(line);
        return {
          tempId: uid('row'),
          firstName: fn,
          lastName: ln,
          color: RESIDENT_COLORS[(residents.length + batchRows.length + idx) % RESIDENT_COLORS.length],
        };
      });

    const combined = [...batchRows, ...extraFromText].filter((r) => r.firstName.trim() || r.lastName.trim());
    if (combined.length === 0) return;

    const newResidents: Resident[] = combined.map((row) => ({
      id: uid('res'),
      firstName: row.firstName.trim() || row.lastName.trim(),
      lastName: row.firstName.trim() ? row.lastName.trim() : '',
      houseId: batchHouseId,
      color: row.color,
      photo: row.photo,
    }));

    onAddResidentsBatch(newResidents);
    setIsBatchCreating(false);
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Bibliothèque des résidents</h1>
            <p className="text-sm text-slate-600">
              Fiches indépendantes des configurations et stockées uniquement sur cet appareil.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openBatchCreate}
              className="px-4 py-2 bg-white border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 text-slate-800 text-sm font-semibold rounded-lg flex items-center gap-2 transition-colors"
            >
              <Users className="w-4 h-4 text-teal-700" />
              Ajouter plusieurs résidents
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-lg flex items-center gap-2 transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              Ajouter un résident
            </button>
          </div>
        </div>

        {/* Filters bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par nom ou prénom..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Maison :</span>
            <select
              value={filterHouseId}
              onChange={(e) => setFilterHouseId(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            >
              <option value="all">Toutes les maisons ({residents.length})</option>
              {houses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({residents.filter((r) => r.houseId === h.id).length})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Batch Create Panel */}
        {isBatchCreating && (
          <form
            onSubmit={handleSaveBatch}
            className="bg-white p-5 rounded-xl border border-teal-200 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Ajout groupé de résidents</h2>
                <p className="text-xs text-slate-500">
                  Collez une liste de noms (un par ligne), importez plusieurs photos (nom du fichier = nom du résident) ou remplissez le tableau.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBatchCreating(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-4 space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Maison de rattachement</span>
                  <select
                    value={batchHouseId}
                    onChange={(e) => setBatchHouseId(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-600"
                  >
                    {houses.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Liste rapide (1 personne par ligne)</span>
                  <textarea
                    rows={4}
                    value={batchText}
                    onChange={(e) => setBatchText(e.target.value)}
                    placeholder={'Lucie Bernard\nHenri Moreau\nJeanne Lefèvre'}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleBatchTextImport}
                    disabled={!batchText.trim()}
                    className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 rounded-lg"
                  >
                    Ajouter la liste au tableau
                  </button>
                  <button
                    type="button"
                    onClick={() => batchFilesRef.current?.click()}
                    className="px-3 py-1.5 text-xs font-semibold bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 rounded-lg flex items-center gap-1.5"
                  >
                    <Images className="w-3.5 h-3.5" />
                    Importer plusieurs photos
                  </button>
                  <input
                    ref={batchFilesRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleBatchPhotoFiles}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="md:col-span-8 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">
                    Lignes à créer ({batchRows.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setBatchRows((prev) => [
                        ...prev,
                        {
                          tempId: uid('row'),
                          firstName: '',
                          lastName: '',
                          color: RESIDENT_COLORS[(residents.length + prev.length) % RESIDENT_COLORS.length],
                        },
                      ])
                    }
                    className="text-xs font-semibold text-teal-700 hover:text-teal-800 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Ajouter une ligne
                  </button>
                </div>

                <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {batchRows.map((row, idx) => (
                    <div key={row.tempId} className="flex items-center gap-2 p-2 bg-white">
                      <label className="relative cursor-pointer shrink-0" title="Choisir une photo">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-white overflow-hidden border border-slate-200"
                          style={{ backgroundColor: row.color }}
                        >
                          {row.photo ? (
                            <img src={row.photo} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            <Camera className="w-3.5 h-3.5" />
                          )}
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (ev) => {
                            const f = ev.target.files?.[0];
                            if (!f) return;
                            try {
                              const dataUrl = await resizeImageToDataUrl(f);
                              setBatchRows((prev) =>
                                prev.map((r) => (r.tempId === row.tempId ? { ...r, photo: dataUrl } : r)),
                              );
                            } catch {
                              // Ignore
                            }
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        value={row.firstName}
                        onChange={(e) =>
                          setBatchRows((prev) =>
                            prev.map((r) => (r.tempId === row.tempId ? { ...r, firstName: e.target.value } : r)),
                          )
                        }
                        placeholder={`Prénom ${idx + 1}`}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                      />
                      <input
                        type="text"
                        value={row.lastName}
                        onChange={(e) =>
                          setBatchRows((prev) =>
                            prev.map((r) => (r.tempId === row.tempId ? { ...r, lastName: e.target.value } : r)),
                          )
                        }
                        placeholder="Nom"
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => setBatchRows((prev) => prev.filter((r) => r.tempId !== row.tempId))}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title="Retirer cette ligne"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsBatchCreating(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                Créer tous les résidents
              </button>
            </div>
          </form>
        )}

        {/* Create / Edit Single Inline Panel */}
        {(isCreating || editing) && (
          <form
            onSubmit={handleSave}
            className="bg-white p-5 rounded-xl border border-teal-200 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                {editing ? 'Modifier la fiche résident' : 'Nouveau résident'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setIsCreating(false);
                }}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-2 flex flex-col items-center gap-2">
                <div
                  className="w-20 h-20 rounded-full flex items-center justify-center text-xl font-bold text-white overflow-hidden border-2 border-slate-200"
                  style={{ backgroundColor: color }}
                >
                  {photo ? (
                    <img src={photo} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    getInitials(firstName || 'R', lastName || 'M')
                  )}
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded text-slate-700 flex items-center gap-1"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Photo
                  </button>
                  {photo && (
                    <button
                      type="button"
                      onClick={() => setPhoto(undefined)}
                      className="px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded"
                    >
                      Retirer
                    </button>
                  )}
                </div>
              </div>

              <div className="md:col-span-10 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Prénom *</span>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Ex. Lucie"
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Nom</span>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Ex. Bernard"
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Maison de rattachement</span>
                  <select
                    value={houseId}
                    onChange={(e) => setHouseId(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-600"
                  >
                    {houses.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div>
                  <span className="text-xs font-medium text-slate-600 block mb-2">Repère couleur</span>
                  <div className="flex flex-wrap gap-2">
                    {RESIDENT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColor(c)}
                        className={`w-7 h-7 rounded-full border-2 transition-transform ${
                          color === c ? 'border-slate-900 scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setIsCreating(false);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                Enregistrer
              </button>
            </div>
          </form>
        )}

        {/* Residents Grid / Table */}
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
            <Users className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">Aucun résident enregistré</div>
            <p className="text-xs text-slate-500">
              Ajoutez des résidents individuellement ou en lot pour les placer autour des tables.
            </p>
            <button
              type="button"
              onClick={openBatchCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
            >
              <Plus className="w-4 h-4" />
              Ajouter plusieurs résidents
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Résident</th>
                  <th className="py-2.5 px-4">Maison de rattachement</th>
                  <th className="py-2.5 px-4">Affectation (config active)</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((res) => {
                  const assignedTable = assignmentByResident.get(res.id);
                  const h = houseById.get(res.houseId);
                  return (
                    <tr key={res.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-xs font-bold text-white overflow-hidden"
                            style={{ backgroundColor: res.color }}
                          >
                            {res.photo ? (
                              <img src={res.photo} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              getInitials(res.firstName, res.lastName)
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900">
                              {res.firstName} {res.lastName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 text-xs">{h?.name || '—'}</td>
                      <td className="py-2.5 px-4 text-xs">
                        {assignedTable ? (
                          <span className="font-medium text-teal-700">{assignedTable}</span>
                        ) : (
                          <span className="text-slate-400">Non placé</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(res)}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                            title="Modifier"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteResident(res.id)}
                            className="p-1.5 rounded hover:bg-red-50 text-slate-400 hover:text-red-600"
                            title="Supprimer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
