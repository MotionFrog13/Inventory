import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import "dotenv/config";
// Impor relatif (bukan alias "@/") — ts-node tidak mengenal alias path.
import { isValidEmail, isValidOrgSlug, isValidUsername, normalizeEmail } from "../src/lib/utils";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

type Condition = "ACTIVE" | "BROKEN" | "REPAIR" | "RETIRED";

// Stok awal: seluruh kuantitas masuk ke satu bucket sesuai kondisi, menjaga
// invariant quantity = active + broken + repair + retired + reserved. Logika
// yang sama dipakai runtime di `initialStock()` (src/lib/stock.ts) — disalin
// agar seed tidak bergantung pada alias path "@/" saat dijalankan ts-node.
function stockFor(status: Condition, quantity = 1) {
  return {
    status,
    quantity,
    activeQty: status === "ACTIVE" ? quantity : 0,
    brokenQty: status === "BROKEN" ? quantity : 0,
    repairQty: status === "REPAIR" ? quantity : 0,
    retiredQty: status === "RETIRED" ? quantity : 0,
    reservedQty: 0,
  };
}

const DAY = 24 * 60 * 60 * 1000;
const fromNow = (days: number) => new Date(Date.now() + days * DAY);

// Urutan hapus mengikuti ketergantungan FK (anak lebih dulu).
async function wipe() {
  await prisma.activityLog.deleteMany();
  await prisma.bap.deleteMany();
  await prisma.mdmCommand.deleteMany();
  await prisma.mdmDevice.deleteMany();
  await prisma.transfer.deleteMany();
  await prisma.incident.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.userBranch.deleteMany();
  await prisma.user.deleteMany();
  await prisma.category.deleteMany();
  await prisma.division.deleteMany();
  await prisma.branch.deleteMany();
  await prisma.organization.deleteMany();
}

interface SeedUser {
  id: string;
  username: string;
  name: string;
  role: Role;
  divisionId: string | null;
  branchIds: string[];
  email?: string;
  staff?: boolean; // password staff123, selain itu admin123
}

interface SeedAsset {
  id: string;
  divisionId: string;
  categoryId: string;
  branchId: string;
  assetCode: string | null;
  name: string;
  serialNumber: string | null;
  brand: string;
  model: string;
  assignedTo: string | null;
  roomLocation: string | null;
  specs: string;
  purchaseDate: Date;
  warrantyDate: Date | null;
  stock: ReturnType<typeof stockFor>;
}

// ── Organisasi demo perkantoran multi-divisi ───────────────────────────────
const DEMO = "org-demo";

const DEMO_DIVISIONS = [
  { id: "div-it", name: "IT", description: "Perangkat komputasi, jaringan, server, dan periferal kerja" },
  { id: "div-ga", name: "General Affairs", description: "Furnitur kerja, ruang rapat, pantry, dan perlengkapan kantor" },
  { id: "div-facility", name: "Facility & Engineering", description: "Utilitas gedung, pendingin ruangan, kelistrikan, dan keselamatan kerja" },
  { id: "div-hr", name: "HR & People", description: "Perangkat absensi, pelatihan karyawan, dan perlengkapan onboarding" },
  { id: "div-finance", name: "Finance & Accounting", description: "Perangkat operasional keuangan, brankas, dan pengamanan arsip" },
  { id: "div-marketing", name: "Marketing & Creative", description: "Peralatan produksi konten, kamera, studio, dan perangkat event" },
];

