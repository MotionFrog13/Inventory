import { getI18n } from "@/lib/i18n/server";
import { formatDate } from "@/lib/utils";

import PageHeading from "@/components/PageHeading";
import GuideCard from "@/components/GuideCard";
import UiIcon from "@/components/UiIcon";
import { notFound } from "next/navigation";
import {
  ASSET_STATUS_LABELS,
  ASSET_STATUS_COLORS,
  STATUS_COLOR_FALLBACK,
  isAdminRole,
} from "@/lib/utils";
import { getPageContext } from "@/lib/auth";
import { UNASSIGNED_MESSAGE, assetScopeWhere } from "@/lib/scope";
import AccessDenied from "@/components/AccessDenied";
import { StockInline } from "@/components/StockSummary";
import Link from "next/link";

export const dynamic = "force-dynamic";



export default async function BranchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { t, locale } = await getI18n();
  const { id } = await params;

  // Pemisahan organisasi, divisi & outlet (CLAUDE.md §2) — halaman ini query
  // database langsung, jadi filter yang sama seperti di /api/branches/[id]
  // wajib diterapkan pada daftar aset MAUPUN pada _count, agar jumlah aset
  // divisi atau outlet lain tidak bocor.
  const ctx = await getPageContext();
  if (!ctx) {
    return (
      <AccessDenied
        message={UNASSIGNED_MESSAGE}
        backHref="/login"
        backLabel={t("Kembali ke Halaman Masuk")}
      />
    );
  }
  const { db, scope, user } = ctx;

  // Pengguna ber-kantor hanya boleh membuka halaman kantor miliknya —
  // halaman ini memuat seluruh daftar aset kantor bersangkutan.
  if (scope.branchIds && !scope.branchIds.includes(id)) {
    return (
      <AccessDenied
        message="Anda hanya dapat melihat detail kantor tempat Anda bertugas."
        backHref="/branches"
        backLabel={t("← Kembali ke Daftar Kantor")}
      />
    );
  }

  // Aset berstatus BAP sudah dihapus/diarsipkan permanen dan dikeluarkan dari
  // perhitungan aktif cabang (CLAUDE.md §4.B.3).
  const assetScope = {
    ...assetScopeWhere(scope),
    status: { not: "BAP" as const },
  };

  // Cabang organisasi lain tidak terlihat oleh client tenant → halaman 404.
  const branch = await db.branch.findUnique({
    where: { id },
    include: {
      assets: {
        where: assetScope,
        orderBy: { createdAt: "desc" },
        include: {
          division: { select: { id: true, name: true } },
          category: { select: { name: true } },
          _count: { select: { incidents: true } },
        },
      },
      _count: {
        select: { assets: { where: assetScope } },
      },
    },
  });

  if (!branch) notFound();

  const isAdmin = isAdminRole(user.role);

  const now = new Date();
  const thirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  // Statistik dihitung dalam satuan pcs (bukan jumlah baris aset): satu baris
  // "Sumpit Kayu" bisa mewakili 100 pcs dengan sebagian rusak, sehingga
  // menghitung per baris akan sangat menyesatkan pada inventaris massal.
  // Diikat ke variabel lokal: `typeof branch.assets` di posisi tipe tidak ikut
  // menyempit dari guard `if (!branch) notFound()` di atas.
  const branchAssets = branch.assets;
  const sumStock = (pick: (a: (typeof branchAssets)[number]) => number) =>
    branchAssets.reduce((total, a) => total + pick(a), 0);

  const totalStock = sumStock((a) => a.quantity);
  const activeCount = sumStock((a) => a.activeQty);
  const brokenCount = sumStock((a) => a.brokenQty);
  const repairCount = sumStock((a) => a.repairQty);
  const retiredCount = sumStock((a) => a.retiredQty);
  const expiringCount = branch.assets.filter(
    a => a.warrantyDate && a.warrantyDate <= thirtyDays && a.status !== "RETIRED"
  ).length;

  // Ringkasan distribusi aset per divisi di dalam kantor ini (khusus Super Admin)
  const divisionSummary =
    scope.divisionId === null
      ? Array.from(
          branchAssets.reduce((map, asset) => {
            const current = map.get(asset.division.id) ?? {
              id: asset.division.id,
              name: asset.division.name,
              items: 0,
              stock: 0,
            };
            current.items += 1;
            current.stock += asset.quantity;
            map.set(asset.division.id, current);
            return map;
          }, new Map<string, { id: string; name: string; items: number; stock: number }>())
            .values()
        ).sort((a, b) => a.name.localeCompare(b.name))
      : [];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Link href="/branches" className="hover:text-indigo-600 hover:underline">{t("Kantor")}</Link>
        <span>/</span>
        <span className="text-slate-800 font-medium truncate max-w-xs">{branch.name}</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeading eyebrow={t("Inventaris & operasional")} title={<>{branch.name}</>} description={<><UiIcon name="pin" size={16} className="inline-block" />
            <span>{branch.location}</span></>} />
        <Link
          href="/branches"
          className="bg-white border border-slate-200 text-slate-700 font-semibold px-4 py-2 rounded-lg text-sm hover:bg-slate-50 transition shadow-xs"
        >{t("← Kembali")}</Link>
      </div>
      <GuideCard title={t("Kenali lokasi inventaris Anda")} icon="building">{t("Lihat komposisi stok dan daftar aset pada kantor ini. Gunakan filter untuk menemukan aset, lalu buka detailnya untuk tindak lanjut.")}</GuideCard>


      {/* Statistik */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="ui-panel bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider mb-1">{t("Total Stok")}</p>
          <p className="text-3xl font-bold text-slate-900">{totalStock}</p>
          <p className="text-xs text-slate-400 mt-0.5">pcs · {branch._count.assets} item</p>
        </div>
        <div className="ui-panel bg-white border border-green-100 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-green-600 font-semibold uppercase tracking-wider mb-1">{t("Aktif")}</p>
          <p className="text-3xl font-bold text-green-700">{activeCount}</p>
          <p className="text-xs text-slate-400 mt-0.5">pcs</p>
        </div>
        <div className="ui-panel bg-white border border-red-100 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-red-600 font-semibold uppercase tracking-wider mb-1">{t("Rusak")}</p>
          <p className="text-3xl font-bold text-red-700">{brokenCount}</p>
          <p className="text-xs text-slate-400 mt-0.5">pcs</p>
        </div>
        <div className="ui-panel bg-white border border-yellow-100 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-yellow-600 font-semibold uppercase tracking-wider mb-1">{t("Perbaikan")}</p>
          <p className="text-3xl font-bold text-yellow-700">{repairCount}</p>
          <p className="text-xs text-slate-400 mt-0.5">pcs</p>
        </div>
        <div className="ui-panel bg-white border border-slate-100 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider mb-1">{t("Pensiun")}</p>
          <p className="text-3xl font-bold text-slate-500">{retiredCount}</p>
          <p className="text-xs text-slate-400 mt-0.5">pcs</p>
        </div>
      </div>

      {/* Distribusi per Divisi di Kantor Ini (Super Admin) */}
      {divisionSummary.length > 0 && (
        <div className="ui-panel bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
            <UiIcon name="layers" className="inline-block align-middle" />{" "}{t("Distribusi Aset per Divisi di Kantor Ini")}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {divisionSummary.map((div) => (
              <Link
                key={div.id}
                href={`/assets?branchId=${branch.id}&divisionId=${div.id}`}
                className="bg-slate-50 border border-slate-100 rounded-xl p-3 hover:border-indigo-200 hover:bg-indigo-50/40 transition block"
              >
                <p className="text-xs font-semibold text-slate-700 truncate">{div.name}</p>
                <p className="text-xl font-extrabold text-slate-900 mt-1">{div.items}</p>
                <p className="text-[11px] text-slate-400">{div.stock} pcs</p>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Alert: Garansi Akan Habis */}
      {expiringCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center gap-3 text-amber-800 text-sm font-medium">
          <span><UiIcon name="warning" className="inline-block align-middle" /></span>
          <span>{expiringCount}{" "}{t("aset di kantor ini memiliki garansi yang akan habis dalam 30 hari ke depan.")}</span>
        </div>
      )}

      {/* Peta Lokasi Kantor */}
      {branch.mapUrl && (
        <div className="ui-panel bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs animate-fade-in">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <span><UiIcon name="pin" className="inline-block align-middle" /></span>{" "}{t("Peta Lokasi Kantor")}</h2>
            <a
              href={branch.mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-1"
            >{t("Buka di Google Maps ↗")}</a>
          </div>
          <div className="relative w-full h-[320px] bg-slate-50">
            <iframe
              src={branch.mapUrl}
              className="absolute inset-0 w-full h-full border-0"
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        </div>
      )}

      {/* Tabel Aset */}
      <div className="ui-panel bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">{t("Daftar Aset di Kantor Ini")}</h2>
          <Link
            href={`/assets?branchId=${branch.id}`}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
          >{t("Filter di halaman Aset →")}</Link>
        </div>

        {branch.assets.length === 0 ? (
          <div className="py-16 text-center">
            <div className="text-5xl mb-3">📭</div>
            <p className="font-semibold text-slate-700">{t("Belum ada aset di kantor ini")}</p>
            <p className="text-xs text-slate-400 mt-1">
              {isAdmin
                ? t("Tambahkan aset baru untuk kantor ini.")
                : t("Hubungi admin divisi Anda untuk menambahkan aset.")}
            </p>
            {/* CTA hanya untuk admin — staf tidak boleh melihat jalur ke form
                tambah aset (CLAUDE.md §2) */}
            {isAdmin && (
              <Link
                href="/assets/new"
                className="inline-block mt-4 bg-indigo-600 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-indigo-700 active:scale-[0.98] transition-all duration-200 ease-in-out"
              >{t("+ Tambah Aset")}</Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="inventory-table w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-5 py-3.5">{t("Nama Aset")}</th>
                  <th className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-5 py-3.5">{t("Kategori")}</th>
                  <th className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-5 py-3.5">{t("Pemegang & Ruangan")}</th>
                  <th className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-5 py-3.5">Status</th>
                  <th className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-5 py-3.5">{t("Stok (Aktif / Total)")}</th>
                  <th className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-5 py-3.5">{t("Garansi")}</th>
                  <th className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-5 py-3.5">{t("Aksi")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branch.assets.map((asset) => {
                  const daysUntilWarranty = asset.warrantyDate
                    ? Math.ceil((new Date(asset.warrantyDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
                    : null;

                  const warrantyColor =
                    daysUntilWarranty === null
                      ? ""
                      : daysUntilWarranty <= 0
                      ? "text-red-700 font-semibold"
                      : daysUntilWarranty <= 30
                      ? "text-red-600 font-semibold"
                      : daysUntilWarranty <= 90
                      ? "text-yellow-600 font-semibold"
                      : "text-slate-600";

                  return (
                    <tr key={asset.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-5 py-4">
                        <Link
                          href={`/assets/${asset.id}`}
                          className="font-semibold text-slate-900 hover:text-indigo-600 hover:underline"
                        >
                          {asset.name}
                        </Link>
                        <p className="text-xs text-slate-400">
                          {asset.assetCode && <span className="font-mono font-semibold text-indigo-600/90 mr-1.5">{asset.assetCode}</span>}
                          {asset.brand ? `${asset.brand}${asset.model ? ` ${asset.model}` : ""}` : ""}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {asset.category.name}
                        {scope.divisionId === null && (
                          <span className="block text-xs text-slate-400">{asset.division.name}</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-slate-600 text-xs">
                        {asset.assignedTo ? (
                          <span className="font-medium text-slate-700 block">{asset.assignedTo}</span>
                        ) : null}
                        {asset.roomLocation ? (
                          <span className="text-slate-400 block">{asset.roomLocation}</span>
                        ) : null}
                        {!asset.assignedTo && !asset.roomLocation && <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-5 py-4">
                        <span className={`status-badge ${ASSET_STATUS_COLORS[asset.status] || STATUS_COLOR_FALLBACK}`}>
                          {t(ASSET_STATUS_LABELS[asset.status] || asset.status)}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <StockInline stock={asset} />
                      </td>
                      <td className={`px-5 py-4 text-sm ${warrantyColor}`}>
                        {asset.warrantyDate ? (
                          <>
                            {formatDate(asset.warrantyDate, locale)}
                            {daysUntilWarranty !== null && daysUntilWarranty <= 30 && (
                              <span className="ml-1 text-xs">
                                {daysUntilWarranty <= 0
                                  ? t("(Kadaluarsa)")
                                  : t("({0}h)", [daysUntilWarranty])}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <Link
                          href={`/assets/${asset.id}`}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                        >{t("Detail →")}</Link>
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
