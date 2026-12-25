async function restoreUser(name) {
  const adminKey = requireAdminKey();
  if (!adminKey) return;
  if (!confirm(`${name} のアカウントを復元しますか？`)) return;

  let apiRes = null, data = {};
  try {
    apiRes = await fetch("/api/admin/restore", {
      method: "POST",
      headers: adminHeaders(adminKey),
      body: JSON.stringify({ season: "S9", username: name, target: name, targetUser: name })
    });
    data = await apiRes.json().catch(() => ({}));
  } catch (e) {
    alert(`API通信エラー: ${e?.message || e}`);
  }

  if (apiRes && apiRes.ok && data.ok !== false) {
    showToast(`${name} を復元しました`);
    await refreshAll();
    return;
  }

  alert(`API失敗 (${apiRes ? apiRes.status : "no-res"}): ${JSON.stringify(data)}`);

  const now = Date.now();
  const patchRes = await fetch(`${DB_URL}/users/${encodeURIComponent(name)}.json`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deleted: false, forceLogout: false, restoredAt: now, updatedAt: now })
  });
  if (!patchRes.ok) {
    const errTxt = await patchRes.text().catch(() => "");
    alert(`DBフォールバック失敗 (${patchRes.status}): ${errTxt}`);
    return;
  }
  await fetch(`${DB_URL}/forced_logouts/${encodeURIComponent(name)}.json`, { method: "DELETE" }).catch(() => {});
  await writeAdminLog({ action: "restore", target: name, via: "fallback" });
  showToast(`${name} を復元しました（DB直接）`);
  await refreshAll();
}