// [id, divisionId, name]
const DEMO_CATEGORIES: [string, string, string][] = [
  ["cat-it-laptop", "div-it", "Laptop"],
  ["cat-it-pc", "div-it", "PC / Workstation"],
  ["cat-it-monitor", "div-it", "Monitor"],
  ["cat-it-printer", "div-it", "Printer & Scanner"],
  ["cat-it-router", "div-it", "Router & Access Point"],
  ["cat-it-server", "div-it", "Switch & Server"],
  ["cat-it-ups", "div-it", "UPS"],
  ["cat-it-aksesoris", "div-it", "Aksesoris & Kabel"],
  ["cat-ga-meja", "div-ga", "Meja Kerja"],
  ["cat-ga-kursi", "div-ga", "Kursi Ergonomis"],
  ["cat-ga-lemari", "div-ga", "Lemari Arsip"],
  ["cat-ga-meeting", "div-ga", "Peralatan Ruang Rapat"],
  ["cat-ga-pantry", "div-ga", "Pantry Kantor"],
  ["cat-ga-atk", "div-ga", "ATK & Perlengkapan"],
  ["cat-fac-ac", "div-facility", "AC / HVAC"],
  ["cat-fac-genset", "div-facility", "Genset"],
  ["cat-fac-cctv", "div-facility", "CCTV & Access Control"],
  ["cat-fac-panel", "div-facility", "Panel Listrik"],
  ["cat-fac-apar", "div-facility", "APAR & Keselamatan"],
  ["cat-hr-absensi", "div-hr", "Mesin Absensi"],
  ["cat-hr-training", "div-hr", "Peralatan Training"],
  ["cat-hr-onboarding", "div-hr", "Perlengkapan Onboarding"],
  ["cat-fin-brankas", "div-finance", "Brankas & Arsip"],
  ["cat-fin-hitung", "div-finance", "Mesin Hitung Uang"],
  ["cat-fin-shredder", "div-finance", "Paper Shredder"],
  ["cat-fin-perangkat", "div-finance", "Perangkat Keuangan"],
  ["cat-mkt-kamera", "div-marketing", "Kamera & Lensa"],
  ["cat-mkt-studio", "div-marketing", "Studio & Lighting"],
  ["cat-mkt-event", "div-marketing", "Perangkat Event"],
];

const DEMO_USERS: SeedUser[] = [
  { id: "user-superadmin", username: "superadmin", name: "Super Administrator", role: "SUPER_ADMIN", divisionId: null, branchIds: [], email: "superadmin@demo.local" },
  { id: "user-admin-it", username: "admin_it", name: "Admin IT Pusat", role: "DIVISION_ADMIN", divisionId: "div-it", branchIds: ["branch-jakarta"] },
  { id: "user-staff-it", username: "staff_it", name: "Staf IT Pusat", role: "DIVISION_STAFF", divisionId: "div-it", branchIds: ["branch-jakarta"], staff: true },
  { id: "user-admin-it-bandung", username: "admin_it_bandung", name: "Admin IT Cabang Bandung", role: "DIVISION_ADMIN", divisionId: "div-it", branchIds: ["branch-bandung"] },
  { id: "user-admin-ga", username: "admin_ga", name: "Admin General Affairs", role: "DIVISION_ADMIN", divisionId: "div-ga", branchIds: ["branch-jakarta"] },
  { id: "user-staff-ga", username: "staff_ga", name: "Staf General Affairs", role: "DIVISION_STAFF", divisionId: "div-ga", branchIds: ["branch-jakarta"], staff: true },
  { id: "user-admin-facility", username: "admin_facility", name: "Admin Facility & Engineering", role: "DIVISION_ADMIN", divisionId: "div-facility", branchIds: ["branch-jakarta", "branch-bandung"] },
  { id: "user-teknisi-facility", username: "teknisi_facility", name: "Teknisi Facility Regional", role: "DIVISION_STAFF", divisionId: "div-facility", branchIds: ["branch-jakarta", "branch-bandung"], staff: true },
  { id: "user-admin-hr", username: "admin_hr", name: "Admin HR & People", role: "DIVISION_ADMIN", divisionId: "div-hr", branchIds: ["branch-jakarta"] },
  { id: "user-admin-finance", username: "admin_finance", name: "Admin Finance & Accounting", role: "DIVISION_ADMIN", divisionId: "div-finance", branchIds: ["branch-jakarta"] },
  { id: "user-admin-marketing", username: "admin_marketing", name: "Admin Marketing & Creative", role: "DIVISION_ADMIN", divisionId: "div-marketing", branchIds: ["branch-jakarta", "branch-bandung"] },
];

