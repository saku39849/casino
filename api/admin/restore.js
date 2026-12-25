import { buildDbUrl } from "../_firebaseAdmin.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const key = req.headers["x-admin-key"] || req.body?.adminKey;
  if (!process.env.ADMIN_API_KEY || key !== process.env.ADMIN_API_KEY) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const dbUrl = process.env.FIREBASE_DB_URL;
  if (!dbUrl) {
    return res.status(500).json({ ok: false, error: "Missing Firebase DB config" });
  }

  const body = req.body || {};
  const username = String(body.username || body.target || body.targetUser || "").trim();
  const reason = String(body.reason || "");
  if (!username) {
    return res.status(400).json({ ok: false, error: "Missing username" });
  }

  const namespace = process.env.S9_NAMESPACE || "s9";
  const enc = encodeURIComponent(username);
  const now = Date.now();

  const [userDb, backupDb, forcedLogoutDb, logDb] = await Promise.all([
    buildDbUrl(dbUrl, `${namespace}/users/${enc}`),
    buildDbUrl(dbUrl, `${namespace}/deleted_users/${enc}`),
    buildDbUrl(dbUrl, `${namespace}/forced_logouts/${enc}`),
    buildDbUrl(dbUrl, `${namespace}/adminLogs`),
  ]);

  if (!userDb || !backupDb || !forcedLogoutDb || !logDb) {
    return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });
  }

  try {
    const [userRes, bkRes] = await Promise.all([fetch(userDb.url), fetch(backupDb.url)]);
    const curUser = userRes.ok ? await userRes.json().catch(() => null) : null;
    const bkUser = bkRes.ok ? await bkRes.json().catch(() => null) : null;

    if (!curUser && !bkUser) {
      return res.status(404).json({ ok: false, error: "User not found" });
    }

    const base = {
      ...(curUser && typeof curUser === "object" ? curUser : {}),
      ...(bkUser && typeof bkUser === "object" ? bkUser : {}),
    };

    const restored = {
      ...base,
      username,
      deleted: false,
      forceLogout: false,
      restoredAt: now,
      updatedAt: now,
    };

    const putRes = await fetch(userDb.url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(restored),
    });
    if (!putRes.ok) {
      return res.status(502).json({ ok: false, error: "Failed to restore user" });
    }

    await Promise.all([
      fetch(backupDb.url, { method: "DELETE" }).catch(() => {}),
      fetch(forcedLogoutDb.url, { method: "DELETE" }).catch(() => {}),
      fetch(logDb.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore_user", target: username, reason, at: now }),
      }).catch(() => {}),
    ]);

    return res.status(200).json({ ok: true, username, deleted: false });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || "Internal error" });
  }
}
