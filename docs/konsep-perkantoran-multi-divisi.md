# Konsep Baru: Sistem Inventaris Perkantoran Multi-Divisi

Dokumen ini merangkum perubahan fokus sistem **Inventory** dari konteks restoran/F&B multi-outlet menjadi **Sistem Manajemen Aset & Inventaris Perkantoran Multi-Divisi (Corporate Office Inventory)**.

## 1. Pergeseran Domain & Terminologi

| Aspek | Sebelumnya (Restoran / F&B) | Sekarang (Perkantoran Multi-Divisi) |
|---|---|---|
| **Entitas Lokasi (`Branch`)** | Outlet restoran | **Kantor** (*Head Office & Branch Offices*), mis. Kantor Pusat Jakarta, Kantor Cabang Bandung, Kantor Cabang Surabaya |
| **Struktur Divisi** | 3 divisi F&B (IT, Kitchen, Engineering) | **Multi-Divisi Perkantoran** dinamis + **Template Divisi Kantor 1-klik** (IT, General Affairs, Facility & Engineering, HR & People, Finance & Accounting, Marketing & Creative, Operations & Legal) |
| **Identitas Aset** | Nama, serial, brand, model | Ditambah **Kode Aset / Asset Tag (`assetCode`)**, **Penanggung Jawab / Pemegang (`assignedTo`)**, dan **Ruangan / Lantai (`roomLocation`)** |
| **Cakupan Keamanan 3 Sumbu** | `Organisasi × Divisi × Outlet` | **`Organisasi × Divisi × Kantor`** (tetap fail-closed, 3 tingkat peran: Super Admin, Admin Divisi, Staf Divisi) |
| **Contoh Stok Massal** | Sumpit Kayu 100 pcs | Kabel LAN Cat6 50 pcs (IT), Set ID Card & Lanyard 100 pcs (GA), Kursi Ergonomis 12 pcs (GA) |

## 2. Arsitektur & Fitur Utama Perkantoran

1. **Atribut Aset Perkantoran (`Asset`)**:
   - `assetCode`: Kode inventaris / Asset Tag resmi perusahaan (unik per organisasi, opsional, dapat dicari).
   - `assignedTo`: Karyawan, tim, atau unit kerja yang bertanggung jawab memegang aset.
   - `roomLocation`: Posisi detail di dalam gedung kantor (lantai, ruang rapat, ruang server, gudang, area divisi).
2. **Template Divisi Perkantoran (`POST /api/divisions/presets` + UI `/divisions`)**:
   - Memungkinkan Super Admin menyiapkan 7 divisi korporat standar beserta 32 kategori aset siap pakai secara instan dan idempoten tanpa menimpa data yang sudah ada.
3. **Visibilitas Lintas Divisi & Lintas Kantor**:
   - **Dashboard (`/`)**: Tabel *Ringkasan per Divisi* menampilkan deskripsi divisi, jumlah kategori, item, serta rincian stok aktif/rusak/perbaikan per divisi.
   - **Detail Kantor (`/branches/[id]`)**: Menampilkan **Distribusi Aset per Divisi di Kantor Ini** (tautan drill-down langsung ke daftar aset per divisi & kantor), plus kolom **Pemegang & Ruangan**.
   - **Daftar Aset (`/assets`)**: Pencarian mencakup nama aset, kode aset (`assetCode`), serial number, brand, model, pemegang (`assignedTo`), dan ruangan (`roomLocation`).
4. **Alur Kerja Tetap Terjaga**:
   - Isolasi multi-tenant (`tenantDb` + FK komposit), RBAC tiga tingkat, model stok per kondisi, persetujuan mutasi antar-kantor (hanya admin kantor asal), BAP dengan kompresi WebP & penyimpanan privat, tiket insiden, dan Activity Log read-only seluruhnya dipertahankan dan diuji ulang.