const DEMO_ASSETS: SeedAsset[] = [
  // IT
  { id: "asset-laptop-dell-jkt", divisionId: "div-it", categoryId: "cat-it-laptop", branchId: "branch-jakarta", assetCode: "INV-IT-001", name: "Laptop Dell Latitude 5440", serialNumber: "DL-LAT-5440-001", brand: "Dell", model: "Latitude 5440", assignedTo: "Dina Kartika (Product Manager)", roomLocation: "Lt. 14 — Area Product", specs: "Intel Core i5-1345U, 16GB RAM, 512GB NVMe SSD", purchaseDate: new Date("2024-01-15"), warrantyDate: fromNow(365), stock: stockFor("ACTIVE") },
  { id: "asset-printer-hp-jkt", divisionId: "div-it", categoryId: "cat-it-printer", branchId: "branch-jakarta", assetCode: "INV-IT-002", name: "Printer HP LaserJet Pro M404dn", serialNumber: "HP-LJP-M404-001", brand: "HP", model: "LaserJet Pro M404dn", assignedTo: "Tim Operasional Lt. 12", roomLocation: "Lt. 12 — Ruang Print Center", specs: "Monochrome, Duplex, Gigabit LAN", purchaseDate: new Date("2023-06-20"), warrantyDate: fromNow(30), stock: stockFor("ACTIVE") },
  { id: "asset-server-dell-jkt", divisionId: "div-it", categoryId: "cat-it-server", branchId: "branch-jakarta", assetCode: "INV-IT-003", name: "Server Dell PowerEdge R450", serialNumber: "DL-PE-R450-001", brand: "Dell", model: "PowerEdge R450", assignedTo: "Tim Infrastruktur IT", roomLocation: "Lt. 12 — Ruang Server", specs: "Dual Xeon Silver 4310, 64GB ECC RAM, 4x 1.92TB SSD RAID 10", purchaseDate: new Date("2023-03-10"), warrantyDate: fromNow(-30), stock: stockFor("ACTIVE") },
  { id: "asset-pc-lenovo-jkt", divisionId: "div-it", categoryId: "cat-it-pc", branchId: "branch-jakarta", assetCode: "INV-IT-004", name: "Workstation Lenovo ThinkCentre M70s", serialNumber: "LN-TC-M70S-001", brand: "Lenovo", model: "ThinkCentre M70s Gen 3", assignedTo: "Raka Pratama (Data Analyst)", roomLocation: "Lt. 13 — Area Analytics", specs: "Intel Core i5-12400, 16GB RAM, 512GB SSD", purchaseDate: new Date("2022-11-01"), warrantyDate: fromNow(-30), stock: stockFor("BROKEN") },
  { id: "asset-kabel-lan-jkt", divisionId: "div-it", categoryId: "cat-it-aksesoris", branchId: "branch-jakarta", assetCode: "INV-IT-005", name: "Kabel LAN Cat6 3m", serialNumber: null, brand: "Belden", model: "Cat6 UTP 3m", assignedTo: "Gudang IT Support", roomLocation: "Lt. 12 — Ruang IT Support", specs: "UTP Cat6, panjang 3 meter, konektor RJ45", purchaseDate: new Date("2026-01-05"), warrantyDate: null, stock: stockFor("ACTIVE", 50) },
  { id: "asset-router-mikrotik-bdg", divisionId: "div-it", categoryId: "cat-it-router", branchId: "branch-bandung", assetCode: "INV-IT-006", name: "Router MikroTik RB4011iGS+", serialNumber: "MK-RB4011-001", brand: "MikroTik", model: "RB4011iGS+RM", assignedTo: "Tim IT Cabang Bandung", roomLocation: "Lt. 4 — Rak Jaringan", specs: "10x Gigabit Ethernet, 1x SFP+ 10Gbps, RouterOS L5", purchaseDate: new Date("2024-02-01"), warrantyDate: fromNow(365), stock: stockFor("ACTIVE") },
  { id: "asset-laptop-thinkpad-bdg", divisionId: "div-it", categoryId: "cat-it-laptop", branchId: "branch-bandung", assetCode: "INV-IT-007", name: "Laptop Lenovo ThinkPad X1 Carbon", serialNumber: "LN-X1C-G11-001", brand: "Lenovo", model: "ThinkPad X1 Carbon Gen 11", assignedTo: "Sari Wulandari (Branch Manager)", roomLocation: "Lt. 4 — Ruang Pimpinan", specs: "Intel Core i7-1355U, 16GB RAM, 512GB SSD", purchaseDate: new Date("2024-03-20"), warrantyDate: fromNow(365), stock: stockFor("REPAIR") },
  { id: "asset-ups-sby", divisionId: "div-it", categoryId: "cat-it-ups", branchId: "branch-surabaya", assetCode: "INV-IT-008", name: "UPS APC Smart-UPS 1500VA", serialNumber: "APC-SMT-1500-001", brand: "APC", model: "SMT1500I", assignedTo: "Tim IT Cabang Surabaya", roomLocation: "Lt. 6 — Ruang Server Cabang", specs: "1500VA/1000W, Pure Sine Wave, LCD Status", purchaseDate: new Date("2024-01-10"), warrantyDate: fromNow(365), stock: stockFor("ACTIVE") },

  // General Affairs
  { id: "asset-kursi-ergonomis-jkt", divisionId: "div-ga", categoryId: "cat-ga-kursi", branchId: "branch-jakarta", assetCode: "INV-GA-001", name: "Kursi Ergonomis Herman Miller Sayl", serialNumber: null, brand: "Herman Miller", model: "Sayl Task Chair", assignedTo: "Area Kerja Lt. 14", roomLocation: "Lt. 14 — Open Workspace", specs: "Sandaran suspensi 3D, armrest adjustable, garansi rangka", purchaseDate: new Date("2024-05-10"), warrantyDate: fromNow(365), stock: stockFor("ACTIVE", 12) },
  { id: "asset-proyektor-epson-jkt", divisionId: "div-ga", categoryId: "cat-ga-meeting", branchId: "branch-jakarta", assetCode: "INV-GA-002", name: "Proyektor Epson EB-2250U", serialNumber: "EP-2250U-001", brand: "Epson", model: "EB-2250U", assignedTo: "Tim General Affairs", roomLocation: "Lt. 15 — Ruang Rapat Nusantara", specs: "5000 Lumens, WUXGA 1920x1200, HDMI & Wireless", purchaseDate: new Date("2024-01-01"), warrantyDate: fromNow(60), stock: stockFor("ACTIVE") },
  { id: "asset-meja-rapat-bdg", divisionId: "div-ga", categoryId: "cat-ga-meja", branchId: "branch-bandung", assetCode: "INV-GA-003", name: "Meja Rapat Modular 10 Orang", serialNumber: null, brand: "Informa", model: "Executive Modular 320cm", assignedTo: "GA Cabang Bandung", roomLocation: "Lt. 4 — Ruang Rapat Parahyangan", specs: "Panjang 320cm, built-in power box & cable tray", purchaseDate: new Date("2023-08-01"), warrantyDate: fromNow(-30), stock: stockFor("ACTIVE", 2) },
  // Perlengkapan kantor ber-stok besar: 100 pcs ID card & lanyard, 8 di antaranya rusak.
  { id: "asset-idcard-jkt", divisionId: "div-ga", categoryId: "cat-ga-atk", branchId: "branch-jakarta", assetCode: "INV-GA-004", name: "Set ID Card & Lanyard Akses Kantor", serialNumber: null, brand: "HID / Generic", model: "RFID Prox + Lanyard", assignedTo: "Resepsionis & General Affairs", roomLocation: "Lt. 12 — Gudang GA", specs: "Kartu akses RFID 125kHz, holder PVC, lanyard perusahaan", purchaseDate: new Date("2026-02-01"), warrantyDate: null, stock: { ...stockFor("ACTIVE", 100), activeQty: 92, brokenQty: 8 } },

  // Facility & Engineering — tersebar di ketiga kantor (TC-USR-03, TC-TRF-05)
  { id: "asset-genset-jkt", divisionId: "div-facility", categoryId: "cat-fac-genset", branchId: "branch-jakarta", assetCode: "INV-FAC-001", name: "Genset Perkins 40 kVA", serialNumber: "PK-GEN-40-001", brand: "Perkins", model: "1103A-33TG1", assignedTo: "Tim Facility Gedung", roomLocation: "Basement 1 — Ruang Genset", specs: "40 kVA, silent type, panel ATS otomatis", purchaseDate: new Date("2022-07-01"), warrantyDate: fromNow(-120), stock: stockFor("ACTIVE") },
  { id: "asset-ac-jkt", divisionId: "div-facility", categoryId: "cat-fac-ac", branchId: "branch-jakarta", assetCode: "INV-FAC-002", name: "AC Daikin Cassette 3 PK", serialNumber: "DK-AC-3PK-JKT", brand: "Daikin", model: "FCFC71DVM4", assignedTo: "Tim Facility Gedung", roomLocation: "Lt. 12–15 — Area Kantor", specs: "3 PK, inverter cassette, kontrol sentral", purchaseDate: new Date("2024-05-01"), warrantyDate: fromNow(300), stock: stockFor("ACTIVE", 4) },
  { id: "asset-ac-bdg", divisionId: "div-facility", categoryId: "cat-fac-ac", branchId: "branch-bandung", assetCode: "INV-FAC-003", name: "AC Daikin Inverter 2 PK", serialNumber: "DK-AC-2PK-BDG", brand: "Daikin", model: "FTKC50", assignedTo: "Tim Facility Regional", roomLocation: "Lt. 4 — Area Kerja Cabang", specs: "2 PK, inverter, low watt", purchaseDate: new Date("2024-05-01"), warrantyDate: fromNow(300), stock: stockFor("ACTIVE", 3) },
  { id: "asset-cctv-sby", divisionId: "div-facility", categoryId: "cat-fac-cctv", branchId: "branch-surabaya", assetCode: "INV-FAC-004", name: "CCTV Hikvision DS-2CD2143G2-I", serialNumber: "HK-CCTV-SBY-001", brand: "Hikvision", model: "DS-2CD2143G2-I", assignedTo: "Tim Keamanan Cabang Surabaya", roomLocation: "Lt. 6 — Koridor & Lobi", specs: "4MP, WDR, IR 30m, PoE Dome", purchaseDate: new Date("2023-02-01"), warrantyDate: fromNow(-60), stock: stockFor("ACTIVE", 6) },

  // HR & People
  { id: "asset-absensi-jkt", divisionId: "div-hr", categoryId: "cat-hr-absensi", branchId: "branch-jakarta", assetCode: "INV-HR-001", name: "Mesin Absensi ZKTeco SpeedFace V5L", serialNumber: "ZK-SF-V5L-001", brand: "ZKTeco", model: "SpeedFace-V5L", assignedTo: "Tim HR Operations", roomLocation: "Lt. 12 — Lobi Utama", specs: "Face recognition, palm, RFID, LAN & Wi-Fi", purchaseDate: new Date("2024-06-15"), warrantyDate: fromNow(240), stock: stockFor("ACTIVE", 2) },
  { id: "asset-audio-training-jkt", divisionId: "div-hr", categoryId: "cat-hr-training", branchId: "branch-jakarta", assetCode: "INV-HR-002", name: "Wireless Mic Training Sennheiser EW-D", serialNumber: "SN-EWD-001", brand: "Sennheiser", model: "EW-D 835-S", assignedTo: "Tim Learning & Development", roomLocation: "Lt. 13 — Ruang Training", specs: "Digital UHF, 2 handheld mic, receiver rack", purchaseDate: new Date("2024-09-01"), warrantyDate: fromNow(200), stock: stockFor("ACTIVE") },

  // Finance & Accounting
  { id: "asset-brankas-jkt", divisionId: "div-finance", categoryId: "cat-fin-brankas", branchId: "branch-jakarta", assetCode: "INV-FIN-001", name: "Brankas Tahan Api Chubbsafes Cobra", serialNumber: "CS-CBR-001", brand: "Chubbsafes", model: "Cobra Executive B Size 4", assignedTo: "Nadia Putri (Finance Manager)", roomLocation: "Lt. 13 — Ruang Finance", specs: "Tahan api 60 menit, kunci kombinasi digital & manual", purchaseDate: new Date("2023-04-12"), warrantyDate: fromNow(400), stock: stockFor("ACTIVE") },
  { id: "asset-shredder-jkt", divisionId: "div-finance", categoryId: "cat-fin-shredder", branchId: "branch-jakarta", assetCode: "INV-FIN-002", name: "Paper Shredder Fellowes 99Ci", serialNumber: "FL-99CI-001", brand: "Fellowes", model: "Powershred 99Ci", assignedTo: "Tim Accounting & Pajak", roomLocation: "Lt. 13 — Area Arsip Finance", specs: "Cross-cut P-4, kapasitas 18 lembar, anti-jam", purchaseDate: new Date("2024-08-18"), warrantyDate: fromNow(180), stock: stockFor("ACTIVE") },

  // Marketing & Creative
  { id: "asset-kamera-sony-jkt", divisionId: "div-marketing", categoryId: "cat-mkt-kamera", branchId: "branch-jakarta", assetCode: "INV-MKT-001", name: "Kamera Mirrorless Sony Alpha 7 IV", serialNumber: "SN-A7M4-001", brand: "Sony", model: "ILCE-7M4 + 24-70mm GM II", assignedTo: "Bagas Adriansyah (Creative Lead)", roomLocation: "Lt. 14 — Studio Konten", specs: "33MP Full-Frame, 4K 60p, lensa FE 24-70mm f/2.8", purchaseDate: new Date("2024-11-01"), warrantyDate: fromNow(280), stock: stockFor("ACTIVE") },
  { id: "asset-lighting-bdg", divisionId: "div-marketing", categoryId: "cat-mkt-studio", branchId: "branch-bandung", assetCode: "INV-MKT-002", name: "Lighting Studio Godox SL150W III", serialNumber: "GD-SL150-001", brand: "Godox", model: "SL150III Bi-Color", assignedTo: "Tim Aktivasi Bandung", roomLocation: "Lt. 4 — Ruang Kreatif", specs: "150W LED Bi-Color + Softbox Octagon 95cm + Lightstand", purchaseDate: new Date("2025-02-10"), warrantyDate: fromNow(320), stock: stockFor("ACTIVE", 2) },
];

