'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FormationCrest } from '@/components/ui/FormationCrest';
import type { Contingent, Division } from '@/types/domain';

interface ContingentManagerSectionProps {
  eventId: string;
  division: Division;
  contingents: Contingent[];
  onDivisionChange: (division: Division) => void;
  onContingentsChanged: () => void;
}

export function ContingentManagerSection({
  eventId,
  division,
  contingents,
  onDivisionChange,
  onContingentsChanged,
}: ContingentManagerSectionProps) {
  const divisionContingents = useMemo(
    () =>
      contingents
        .filter((c) => c.division === division)
        .sort((a, b) => a.display_number - b.display_number),
    [contingents, division]
  );

  const nextDefaultNumber = useMemo(() => {
    const maxNum = divisionContingents.reduce(
      (max, c) => (c.display_number > max ? c.display_number : max),
      0
    );
    return String(maxNum + 1);
  }, [divisionContingents]);

  const [displayNumber, setDisplayNumber] = useState(nextDefaultNumber);
  const [schoolName, setSchoolName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [originCity, setOriginCity] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [isUploadingCreate, setIsUploadingCreate] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNumber, setEditNumber] = useState('');
  const [editSchool, setEditSchool] = useState('');
  const [editTeam, setEditTeam] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState('');
  const [isUploadingEdit, setIsUploadingEdit] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const prevScopeRef = useRef({ eventId, division });
  useEffect(() => {
    const scopeChanged =
      prevScopeRef.current.eventId !== eventId ||
      prevScopeRef.current.division !== division;
    prevScopeRef.current = { eventId, division };
    if (scopeChanged && !editingId) {
      setDisplayNumber(nextDefaultNumber);
    }
  }, [eventId, division, nextDefaultNumber, editingId]);

  async function uploadPhotoFile(
    file: File,
    onDone: (url: string) => void,
    setBusy: (busy: boolean) => void,
    setError: (msg: string | null) => void
  ) {
    setError(null);
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('eventId', eventId);
      formData.append('file', file);

      const response = await fetch('/api/admin/upload', {
        method: 'POST',
        body: formData,
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.publicUrl) {
        setError(
          payload?.error ?? `Gagal mengunggah foto pasukan (HTTP ${response.status}).`
        );
        setBusy(false);
        return;
      }

      onDone(payload.publicUrl);
      setBusy(false);
    } catch {
      setError('Koneksi terputus saat mengunggah foto pasukan.');
      setBusy(false);
    }
  }

  function handleCreateFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    void uploadPhotoFile(file, setPhotoUrl, setIsUploadingCreate, setFormError);
  }

  function handleEditFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    void uploadPhotoFile(file, setEditPhotoUrl, setIsUploadingEdit, setEditError);
  }

  async function handleCreateContingent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const parsedNumber = Number.parseInt(displayNumber.trim(), 10);
    if (!/^\d+$/.test(displayNumber.trim()) || parsedNumber < 1) {
      setFormError('Nomor tampil harus berupa bilangan bulat minimal 1.');
      return;
    }
    if (schoolName.trim().length === 0) {
      setFormError('Nama sekolah wajib diisi.');
      return;
    }

    setIsCreating(true);
    try {
      const response = await fetch('/api/admin/contingents', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId,
          division,
          displayNumber: parsedNumber,
          schoolName: schoolName.trim(),
          teamName: teamName.trim() || null,
          originCity: originCity.trim() || null,
          photoUrl: photoUrl.trim() || null,
        }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setFormError(
          payload?.error ?? `Gagal menambah pasukan (HTTP ${response.status}).`
        );
        setIsCreating(false);
        return;
      }

      setDisplayNumber(String(parsedNumber + 1));
      setSchoolName('');
      setTeamName('');
      setOriginCity('');
      setPhotoUrl('');
      setFormSuccess('Pasukan berhasil ditambahkan.');
      setIsCreating(false);
      onContingentsChanged();
    } catch {
      setFormError('Koneksi terputus saat menambah pasukan.');
      setIsCreating(false);
    }
  }

  function startEditing(item: Contingent) {
    setEditingId(item.id);
    setEditNumber(String(item.display_number));
    setEditSchool(item.school_name);
    setEditTeam(item.team_name ?? '');
    setEditCity(item.origin_city ?? '');
    setEditPhotoUrl(item.photo_url ?? '');
    setEditError(null);
    setConfirmDeleteId(null);
  }

  async function handleSaveEdit(contingentId: string) {
    setEditError(null);
    const parsedNumber = Number.parseInt(editNumber.trim(), 10);
    if (!/^\d+$/.test(editNumber.trim()) || parsedNumber < 1) {
      setEditError('Nomor tampil harus bilangan bulat minimal 1.');
      return;
    }
    if (editSchool.trim().length === 0) {
      setEditError('Nama sekolah wajib diisi.');
      return;
    }

    setIsUpdating(true);
    try {
      const response = await fetch(`/api/admin/contingents/${contingentId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          displayNumber: parsedNumber,
          schoolName: editSchool.trim(),
          teamName: editTeam.trim() || null,
          originCity: editCity.trim() || null,
          photoUrl: editPhotoUrl.trim() || null,
        }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setEditError(
          payload?.error ?? `Gagal memperbarui data pasukan (HTTP ${response.status}).`
        );
        setIsUpdating(false);
        return;
      }

      setEditingId(null);
      setIsUpdating(false);
      onContingentsChanged();
    } catch {
      setEditError('Koneksi terputus saat menyimpan perubahan pasukan.');
      setIsUpdating(false);
    }
  }

  async function handleDeleteContingent(contingentId: string) {
    setDeletingId(contingentId);
    setFormError(null);
    try {
      const response = await fetch(`/api/admin/contingents/${contingentId}`, {
        method: 'DELETE',
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setFormError(
          payload?.error ?? `Gagal menghapus pasukan (HTTP ${response.status}).`
        );
        setDeletingId(null);
        return;
      }

      setConfirmDeleteId(null);
      setDeletingId(null);
      onContingentsChanged();
    } catch {
      setFormError('Koneksi terputus saat menghapus pasukan.');
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Division Switcher */}
      <div
        className="grid grid-cols-2 gap-2 rounded-[14px] border border-rule bg-plate p-1.5"
        role="group"
        aria-label="Pilih Divisi Pasukan"
      >
        {(['SMP', 'SMA'] as const).map((div) => {
          const isSelected = division === div;
          const count = contingents.filter((c) => c.division === div).length;
          return (
            <button
              key={div}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                onDivisionChange(div);
                setEditingId(null);
                setConfirmDeleteId(null);
                setFormError(null);
                setFormSuccess(null);
              }}
              className={`min-h-[44px] rounded-[10px] px-4 py-2 text-sm font-bold transition-colors ${
                isSelected
                  ? 'bg-accent text-accent-ink shadow-sm'
                  : 'text-ink-2 hover:bg-paper-2 hover:text-ink'
              }`}
            >
              <span>Divisi {div} </span>
              <span className="figure">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Add Contingent Form */}
      <section className="card space-y-4 p-5" aria-labelledby="add-contingent-heading">
        <div className="border-b border-rule pb-3">
          <h2 id="add-contingent-heading" className="text-lg font-extrabold text-ink">
            Tambah Pasukan Divisi {division}
          </h2>
          <p className="text-sm text-ink-2">
            Nomor tampil unik per divisi. Foto maksimal 2MB (JPG, PNG, atau WebP).
          </p>
        </div>

        <form onSubmit={handleCreateContingent} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label htmlFor="cnt-number" className="block text-sm font-bold text-ink">
                No. Tampil
              </label>
              <input
                id="cnt-number"
                type="number"
                inputMode="numeric"
                min={1}
                required
                value={displayNumber}
                onChange={(e) => setDisplayNumber(e.target.value)}
                className="figure min-h-[44px] w-full rounded-[10px] border border-rule bg-paper px-3 py-2 text-sm font-bold text-ink focus:border-accent"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="cnt-school" className="block text-sm font-bold text-ink">
                Nama Sekolah
              </label>
              <input
                id="cnt-school"
                type="text"
                required
                maxLength={150}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder={division === 'SMP' ? 'SMPN 1 Bandung' : 'SMAN 3 Jakarta'}
                className="min-h-[44px] w-full rounded-[10px] border border-rule bg-paper px-3 py-2 text-sm text-ink focus:border-accent"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cnt-team" className="block text-sm font-bold text-ink">
                Nama Pasukan (Opsional)
              </label>
              <input
                id="cnt-team"
                type="text"
                maxLength={150}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Rajawali Sakti"
                className="min-h-[44px] w-full rounded-[10px] border border-rule bg-paper px-3 py-2 text-sm text-ink focus:border-accent"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="cnt-city" className="block text-sm font-bold text-ink">
                Asal Kota/Kabupaten (Opsional)
              </label>
              <input
                id="cnt-city"
                type="text"
                maxLength={100}
                value={originCity}
                onChange={(e) => setOriginCity(e.target.value)}
                placeholder="Kota Bandung"
                className="min-h-[44px] w-full rounded-[10px] border border-rule bg-paper px-3 py-2 text-sm text-ink focus:border-accent"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="cnt-photo-file"
                className="block text-sm font-bold text-ink"
              >
                Unggah Foto Pasukan
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="cnt-photo-file"
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[10px] border border-rule bg-paper-2 px-3.5 py-2 text-sm font-semibold text-ink transition-colors hover:border-accent hover:bg-paper-3 focus-within:outline-2 focus-within:outline-focus focus-within:outline-offset-2"
                >
                  <Upload className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  <span>{isUploadingCreate ? 'Mengunggah...' : 'Pilih Gambar'}</span>
                  <input
                    id="cnt-photo-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isUploadingCreate}
                    onChange={handleCreateFileChange}
                    className="sr-only"
                  />
                </label>

                {photoUrl ? (
                  <div className="flex items-center gap-2">
                    <img
                      src={photoUrl}
                      alt="Pratinjau foto pasukan"
                      width={44}
                      height={44}
                      className="h-11 w-11 rounded-[8px] border border-rule object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setPhotoUrl('')}
                      aria-label="Hapus foto terpilih"
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-rule bg-paper-2 text-ink hover:border-error hover:text-error"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-muted">Belum ada foto</span>
                )}
              </div>
            </div>
          </div>

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] border border-error/50 bg-paper-2 p-3 text-sm font-medium text-error"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          {formSuccess ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-[10px] border border-success/50 bg-paper-2 p-3 text-sm font-medium text-success"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formSuccess}</span>
            </div>
          ) : null}

          <div>
            <button
              type="submit"
              disabled={isCreating || isUploadingCreate}
              className="btn btn--primary"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isCreating ? 'Menyimpan...' : 'Tambah Pasukan'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Contingent List Table */}
      <section className="card space-y-4 p-5" aria-labelledby="contingent-list-heading">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
          <h2 id="contingent-list-heading" className="text-lg font-extrabold text-ink">
            Daftar Pasukan Divisi {division}
          </h2>
          <span className="figure rounded-[6px] bg-paper-2 px-2.5 py-1 text-xs font-bold text-ink-2">
            {divisionContingents.length} Pasukan
          </span>
        </div>

        {divisionContingents.length === 0 ? (
          <div className="space-y-1 rounded-[12px] border border-dashed border-rule bg-paper p-5">
            <p className="text-sm font-bold text-ink">
              Belum ada pasukan terdaftar untuk divisi {division}.
            </p>
            <p className="text-sm text-ink-2">
              Gunakan formulir di atas untuk mendaftarkan kontingen peserta pertama.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-[12px] border border-rule bg-paper">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-rule bg-paper-2 text-xs font-bold text-ink-2">
                  <th className="px-3.5 py-3">Foto</th>
                  <th className="px-3.5 py-3">No.</th>
                  <th className="px-3.5 py-3">Sekolah &amp; Tim</th>
                  <th className="px-3.5 py-3">Asal Daerah</th>
                  <th className="px-3.5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {divisionContingents.map((item) => {
                  const isEditing = editingId === item.id;
                  const isConfirmingDelete = confirmDeleteId === item.id;

                  return (
                    <tr
                      key={item.id}
                      className="border-b border-rule align-top last:border-b-0 odd:bg-plate even:bg-paper"
                    >
                      <td className="px-3.5 py-3">
                        <div className="h-12 w-12 overflow-hidden rounded-[8px] border border-rule">
                          {item.photo_url ? (
                            <img
                              src={item.photo_url}
                              alt={`Foto ${item.school_name}`}
                              width={48}
                              height={48}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <FormationCrest
                              displayNumber={item.display_number}
                              division={item.division}
                              schoolName={item.school_name}
                              size="sm"
                            />
                          )}
                        </div>
                      </td>

                      <td className="px-3.5 py-3">
                        {isEditing ? (
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            aria-label="Edit nomor tampil"
                            value={editNumber}
                            onChange={(e) => setEditNumber(e.target.value)}
                            className="figure min-h-[44px] w-20 rounded-[8px] border border-rule bg-paper px-2 py-1 text-sm font-bold text-ink focus:border-accent"
                          />
                        ) : (
                          <span className="bib-plate px-2 py-0.5 text-xs">
                            #{String(item.display_number).padStart(2, '0')}
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-3">
                        {isEditing ? (
                          <div className="min-w-[220px] space-y-2">
                            <input
                              type="text"
                              aria-label="Edit nama sekolah"
                              value={editSchool}
                              onChange={(e) => setEditSchool(e.target.value)}
                              className="min-h-[44px] w-full rounded-[8px] border border-rule bg-paper px-2.5 py-1.5 text-sm text-ink focus:border-accent"
                            />
                            <input
                              type="text"
                              aria-label="Edit nama tim"
                              value={editTeam}
                              onChange={(e) => setEditTeam(e.target.value)}
                              placeholder="Nama pasukan (opsional)"
                              className="min-h-[44px] w-full rounded-[8px] border border-rule bg-paper px-2.5 py-1.5 text-sm text-ink focus:border-accent"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[8px] border border-rule bg-paper-2 px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent">
                                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  {isUploadingEdit ? 'Mengunggah...' : 'Ganti Foto'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  disabled={isUploadingEdit}
                                  onChange={handleEditFileChange}
                                  className="sr-only"
                                />
                              </label>
                              {editPhotoUrl ? (
                                <button
                                  type="button"
                                  onClick={() => setEditPhotoUrl('')}
                                  className="min-h-[40px] rounded-[8px] border border-rule bg-paper-2 px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-error hover:text-error"
                                >
                                  Hapus Foto
                                </button>
                              ) : null}
                            </div>
                            {editError ? (
                              <p role="alert" className="text-xs font-medium text-error">
                                {editError}
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <div>
                            <p className="font-bold text-ink">{item.school_name}</p>
                            {item.team_name ? (
                              <p className="text-xs text-muted">{item.team_name}</p>
                            ) : null}
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-3 text-ink-2">
                        {isEditing ? (
                          <input
                            type="text"
                            aria-label="Edit asal daerah"
                            value={editCity}
                            onChange={(e) => setEditCity(e.target.value)}
                            placeholder="Asal kota"
                            className="min-h-[44px] w-full min-w-[140px] rounded-[8px] border border-rule bg-paper px-2.5 py-1.5 text-sm text-ink focus:border-accent"
                          />
                        ) : (
                          <span>{item.origin_city ?? '-'}</span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 text-right">
                        {isEditing ? (
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              disabled={isUpdating || isUploadingEdit}
                              onClick={() => void handleSaveEdit(item.id)}
                              className="btn btn--primary min-h-[40px] px-3 py-1.5 text-xs"
                            >
                              {isUpdating ? 'Menyimpan...' : 'Simpan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="btn btn--secondary min-h-[40px] px-3 py-1.5 text-xs"
                            >
                              Batal
                            </button>
                          </div>
                        ) : isConfirmingDelete ? (
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => void handleDeleteContingent(item.id)}
                              className="min-h-[40px] rounded-[8px] bg-error px-3 py-1.5 text-xs font-bold text-white"
                            >
                              {deletingId === item.id
                                ? 'Menghapus...'
                                : 'Konfirmasi Hapus'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="btn btn--secondary min-h-[40px] px-3 py-1.5 text-xs"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => startEditing(item)}
                              aria-label={`Ubah ${item.school_name}`}
                              className="btn btn--secondary min-h-[40px] px-3 py-1.5 text-xs"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Ubah</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              aria-label={`Hapus ${item.school_name}`}
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-rule bg-plate px-3 py-1.5 text-xs font-semibold text-error transition-colors hover:border-error hover:bg-paper-2"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
