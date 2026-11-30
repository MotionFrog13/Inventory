import { NextRequest } from "next/server";
import { requireUserScope } from "@/lib/auth";
import { findOfficePresets } from "@/lib/office-presets";
import { errorResponse, isSuperAdmin, successResponse } from "@/lib/utils";
import { writeActivityLog } from "@/lib/logger";

export const dynamic = "force-dynamic";

// POST /api/divisions/presets — Terapkan template divisi & kategori perkantoran (SUPER_ADMIN)
// Idempoten: divisi/kategori yang sudah ada dilewati tanpa menimpa data lama.
export async function POST(request: NextRequest) {
  try {
    const ctx = await requireUserScope(request);
    if (!ctx.ok) return ctx.response;
    const { db, user } = ctx;

    if (!isSuperAdmin(user.role)) {
      return errorResponse(
        "Akses ditolak",
        "Hanya Super Admin yang dapat menambahkan template divisi perkantoran",
        403
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawKeys = Array.isArray(body?.presetKeys) ? body.presetKeys : [];
    const keys = rawKeys.filter((k: unknown): k is string => typeof k === "string");
    const presets = findOfficePresets(keys);

    if (presets.length === 0) {
      return errorResponse("Pilih minimal satu template divisi yang valid", "Validasi gagal", 400);
    }

    const summary = await db.$transaction(async (tx) => {
      const existingDivisions = await tx.division.findMany({
        select: {
          id: true,
          name: true,
          categories: { select: { name: true } },
        },
      });
      const byName = new Map(
        existingDivisions.map((d) => [
          d.name.toLowerCase(),
          { id: d.id, categories: new Set(d.categories.map((c) => c.name.toLowerCase())) },
        ])
      );

      let createdDivisions = 0;
      let createdCategories = 0;
      const appliedNames: string[] = [];

      for (const preset of presets) {
        const key = preset.name.toLowerCase();
        let entry = byName.get(key);
        if (!entry) {
          const created = await tx.division.create({
            data: {
              organizationId: user.organizationId,
              name: preset.name,
              description: preset.description,
            },
            select: { id: true },
          });
          entry = { id: created.id, categories: new Set() };
          byName.set(key, entry);
          createdDivisions += 1;
        }

        const missingCategories = preset.categories.filter(
          (cat) => !entry.categories.has(cat.toLowerCase())
        );
        if (missingCategories.length > 0) {
          await tx.category.createMany({
            data: missingCategories.map((name) => ({
              organizationId: user.organizationId,
              divisionId: entry.id,
              name,
            })),
            skipDuplicates: true,
          });
          for (const name of missingCategories) entry.categories.add(name.toLowerCase());
          createdCategories += missingCategories.length;
        }

        appliedNames.push(preset.name);
      }

      return { createdDivisions, createdCategories, appliedNames };
    });

    await writeActivityLog(
      ctx,
      "APPLY_OFFICE_PRESETS",
      `Menerapkan template divisi perkantoran (${summary.appliedNames.join(", ")}): ` +
        `${summary.createdDivisions} divisi baru, ${summary.createdCategories} kategori baru`,
      request
    );

    return successResponse(
      summary,
      "Template divisi perkantoran berhasil diterapkan",
      201
    );
  } catch (error) {
    console.error("Apply office presets error:", error);
    return errorResponse("Terjadi kesalahan server", "Gagal menerapkan template divisi", 500);
  }
}