async function createUsers(organizationId: string, users: SeedUser[], adminHash: string, staffHash: string) {
  for (const u of users) {
    await prisma.user.create({
      data: {
        id: u.id,
        organizationId,
        username: u.username,
        name: u.name,
        role: u.role,
        email: u.email ?? null,
        password: u.staff ? staffHash : adminHash,
        divisionId: u.divisionId,
        // Nested create: organizationId UserBranch diwarisi dari User.
        branches: { create: u.branchIds.map((branchId) => ({ branchId })) },
      },
    });
  }
}

async function seedDemo(adminHash: string, staffHash: string) {
  await prisma.organization.create({
    data: { id: DEMO, name: "PT Nusantara Kerja Mandiri", slug: "demo" },
  });

  await prisma.branch.createMany({
    data: [
      {
        id: "branch-jakarta",
        organizationId: DEMO,
        name: "Kantor Pusat Jakarta",
        location: "Menara Sudirman Lt. 12–15, Jl. Jend. Sudirman Kav. 52-53, Jakarta Selatan 12190",
      },
      {
        id: "branch-bandung",
        organizationId: DEMO,
        name: "Kantor Cabang Bandung",
        location: "Gedung Asia Afrika Lt. 4, Jl. Asia Afrika No. 88, Bandung 40111",
      },
      {
        id: "branch-surabaya",
        organizationId: DEMO,
        name: "Kantor Cabang Surabaya",
        location: "Graha Tunjungan Lt. 6, Jl. Basuki Rahmat No. 105, Surabaya 60271",
      },
    ],
  });

  await prisma.division.createMany({ data: DEMO_DIVISIONS.map((d) => ({ ...d, organizationId: DEMO })) });
  await prisma.category.createMany({
    data: DEMO_CATEGORIES.map(([id, divisionId, name]) => ({ id, divisionId, name, organizationId: DEMO })),
  });

  await createUsers(DEMO, DEMO_USERS, adminHash, staffHash);

  for (const { stock, ...asset } of DEMO_ASSETS) {
    await prisma.asset.create({ data: { ...asset, ...stock, organizationId: DEMO } });
  }

  await prisma.incident.createMany({
    data: [
      { id: "incident-pc-jkt", organizationId: DEMO, assetId: "asset-pc-lenovo-jkt", quantity: 1, description: "Workstation tidak bisa menyala. Indikator power mati total, sudah dicoba ganti kabel power.", reportedAt: new Date("2025-06-10"), handledBy: "Staf IT Pusat" },
      { id: "incident-laptop-bdg", organizationId: DEMO, assetId: "asset-laptop-thinkpad-bdg", quantity: 1, description: "Layar laptop berkedip-kedip saat dipakai presentasi. Kemungkinan kabel flex display longgar.", reportedAt: new Date("2025-06-15"), handledBy: "Admin IT Cabang Bandung" },
      { id: "incident-idcard-jkt", organizationId: DEMO, assetId: "asset-idcard-jkt", quantity: 8, description: "8 kartu akses RFID tidak terbaca pada pintu akses lantai 14 dan klip lanyard patah.", reportedAt: new Date("2026-08-01"), handledBy: "Staf General Affairs" },
    ],
  });

  await prisma.transfer.create({
    data: {
      id: "transfer-sample-001",
      organizationId: DEMO,
      assetId: "asset-router-mikrotik-bdg",
      fromBranchId: "branch-bandung",
      toBranchId: "branch-surabaya",
      reason: "Relokasi perangkat jaringan untuk ekspansi ruang kerja Kantor Cabang Surabaya",
      status: "PENDING",
      requestedById: "user-admin-it-bandung",
      transferredAt: new Date("2026-06-20"),
    },
  });
}

