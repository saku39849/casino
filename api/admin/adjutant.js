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

  const { action, username, reason = "" } = req.body || {};
  if (!username || !["grant", "revoke"].includes(action)) {
    return res.status(400).json({ ok: false, error: "Invalid payload" });
  }

  const namespace = process.env.S9_NAMESPACE || "s9";
  const enc = encodeURIComponent(username);
  const now = Date.now();

  const [userDb, backupDb, logDb] = await Promise.all([
    buildDbUrl(dbUrl, `${namespace}/users/${enc}`),
    buildDbUrl(dbUrl, `${namespace}/adjutant_backups/${enc}`),
    buildDbUrl(dbUrl, `${namespace}/adminLogs`),
  ]);

  if (!userDb || !backupDb || !logDb) {
    return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });
  }

  try {
    const userRes = await fetch(userDb.url);
    if (!userRes.ok) return res.status(502).json({ ok: false, error: "Failed to load user" });
    const user = await userRes.json().catch(() => null);
    if (!user || typeof user !== "object") {
      return res.status(404).json({ ok: false, error: "User not found" });
    }

    const INFINITE_CAP = 1e300;

    if (action === "grant") {
      const backupPayload = {
        coins: Number(user.coins || 0),
        vault: Number(user.vault || 0),
        credits: Number(user.credits || 0),
        role: user.role || "user",
        savedAt: now,
      };
      await fetch(backupDb.url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(backupPayload),
      });
      await fetch(userDb.url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subAdmin: true,
          role: "subAdmin",
          coins: INFINITE_CAP,
          vault: INFINITE_CAP,
          credits: INFINITE_CAP,
          adjutantGrantedAt: now,
          updatedAt: now,
        }),
      });
    } else {
      const bkRes = await fetch(backupDb.url);
      const bk = await bkRes.json().catch(() => null);
      const restoreCoins = bk && Number.isFinite(Number(bk.coins)) ? Number(bk.coins) : 0;
      const restoreVault = bk && Number.isFinite(Number(bk.vault)) ? Number(bk.vault) : 0;
      const restoreCredits = bk && Number.isFinite(Number(bk.credits)) ? Number(bk.credits) : 0;
      const restoreRole = bk?.role === "subAdmin" ? "user" : bk?.role || "user";

      await fetch(userDb.url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subAdmin: false,
          role: restoreRole,
          coins: restoreCoins,
          vault: restoreVault,
          credits: restoreCredits,
          adjutantRevokedAt: now,
          updatedAt: now,
        }),
      });
      await fetch(backupDb.url, { method: "DELETE" }).catch(() => {});
    }

    await fetch(logDb.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: `adjutant_${action}`, target: username, reason, at: now }),
    }).catch(() => {});

    return res.status(200).json({ ok: true, action, username });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || "Internal error" });
  }
}
