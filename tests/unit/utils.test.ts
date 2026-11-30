import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VALID_ROLES,
  branchScopeLabel,
  divisionScopeLabel,
  isAdminRole,
  isValidEmail,
  isValidOrgSlug,
  isValidUsername,
  normalizeAssetCode,
  normalizeEmail,
  normalizeName,
  normalizeOptionalText,
  roleLabel,
} from "../../src/lib/utils";
import { OFFICE_DIVISION_PRESETS, findOfficePresets } from "../../src/lib/office-presets";

test("VALID_ROLES berisi tiga tingkat peran", () => {
  assert.deepEqual([...VALID_ROLES], ["SUPER_ADMIN", "DIVISION_ADMIN", "DIVISION_STAFF"]);
});

test("roleLabel menggabungkan tingkat peran dan nama divisi", () => {
  assert.equal(roleLabel("SUPER_ADMIN", "IT"), "Super Admin");
  assert.equal(roleLabel("DIVISION_ADMIN", "General Affairs"), "Admin General Affairs");
  assert.equal(roleLabel("DIVISION_STAFF", "Facility & Engineering"), "Staf Facility & Engineering");
  assert.equal(roleLabel("DIVISION_ADMIN", null), "Admin Divisi");
  assert.equal(roleLabel("DIVISION_STAFF"), "Staf Divisi");
});

test("isAdminRole hanya untuk SUPER_ADMIN dan DIVISION_ADMIN", () => {
  assert.equal(isAdminRole("SUPER_ADMIN"), true);
  assert.equal(isAdminRole("DIVISION_ADMIN"), true);
  assert.equal(isAdminRole("DIVISION_STAFF"), false);
  assert.equal(isAdminRole("ADMIN_IT"), false); // peran lama tidak dikenali
  assert.equal(isAdminRole(null), false);
});

test("isValidUsername: huruf kecil, angka, . _ -, 3–32 karakter, tanpa @", () => {
  assert.equal(isValidUsername("admin_it"), true);
  assert.equal(isValidUsername("a.b-c_1"), true);
  assert.equal(isValidUsername("ab"), false);
  assert.equal(isValidUsername("Admin"), false);
  assert.equal(isValidUsername("user@demo"), false);
  assert.equal(isValidUsername("a".repeat(33)), false);
});

test("isValidOrgSlug: huruf kecil, angka, tanda hubung, 3–32 karakter", () => {
  assert.equal(isValidOrgSlug("demo"), true);
  assert.equal(isValidOrgSlug("uji-b"), true);
  assert.equal(isValidOrgSlug("ab"), false);
  assert.equal(isValidOrgSlug("Demo"), false);
  assert.equal(isValidOrgSlug("uji_b"), false);
});

test("normalizeEmail dan isValidEmail", () => {
  assert.equal(normalizeEmail("  Admin@Demo.Local "), "admin@demo.local");
  assert.equal(normalizeEmail(""), null);
  assert.equal(normalizeEmail(undefined), null);
  assert.equal(isValidEmail("admin@demo.local"), true);
  assert.equal(isValidEmail("admin@demo"), false);
});

test("normalizeName merapikan spasi dan membatasi panjang", () => {
  assert.equal(normalizeName("  Peralatan   Ruang Rapat "), "Peralatan Ruang Rapat");
  assert.equal(normalizeName("   "), null);
  assert.equal(normalizeName("x".repeat(61)), null);
  assert.equal(normalizeName(42), null);
});

test("normalizeAssetCode dan normalizeOptionalText untuk atribut kantor", () => {
  assert.equal(normalizeAssetCode("  INV-IT-001  "), "INV-IT-001");
  assert.equal(normalizeAssetCode("   "), null);
  assert.equal(normalizeAssetCode(null), null);
  assert.equal(normalizeAssetCode("x".repeat(41)), false);
  assert.equal(normalizeAssetCode(123), false);

  assert.equal(normalizeOptionalText("  Lt. 14  —  Ruang IT "), "Lt. 14 — Ruang IT");
  assert.equal(normalizeOptionalText(""), null);
  assert.equal(normalizeOptionalText("a".repeat(121)), false);
});

test("OFFICE_DIVISION_PRESETS memuat divisi perkantoran standar", () => {
  assert.ok(OFFICE_DIVISION_PRESETS.length >= 6);
  const picked = findOfficePresets(["it", "ga", "unknown"]);
  assert.deepEqual(picked.map((p) => p.key), ["it", "ga"]);
});

test("label cakupan divisi & kantor", () => {
  const org = { name: "PT Nusantara Kerja Mandiri" };
  assert.equal(divisionScopeLabel({ division: null }), "Semua Divisi");
  assert.equal(divisionScopeLabel({ division: { name: "General Affairs" } }), "General Affairs");
  assert.equal(branchScopeLabel({ role: "SUPER_ADMIN", branches: [], organization: org }), "seluruh kantor PT Nusantara Kerja Mandiri");
  assert.equal(branchScopeLabel({ role: "DIVISION_ADMIN", branches: [{ name: "Kantor Pusat Jakarta" }], organization: org }), "Kantor Pusat Jakarta");
  assert.equal(branchScopeLabel({ role: "DIVISION_ADMIN", branches: [{ name: "Bandung" }], organization: org }), "kantor Bandung");
  assert.equal(branchScopeLabel({ role: "DIVISION_ADMIN", branches: [{ name: "Bandung" }], organization: org }, "en"), "Bandung office");
  assert.equal(
    branchScopeLabel({ role: "DIVISION_STAFF", branches: [{ name: "Kantor Pusat Jakarta" }, { name: "Kantor Cabang Bandung" }], organization: org }),
    "2 kantor (Kantor Pusat Jakarta, Kantor Cabang Bandung)"
  );
});