// ── Organisasi uji kedua (hanya mode saas) — membuktikan isolasi tenant ────
const UJI_B = "org-uji-b";

async function seedOrgB(adminHash: string) {
  await prisma.organization.create({ data: { id: UJI_B, name: "PT Mitra Uji B", slug: "uji-b" } });
  await prisma.branch.createMany({
    data: [
      { id: "branch-b1", organizationId: UJI_B, name: "Kantor B1", location: "Alamat kantor uji B1" },
      { id: "branch-b2", organizationId: UJI_B, name: "Kantor B2", location: "Alamat kantor uji B2" },
    ],
  });
  await prisma.division.create({ data: { id: "div-b-it", organizationId: UJI_B, name: "IT" } });
  await prisma.category.create({ data: { id: "cat-b-laptop", organizationId: UJI_B, divisionId: "div-b-it", name: "Laptop" } });

  // Username SAMA dengan organisasi demo — login wajib memilih akun lewat kode organisasi.
  await createUsers(
    UJI_B,
    [
      { id: "user-b-superadmin", username: "superadmin", name: "Super Admin Org B", role: "SUPER_ADMIN", divisionId: null, branchIds: [], email: "superadmin@uji-b.local" },
      { id: "user-b-admin-it", username: "admin_it", name: "Admin IT Org B", role: "DIVISION_ADMIN", divisionId: "div-b-it", branchIds: ["branch-b1"] },
    ],
    adminHash,
    adminHash
  );

  // 5 pcs: 4 aktif + 1 dipesan BAP PENDING (invariant tetap terjaga).
  await prisma.asset.create({
    data: {
      id: "asset-b-laptop",
      organizationId: UJI_B,
      divisionId: "div-b-it",
      categoryId: "cat-b-laptop",
      branchId: "branch-b1",
      assetCode: "B-INV-001",
      name: "Laptop Org B",
      serialNumber: "B-LAPTOP-001",
      assignedTo: "Tim IT Org B",
      roomLocation: "Lt. 2 — Ruang IT",
      ...stockFor("ACTIVE", 5),
      activeQty: 4,
      reservedQty: 1,
    },
  });
  await prisma.transfer.create({
    data: {
      id: "transfer-b-001",
      organizationId: UJI_B,
      assetId: "asset-b-laptop",
      fromBranchId: "branch-b1",
      toBranchId: "branch-b2",
      reason: "Uji isolasi organisasi",
      status: "PENDING",
      requestedById: "user-b-admin-it",
    },
  });
  await prisma.bap.create({
    data: {
      id: "bap-b-001",
      organizationId: UJI_B,
      assetId: "asset-b-laptop",
      quantity: 1,
      sourceCondition: "ACTIVE",
      fileUrl: "/uploads/bap/seed/uji-b.pdf",
      status: "PENDING",
      previousStatus: "ACTIVE",
      requestedById: "user-b-admin-it",
    },
  });
}

