"use client";
import { useI18n } from "@/components/LanguageProvider";
import PageHeading from "@/components/PageHeading";
import GuideCard from "@/components/GuideCard";
import UiIcon from "@/components/UiIcon";
import Dialog from "@/components/Dialog";


export const dynamic = "force-dynamic";

import { useCallback, useEffect, useState } from "react";
import AccessDenied from "@/components/AccessDenied";
import { OFFICE_DIVISION_PRESETS } from "@/lib/office-presets";
import type { SessionUserView } from "@/lib/utils";

interface CategoryRow {
  id: string;
  name: string;
  _count: { assets: number };
}

interface DivisionRow {
  id: string;
  name: string;
  description: string | null;
  categories: CategoryRow[];
  _count: { assets: number; users?: number };
}

type Modal =
  | { kind: "division"; division: DivisionRow | null } // null = tambah
  | { kind: "category"; divisionId: string; category: CategoryRow | null }
  | { kind: "delete-division"; division: DivisionRow }
  | { kind: "delete-category"; category: CategoryRow }
  | { kind: "presets" }
  | null;

const inputClass =
  "w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all duration-200 ease-in-out";
const labelClass = "block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5";

export default function DivisionsPage() {
  const { t } = useI18n();
  const [me, setMe] = useState<SessionUserView | null>(null);
  const [divisions, setDivisions] = useState<DivisionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<Modal>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPresets, setSelectedPresets] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [meRes, divRes] = await Promise.all([
        fetch("/api/auth/me").then((r) => r.json()),
        fetch("/api/divisions").then((r) => r.json()),
      ]);
      if (meRes.success) setMe(meRes.data);
      if (divRes.success) setDivisions(divRes.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isSuperAdmin = me?.role === "SUPER_ADMIN";
  const canManage = isSuperAdmin || me?.role === "DIVISION_ADMIN";

  const existingDivisionNames = new Set(divisions.map((d) => d.name.toLowerCase()));

  function open(next: Modal) {
    setModal(next);
    setError(null);
    setName(
      next?.kind === "division" ? next.division?.name ?? ""
      : next?.kind === "category" ? next.category?.name ?? ""
      : ""
    );
    setDescription(next?.kind === "division" ? next.division?.description ?? "" : "");
    if (next?.kind === "presets") {
      // Pilih otomatis preset yang belum ada agar 1 klik langsung siap pakai.
      const missing = OFFICE_DIVISION_PRESETS
        .filter((preset) => !existingDivisionNames.has(preset.name.toLowerCase()))
        .map((preset) => preset.key);
      setSelectedPresets(missing.length > 0 ? missing : OFFICE_DIVISION_PRESETS.map((p) => p.key));
    }
  }

  function togglePreset(key: string) {
    setSelectedPresets((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!modal) return;

    let url = "";
    let method = "POST";
    let body: object | undefined;
    switch (modal.kind) {
      case "division":
        url = modal.division ? `/api/divisions/${modal.division.id}` : "/api/divisions";
        method = modal.division ? "PUT" : "POST";
        body = { name, description };
        break;
      case "category":
        url = modal.category ? `/api/categories/${modal.category.id}` : `/api/divisions/${modal.divisionId}/categories`;
        method = modal.category ? "PUT" : "POST";
        body = { name };
        break;
      case "delete-division":
        url = `/api/divisions/${modal.division.id}`;
        method = "DELETE";
        break;
      case "delete-category":
        url = `/api/categories/${modal.category.id}`;
        method = "DELETE";
        break;
      case "presets":
        if (selectedPresets.length === 0) {
          setError("Pilih minimal satu template divisi yang valid");
          return;
        }
        url = "/api/divisions/presets";
        method = "POST";
        body = { presetKeys: selectedPresets };
        break;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Gagal menyimpan perubahan.");
        return;
      }
      setModal(null);
      await load();
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-indigo-600 rounded-full animate-spin" />
      </div>
    );
  }

  if (!canManage) {
    return <AccessDenied message="Hanya Super Admin dan Admin Divisi yang dapat mengelola kategori." />;
  }

  const isDelete = modal?.kind === "delete-division" || modal?.kind === "delete-category";
  const isPresets = modal?.kind === "presets";

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeading eyebrow={t("Administrasi")} title={<>{isSuperAdmin ? t("Divisi & Kategori") : t("Kategori {0}", [me?.division?.name ?? ""])}</>} description={<>{isSuperAdmin
              ? t("Atur divisi perkantoran organisasi Anda dan kategori aset di setiap divisi.")
              : t("Atur kategori aset di divisi Anda.")}</>} />
        {isSuperAdmin && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => open({ kind: "presets" })}
              className="bg-white border border-indigo-200 text-indigo-700 font-semibold px-4 py-2.5 rounded-xl text-sm hover:bg-indigo-50 active:scale-[0.98] transition-all duration-200 ease-in-out shadow-xs"
            >{t("Template Divisi Kantor")}</button>
            <button
              onClick={() => open({ kind: "division", division: null })}
              className="bg-indigo-600 text-white font-semibold px-4 py-2.5 rounded-xl text-sm hover:bg-indigo-700 active:scale-[0.98] transition-all duration-200 ease-in-out shadow-sm"
            >{t("+ Tambah Divisi")}</button>
          </div>
        )}
      </div>
      <GuideCard title={t("Susun inventaris agar mudah ditemukan")} icon="layers">{t("Kategori mengelompokkan aset di dalam divisi. Buat kategori terlebih dahulu sebelum menambahkan aset baru, atau gunakan Template Divisi Kantor untuk menyiapkan struktur divisi perkantoran secara cepat.")}</GuideCard>


      {divisions.length === 0 ? (
        <div className="ui-panel bg-white border border-slate-200/80 rounded-2xl shadow-xs py-16 text-center space-y-3">
          <div className="text-5xl opacity-60"><UiIcon size={40} name="layers" className="inline-block align-middle" /></div>
          <p className="font-semibold text-slate-700">{t("Belum ada divisi")}</p>
          <p className="text-xs text-slate-400">{t("Tambahkan divisi pertama, mis. IT, General Affairs, HR, atau Finance.")}</p>
          {isSuperAdmin && (
            <button
              onClick={() => open({ kind: "presets" })}
              className="mt-2 inline-block bg-indigo-600 text-white font-semibold px-4 py-2 rounded-lg text-sm hover:bg-indigo-700 transition"
            >{t("Gunakan Template Divisi Kantor")}</button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {divisions.map((division) => (
            <div key={division.id} className="ui-panel bg-white border border-slate-200/80 rounded-2xl shadow-xs p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{division.name}</h2>
                  {division.description && <p className="text-sm text-slate-500 mt-0.5">{division.description}</p>}
                  <p className="text-xs text-slate-400 mt-1">
                    {division._count.assets}{" "}{t("aset")}{division._count.users !== undefined && t(" · {0} pengguna", [division._count.users])}
                  </p>
                </div>
                {isSuperAdmin && (
                  <div className="flex gap-2 flex-shrink-0">
                    <button onClick={() => open({ kind: "division", division })} className="text-xs font-semibold text-indigo-600 hover:underline">{t("Ubah")}</button>
                    <button onClick={() => open({ kind: "delete-division", division })} className="text-xs font-semibold text-rose-600 hover:underline">{t("Hapus")}</button>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{t("Kategori")}</p>
                  <button
                    onClick={() => open({ kind: "category", divisionId: division.id, category: null })}
                    className="text-xs font-semibold text-indigo-600 hover:underline"
                  >{t("+ Tambah Kategori")}</button>
                </div>
                {division.categories.length === 0 ? (
                  <p className="text-sm text-slate-400">{t("Belum ada kategori — aset divisi ini belum bisa ditambahkan.")}</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {division.categories.map((category) => (
                      <li key={category.id} className="flex items-center justify-between py-2 hover:bg-slate-50 rounded-lg px-2 transition-all duration-200 ease-in-out">
                        <span className="text-sm text-slate-800">
                          {category.name}
                          <span className="text-xs text-slate-400 ml-2">{category._count.assets}{" "}{t("aset")}</span>
                        </span>
                        <span className="flex gap-3">
                          <button onClick={() => open({ kind: "category", divisionId: division.id, category })} className="text-xs font-semibold text-indigo-600 hover:underline">{t("Ubah")}</button>
                          <button onClick={() => open({ kind: "delete-category", category })} className="text-xs font-semibold text-rose-600 hover:underline">{t("Hapus")}</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modal && (
        <Dialog label={t("Konfirmasi tindakan")} onClose={() => setModal(null)}>
          <form
            onSubmit={submit}
            className={`w-full ${isPresets ? "max-w-xl" : "max-w-md"} max-h-[90vh] overflow-y-auto rounded-2xl shadow-xl p-6 space-y-4 border border-white/20`}
            style={{ backdropFilter: "blur(8px)", backgroundColor: "rgba(255, 255, 255, 0.95)" }}
          >
            <h3 className="text-lg font-bold text-slate-900">
              {modal.kind === "division" && (modal.division ? t("Ubah Divisi") : t("Tambah Divisi"))}
              {modal.kind === "category" && (modal.category ? t("Ubah Kategori") : t("Tambah Kategori"))}
              {modal.kind === "delete-division" && t("Hapus divisi \"{0}\"?", [modal.division.name])}
              {modal.kind === "delete-category" && t("Hapus kategori \"{0}\"?", [modal.category.name])}
              {isPresets && t("Template Divisi Perkantoran")}
            </h3>

            {isPresets && (
              <div className="space-y-3">
                <p className="text-sm text-slate-500">
                  {t("Pilih divisi perkantoran yang ingin dibuat beserta kategori aset standarnya. Divisi atau kategori yang sudah ada tidak akan ditimpa.")}
                </p>
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {OFFICE_DIVISION_PRESETS.map((preset) => {
                    const checked = selectedPresets.includes(preset.key);
                    const exists = existingDivisionNames.has(preset.name.toLowerCase());
                    return (
                      <label
                        key={preset.key}
                        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all duration-200 ease-in-out ${
                          checked ? "border-indigo-300 bg-indigo-50/40" : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePreset(preset.key)}
                          className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/20"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-slate-900">{preset.name}</span>
                            {exists && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                {t("Sudah ada")}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">{preset.description}</p>
                          <p className="text-[11px] text-slate-400 mt-1">{preset.categories.join(" · ")}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {!isDelete && !isPresets && (
              <div>
                <label htmlFor="divisions-page-field-1" className={labelClass}>{t("Nama")}</label>
                <input id="divisions-page-field-1" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} className={inputClass} autoFocus />
              </div>
            )}
            {modal.kind === "division" && (
              <div>
                <label htmlFor="divisions-page-field-2" className={labelClass}>{t("Deskripsi (opsional)")}</label>
                <input id="divisions-page-field-2" value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
              </div>
            )}
            {isDelete && (
              <p className="text-sm text-slate-500">{t("Hanya bisa dihapus bila tidak ada aset")}{modal.kind === "delete-division" ? t(" maupun pengguna") : ""}{" "}{t("yang memakainya.")}</p>
            )}

            {error && <p className="text-red-500 text-xs mt-1">{t(error)}</p>}

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setModal(null)} className="flex-1 bg-slate-100 text-slate-700 font-semibold py-2.5 rounded-lg text-sm hover:bg-slate-200 transition-all duration-200 ease-in-out">{t("Batal")}</button>
              <button
                type="submit"
                disabled={saving || (isPresets && selectedPresets.length === 0)}
                className={`flex-1 inline-flex items-center justify-center gap-2 text-white font-semibold py-2.5 rounded-lg text-sm active:scale-[0.98] transition-all duration-200 ease-in-out disabled:opacity-50 disabled:cursor-not-allowed ${isDelete ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"}`}
              >
                {saving && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {isDelete ? t("Hapus") : isPresets ? t("Terapkan Template") : t("Simpan")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
