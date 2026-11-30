/**
 * Template divisi dan kategori standar perkantoran (multi-divisi).
 *
 * Dipakai di halaman `/divisions` (preset cepat bagi Super Admin saat menata
 * organisasi baru) dan divalidasi oleh `POST /api/divisions/presets`.
 * Modul ini murni data — aman diimpor di komponen klien maupun server.
 */
export interface OfficeDivisionPreset {
  key: string;
  name: string;
  description: string;
  categories: readonly string[];
}

export const OFFICE_DIVISION_PRESETS: readonly OfficeDivisionPreset[] = [
  {
    key: "it",
    name: "IT",
    description: "Perangkat komputasi, jaringan, server, dan periferal kerja",
    categories: [
      "Laptop",
      "PC / Workstation",
      "Monitor",
      "Printer & Scanner",
      "Router & Access Point",
      "Switch & Server",
      "UPS",
      "Aksesoris & Kabel",
    ],
  },
  {
    key: "ga",
    name: "General Affairs",
    description: "Furnitur kerja, ruang rapat, pantry, dan perlengkapan kantor",
    categories: [
      "Meja Kerja",
      "Kursi Ergonomis",
      "Lemari Arsip",
      "Peralatan Ruang Rapat",
      "Pantry Kantor",
      "ATK & Perlengkapan",
    ],
  },
  {
    key: "facility",
    name: "Facility & Engineering",
    description: "Utilitas gedung, pendingin ruangan, kelistrikan, dan keselamatan kerja",
    categories: [
      "AC / HVAC",
      "Genset",
      "CCTV & Access Control",
      "Panel Listrik",
      "APAR & Keselamatan",
    ],
  },
  {
    key: "hr",
    name: "HR & People",
    description: "Perangkat absensi, pelatihan karyawan, dan perlengkapan onboarding",
    categories: [
      "Mesin Absensi",
      "Peralatan Training",
      "Perlengkapan Onboarding",
    ],
  },
  {
    key: "finance",
    name: "Finance & Accounting",
    description: "Perangkat operasional keuangan, brankas, dan pengamanan arsip",
    categories: [
      "Brankas & Arsip",
      "Mesin Hitung Uang",
      "Paper Shredder",
      "Perangkat Keuangan",
    ],
  },
  {
    key: "marketing",
    name: "Marketing & Creative",
    description: "Peralatan produksi konten, kamera, studio, dan perangkat event",
    categories: [
      "Kamera & Lensa",
      "Studio & Lighting",
      "Perangkat Event",
    ],
  },
  {
    key: "operations",
    name: "Operations & Legal",
    description: "Aset operasional lapangan, kendaraan dinas, dan penyimpanan arsip legal",
    categories: [
      "Kendaraan Operasional",
      "Penyimpanan Arsip Legal",
      "Peralatan Logistik",
    ],
  },
] as const;

export function findOfficePresets(keys: readonly string[]): OfficeDivisionPreset[] {
  const wanted = new Set(keys);
  return OFFICE_DIVISION_PRESETS.filter((preset) => wanted.has(preset.key));
}