// ── Bootstrap produksi (SEED_MODE=bootstrap) ───────────────────────────────
// TIDAK menghapus apa pun: membuat SATU organisasi beserta Super Admin
// pertamanya, hanya bila database belum memuat organisasi sama sekali. Dipakai
// kontainer produksi (docker/entrypoint.sh) pada start pertama; divisi, kantor,
// dan pengguna lain dibuat Super Admin lewat antarmuka.
const env = (name: string) => process.env[name]?.trim() || undefined;

async function bootstrap() {
  if ((await prisma.organization.count()) > 0) {
    console.log("ℹ️  Database sudah memuat organisasi — bootstrap dilewati.");
    return;
  }

  const orgName = env("ORG_NAME") ?? "Organisasi Saya";
  const slug = env("ORG_SLUG") ?? "main";
  const name = env("ADMIN_NAME") ?? "Super Administrator";
  const username = env("ADMIN_USERNAME") ?? "superadmin";
  const email = normalizeEmail(env("ADMIN_EMAIL") ?? "admin@inventory.local");
  const password = process.env.ADMIN_PASSWORD ?? "";

  const errors: string[] = [];
  if (!isValidOrgSlug(slug)) errors.push("ORG_SLUG harus cocok ^[a-z0-9-]{3,32}$");
  if (!isValidUsername(username)) errors.push("ADMIN_USERNAME harus cocok ^[a-z0-9._-]{3,32}$");
  // Super Admin wajib punya email (CLAUDE.md §2).
  if (!email || !isValidEmail(email)) errors.push("ADMIN_EMAIL wajib berupa email yang valid");
  if (password.length < 8) errors.push("ADMIN_PASSWORD minimal 8 karakter");
  if (errors.length > 0) throw new Error(`Bootstrap dibatalkan:\n  - ${errors.join("\n  - ")}`);

  const hash = await bcrypt.hash(password, 12);
  await prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({ data: { name: orgName, slug } });
    await tx.user.create({
      data: { organizationId: org.id, username, email, name, role: "SUPER_ADMIN", password: hash, divisionId: null },
    });
  });

  console.log(`✅ Organisasi "${orgName}" (kode: ${slug}) dibuat.`);
  console.log(`✅ Super Admin dibuat — username: ${username}, email: ${email}`);
}

