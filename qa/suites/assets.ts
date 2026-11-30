import { BASE_URL, headersFor, jsonHeaders, qaDb, recordResult, runTest, safeJson } from "../context";

export async function run() {
  // TC-RBAC-01 — staf tidak dapat mengedit spesifikasi aset
  try {
    const res = await fetch(`${BASE_URL}/api/assets/asset-laptop-dell-jkt`, {
      method: "PUT",
      headers: headersFor("STAFF_IT", { "Content-Type": "application/json" }),
      body: JSON.stringify({ name: "Updated by Staff" }),
    });
    const data = await safeJson(res);
    const passed = res.status === 403;
    recordResult(
      "RBAC-01",
      "Staff (STAFF_IT) cannot edit asset specs",
      passed,
      passed ? "Correctly blocked with 403" : `Failed with status ${res.status}: ${JSON.stringify(data)}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    recordResult("RBAC-01", "Staff (STAFF_IT) cannot edit asset specs", false, message);
  }

  // TC-SEP-01 — Admin IT tidak dapat membuka aset divisi General Affairs
  try {
    const res = await fetch(`${BASE_URL}/api/assets/asset-kursi-ergonomis-jkt`, {
      method: "GET",
      headers: headersFor("ADMIN_IT"),
    });
    const data = await safeJson(res);
    const passed = res.status === 403 && data?.error === "Unauthorized cross-division access detected.";
    recordResult(
      "SEP-01",
      "Admin IT blocked from General Affairs division asset",
      passed,
      passed ? "Correctly blocked with 403 cross-division" : `Failed with status ${res.status}, error: ${data?.error ?? "-"}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    recordResult("SEP-01", "Admin IT blocked from General Affairs division asset", false, message);
  }

  // TC-SEP-02 — Admin General Affairs tidak dapat membuka aset divisi IT
  try {
    const res = await fetch(`${BASE_URL}/api/assets/asset-laptop-dell-jkt`, {
      method: "GET",
      headers: headersFor("ADMIN_GA"),
    });
    const passed = res.status === 403;
    recordResult(
      "SEP-02",
      "Admin General Affairs blocked from IT division asset",
      passed,
      passed ? "Correctly blocked with 403" : `Failed with status ${res.status}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    recordResult("SEP-02", "Admin General Affairs blocked from IT division asset", false, message);
  }

  // TC-SEP-03 — Super Admin dapat membuka aset semua divisi
  try {
    const resIt = await fetch(`${BASE_URL}/api/assets/asset-laptop-dell-jkt`, {
      method: "GET",
      headers: headersFor("SUPER_ADMIN"),
    });
    const resGa = await fetch(`${BASE_URL}/api/assets/asset-kursi-ergonomis-jkt`, {
      method: "GET",
      headers: headersFor("SUPER_ADMIN"),
    });
    const passed = resIt.status === 200 && resGa.status === 200;
    recordResult(
      "SEP-03",
      "Super Admin has full access to IT and General Affairs divisions",
      passed,
      passed ? "Succeeded accessing both" : `Failed: IT code ${resIt.status}, GA code ${resGa.status}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    recordResult("SEP-03", "Super Admin has full access to IT and General Affairs divisions", false, message);
  }

  // Sudut pandang: `admin_it_bandung` (Kantor Cabang Bandung) terhadap aset
  // milik Kantor Pusat Jakarta — kebocoran antar kantor hanya terlihat dari akun ini.
  const jakartaAssetId = "asset-laptop-dell-jkt";

  // TC-BR-01: daftar aset tidak boleh memuat aset kantor lain
  try {
    const res = await fetch(`${BASE_URL}/api/assets?limit=100`, {
      method: "GET",
      headers: headersFor("ADMIN_IT_BANDUNG"),
    });
    const data = await safeJson(res);
    const assets: Array<{ branchId: string }> = data?.data?.assets ?? [];
    const leaked = assets.filter((a) => a.branchId !== "branch-bandung");

    const passed = res.status === 200 && assets.length > 0 && leaked.length === 0;
    recordResult(
      "BR-01",
      "Asset list is scoped to the user's own office",
      passed,
      passed
        ? `${assets.length} aset, seluruhnya milik branch-bandung`
        : `Status: ${res.status}, total: ${assets.length}, bocor dari kantor lain: ${leaked.length}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    recordResult("BR-01", "Asset list is scoped to the user's own office", false, message);
  }

  // TC-BR-02: detail aset kantor lain ditolak 403 (bukan 404, bukan data aset)
  try {
    const res = await fetch(`${BASE_URL}/api/assets/${jakartaAssetId}`, {
      method: "GET",
      headers: headersFor("ADMIN_IT_BANDUNG"),
    });
    const data = await safeJson(res);

    const passed = res.status === 403 && data?.error === "Unauthorized cross-branch access detected.";
    recordResult(
      "BR-02",
      "Reading an asset from another office returns 403",
      passed,
      passed ? "403 cross-branch" : `Status: ${res.status}, error: ${data?.error ?? "-"}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    recordResult("BR-02", "Reading an asset from another office returns 403", false, message);
  }

  // TC-BR-03: membuat aset di kantor lain ditolak 403
  try {
    const res = await fetch(`${BASE_URL}/api/assets`, {
      method: "POST",
      headers: headersFor("ADMIN_IT_BANDUNG", { "Content-Type": "application/json" }),
      body: JSON.stringify({
        name: "QA Cross-Branch Asset",
        categoryId: "cat-it-laptop",
        status: "ACTIVE",
        branchId: "branch-jakarta",
      }),
    });
    const data = await safeJson(res);

    // Tanpa branchId: pemegang satu kantor otomatis ke kantornya; pemegang
    // beberapa kantor wajib memilih (400) — tidak pernah ditebak.
    const autoRes = await fetch(`${BASE_URL}/api/assets`, {
      method: "POST",
      headers: headersFor("ADMIN_IT_BANDUNG", { "Content-Type": "application/json" }),
      body: JSON.stringify({ name: "QA Auto Branch Asset", categoryId: "cat-it-laptop", status: "ACTIVE" }),
    });
    const auto = await safeJson(autoRes);
    if (auto?.data?.id) {
      await fetch(`${BASE_URL}/api/assets/${auto.data.id}`, { method: "DELETE", headers: headersFor("SUPER_ADMIN") });
    }
    const multiRes = await fetch(`${BASE_URL}/api/assets`, {
      method: "POST",
      headers: headersFor("ADMIN_FACILITY", { "Content-Type": "application/json" }),
      body: JSON.stringify({ name: "QA Multi Office Asset", categoryId: "cat-fac-ac", status: "ACTIVE" }),
    });
    const multi = await safeJson(multiRes);
    if (multi?.data?.id) {
      await fetch(`${BASE_URL}/api/assets/${multi.data.id}`, { method: "DELETE", headers: headersFor("SUPER_ADMIN") });
    }

    const passed =
      res.status === 403 &&
      autoRes.status === 201 && auto?.data?.branchId === "branch-bandung" &&
      multiRes.status === 400;
    recordResult(
      "BR-03",
      "Creating an asset in another office returns 403",
      passed,
      passed
        ? "403 ditolak; tanpa branchId → kantor tunggal pengguna (201), pemegang beberapa kantor 400"
        : `lain=${res.status} (${data?.error ?? "-"}), otomatis=${autoRes.status}/${auto?.data?.branchId ?? "-"}, multi=${multiRes.status}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    recordResult("BR-03", "Creating an asset in another office returns 403", false, message);
  }

  // TC-BR-04: `?branchId=` milik kantor lain DIABAIKAN, bukan dituruti
  try {
    const res = await fetch(`${BASE_URL}/api/assets?branchId=branch-jakarta&limit=100`, {
      method: "GET",
      headers: headersFor("ADMIN_IT_BANDUNG"),
    });
    const data = await safeJson(res);
    const assets: Array<{ branchId: string }> = data?.data?.assets ?? [];
    const leaked = assets.filter((a) => a.branchId !== "branch-bandung");

    // Hasil yang benar: tetap aset Bandung (filter diabaikan) — bukan aset Jakarta.
    const passed = res.status === 200 && assets.length > 0 && leaked.length === 0;
    recordResult(
      "BR-04",
      "A branchId query param cannot widen access beyond the user's office",
      passed,
      passed
        ? `Filter diabaikan, tetap ${assets.length} aset branch-bandung`
        : `Status: ${res.status}, total: ${assets.length}, bocor: ${leaked.length}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    recordResult("BR-04", "A branchId query param cannot widen access beyond the user's office", false, message);
  }

  await runTest("DIV-03", "Kategori dari divisi lain ditolak saat membuat maupun mengubah aset", async () => {
    const create = await fetch(`${BASE_URL}/api/assets`, {
      method: "POST",
      headers: jsonHeaders("SUPER_ADMIN"),
      body: JSON.stringify({ name: "QA Salah Kategori", divisionId: "div-it", categoryId: "cat-ga-kursi", branchId: "branch-jakarta", status: "ACTIVE" }),
    });
    const update = await fetch(`${BASE_URL}/api/assets/asset-laptop-dell-jkt`, {
      method: "PUT",
      headers: jsonHeaders("ADMIN_IT"),
      body: JSON.stringify({ categoryId: "cat-ga-kursi" }),
    });
    return { passed: create.status === 400 && update.status === 400, notes: `create=${create.status} update=${update.status}` };
  });

  await runTest("ORG-01", "Daftar aset tidak pernah memuat aset organisasi lain", async () => {
    const body = await safeJson(await fetch(`${BASE_URL}/api/assets?limit=100`, { headers: headersFor("SUPER_ADMIN") }));
    const ids: string[] = (body?.data?.assets ?? []).map((a: { id: string }) => a.id);
    const demoTotal = await qaDb().asset.count({ where: { organizationId: "org-demo" } });
    const passed = !ids.includes("asset-b-laptop") && body?.data?.pagination?.total === demoTotal;
    return { passed, notes: `total=${body?.data?.pagination?.total} (demo=${demoTotal}), memuat B: ${ids.includes("asset-b-laptop")}` };
  });

  await runTest("ORG-02", "Aset organisasi lain: GET/PUT/DELETE membalas 404 tanpa data", async () => {
    const url = `${BASE_URL}/api/assets/asset-b-laptop`;
    const get = await fetch(url, { headers: headersFor("SUPER_ADMIN") });
    const getBody = await safeJson(get);
    const put = await fetch(url, { method: "PUT", headers: jsonHeaders("SUPER_ADMIN"), body: JSON.stringify({ name: "Dibajak" }) });
    const del = await fetch(url, { method: "DELETE", headers: headersFor("SUPER_ADMIN") });
    const stillThere = await safeJson(await fetch(url, { headers: headersFor("B_SUPER_ADMIN") }));
    const passed =
      get.status === 404 && getBody?.data == null && put.status === 404 && del.status === 404 &&
      stillThere?.data?.name === "Laptop Org B";
    return { passed, notes: `get=${get.status} put=${put.status} delete=${del.status} B masih ada: ${stillThere?.data?.name}` };
  });

  await runTest("ORG-03", "Kategori/kantor organisasi lain di payload ditolak 400 tanpa membuat baris", async () => {
    const name = `QA Lintas Org ${Date.now().toString(36)}`;
    const badCategory = await fetch(`${BASE_URL}/api/assets`, {
      method: "POST",
      headers: jsonHeaders("SUPER_ADMIN"),
      body: JSON.stringify({ name, divisionId: "div-it", categoryId: "cat-b-laptop", branchId: "branch-jakarta", status: "ACTIVE" }),
    });
    const badBranch = await fetch(`${BASE_URL}/api/assets`, {
      method: "POST",
      headers: jsonHeaders("SUPER_ADMIN"),
      body: JSON.stringify({ name, divisionId: "div-it", categoryId: "cat-it-laptop", branchId: "branch-b1", status: "ACTIVE" }),
    });
    const leaked = await qaDb().asset.count({ where: { name } });
    const passed = badCategory.status === 400 && badBranch.status === 400 && leaked === 0;
    return { passed, notes: `kategori=${badCategory.status} kantor=${badBranch.status} baris=${leaked}` };
  });

  await runTest("USR-03", "Staf multi-kantor melihat aset divisinya di semua kantornya saja", async () => {
    const body = await safeJson(await fetch(`${BASE_URL}/api/assets?limit=100`, { headers: headersFor("TEKNISI_FACILITY") }));
    const assets: { id: string; divisionId: string }[] = body?.data?.assets ?? [];
    const ids = assets.map((a) => a.id);
    const passed =
      ids.includes("asset-genset-jkt") && ids.includes("asset-ac-bdg") &&
      !ids.includes("asset-cctv-sby") && assets.every((a) => a.divisionId === "div-facility");
    return { passed, notes: `aset: ${ids.join(", ")}` };
  });

  await runTest("OFF-01", "Atribut kantor (assetCode unik, assignedTo, roomLocation) tersimpan dan dapat dicari", async () => {
    const code = `QA-OFF-${Date.now().toString(36).toUpperCase()}`;
    const createdRes = await fetch(`${BASE_URL}/api/assets`, {
      method: "POST",
      headers: jsonHeaders("ADMIN_IT"),
      body: JSON.stringify({
        assetCode: code,
        name: "Monitor Dell UltraSharp 27",
        categoryId: "cat-it-monitor",
        status: "ACTIVE",
        assignedTo: "Andi Saputra (UI Designer)",
        roomLocation: "Lt. 14 — Studio Desain",
      }),
    });
    const created = await safeJson(createdRes);
    const id: string | undefined = created?.data?.id;
    try {
      const dupRes = await fetch(`${BASE_URL}/api/assets`, {
        method: "POST",
        headers: jsonHeaders("ADMIN_IT"),
        body: JSON.stringify({
          assetCode: code,
          name: "Monitor Duplikat",
          categoryId: "cat-it-monitor",
          status: "ACTIVE",
        }),
      });
      const searchByCode = await safeJson(await fetch(`${BASE_URL}/api/assets?search=${encodeURIComponent(code)}`, { headers: headersFor("ADMIN_IT") }));
      const searchByRoom = await safeJson(await fetch(`${BASE_URL}/api/assets?search=${encodeURIComponent("Studio Desain")}`, { headers: headersFor("ADMIN_IT") }));
      const passed =
        createdRes.status === 201 &&
        created?.data?.assetCode === code &&
        created?.data?.assignedTo === "Andi Saputra (UI Designer)" &&
        created?.data?.roomLocation === "Lt. 14 — Studio Desain" &&
        dupRes.status === 400 &&
        (searchByCode?.data?.assets ?? []).some((a: { id: string }) => a.id === id) &&
        (searchByRoom?.data?.assets ?? []).some((a: { id: string }) => a.id === id);
      return { passed, notes: `create=${createdRes.status} dup=${dupRes.status} byCode=${searchByCode?.data?.assets?.length} byRoom=${searchByRoom?.data?.assets?.length}` };
    } finally {
      if (id) await fetch(`${BASE_URL}/api/assets/${id}`, { method: "DELETE", headers: headersFor("SUPER_ADMIN") });
    }
  });
}
