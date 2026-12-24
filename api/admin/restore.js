import { buildDbUrl } from "../_firebaseAdmin.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });

  const key = req.headers["x-admin-key"] || req.body?.adminKey;
  if (!process.env.ADMIN_API_KEY || key !== process.env.ADMIN_API_KEY) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const dbUrl = process.env.FIREBASE_DB_URL;
  if (!dbUrl) {
    return res.status(500).json({ ok: false, error: "Missing Firebase DB config" });
  }

  const { username, reason = "" } = req.body || {};
  if (!username) {
    return res.status(400).json({ ok: false, error: "Missing username" });
  }

  const namespace = process.env.S9_NAMESPACE || "s9";
  const enc = encodeURIComponent(username);
  const now = Date.now();

  const [userDb, backupDb, logDb] = await Promise.all([
    buildDbUrl(dbUrl, `${namespace}/users/${enc}`),
    buildDbUrl(dbUrl, `${namespace}/deleted_users/${enc}`),
    buildDbUrl(dbUrl, `${namespace}/adminLogs`),
  ]);

  if (!userDb || !backupDb || !logDb) {
    return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });
  }

  try {
    const [userRes, bkRes] = await Promise.all([fetch(userDb.url), fetch(backupDb.url)]);
    const curUser = await userRes.json().catch(() => null);
    const bkUser = await bkRes.json().catch(() => null);

    const restored = {
      ...(bkUser && typeof bkUser === "object" ? bkUser : {}),
      ...(curUser && typeof curUser === "object" ? curUser : {}),
      deleted: false,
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

    await fetch(backupDb.url, { method: "DELETE" }).catch(() => {});
    await fetch(logDb.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore_user", target: username, reason, at: now }),
    }).catch(() => {});

    return res.status(200).json({ ok: true, username });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || "Internal error" });
  }
}