async function main() {
  // Gagal tertutup: nilai SEED_MODE yang salah ketik TIDAK boleh jatuh ke seed
  // demo yang menghapus seluruh data.
  const mode = process.env.SEED_MODE || "demo";
  if (mode === "bootstrap") return bootstrap();
  if (mode !== "demo") throw new Error(`SEED_MODE tidak dikenal: "${mode}" (pilihan: demo, bootstrap)`);

  // PENGAMAN: seed ini menghapus SELURUH data termasuk organisasi, pengguna,
  // dan audit log. Jalankan hanya di development/QA. Untuk menimpa pengaman
  // ini secara sadar, set ALLOW_DESTRUCTIVE_SEED=true.
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DESTRUCTIVE_SEED !== "true") {
    throw new Error(
      "Seed dibatalkan: NODE_ENV=production. Seed ini menghapus seluruh data. " +
        "Set ALLOW_DESTRUCTIVE_SEED=true hanya jika Anda benar-benar bermaksud mengosongkan database ini."
    );
  }

  const saas = process.env.APP_MODE === "saas";
  console.log(`🌱 Seeding database (APP_MODE=${saas ? "saas" : "self-hosted"})...`);
  await wipe();

  const adminHash = await bcrypt.hash("admin123", 12);
  const staffHash = await bcrypt.hash("staff123", 12);

  await seedDemo(adminHash, staffHash);
  console.log(`✅ Organisasi "PT Nusantara Kerja Mandiri" (kode: demo): 3 kantor, ${DEMO_DIVISIONS.length} divisi, ${DEMO_CATEGORIES.length} kategori, ${DEMO_USERS.length} pengguna, ${DEMO_ASSETS.length} aset`);

  if (saas) {
    await seedOrgB(adminHash);
    console.log('✅ Organisasi "PT Mitra Uji B" (kode: uji-b) untuk uji isolasi');
  }

  console.log("\nAkun (kode organisasi: demo) — password admin123 / staff123:");
  for (const u of DEMO_USERS) {
    console.log(`  ${u.username.padEnd(22)} ${u.staff ? "staff123" : "admin123"}  ${u.role}`);
  }
  if (saas) console.log("\nAkun (kode organisasi: uji-b): superadmin / admin123, admin_it / admin123");
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
