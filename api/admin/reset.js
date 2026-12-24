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

  const { scope = "all_s9_data", defaultCoins = 0, confirm } = req.body || {};
  if (scope === "balances" && confirm !== "RESET_S9") {
    return res.status(400).json({ ok: false, error: "Confirmation required (RESET_S9)" });
  }

  const namespace = process.env.S9_NAMESPACE || "s9";
  const now = Date.now();

  try {
    if (scope === "balances") {
      const usersDb = await buildDbUrl(dbUrl, `${namespace}/users`);
      if (!usersDb) {
        return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });
      }
      const resUsers = await fetch(usersDb.url);
      if (!resUsers.ok) return res.status(502).json({ ok: false, error: "Failed to load users" });
      const users = (await resUsers.json()) || {};

      const patchBody = {};
      for (const [username, user] of Object.entries(users)) {
        if (!user || typeof user !== "object") continue;
        patchBody[username] = {
          coins: user.subAdmin ? 1e300 : Number(defaultCoins) || 0,
          vault: user.subAdmin ? 1e300 : 0,
          credits: user.subAdmin ? 1e300 : 0,
          updatedAt: now,
        };
      }
      const patchRes = await fetch(usersDb.url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
      });
      if (!patchRes.ok) return res.status(502).json({ ok: false, error: "Failed to reset balances" });
    } else {
      const rootDb = await buildDbUrl(dbUrl, namespace);
      if (!rootDb) {
        return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });
      }
      const putRes = await fetch(rootDb.url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jackpot: 1000000, jackpot_cap: 100000000000, meta: { resetAt: now } }),
      });
      if (!putRes.ok) return res.status(502).json({ ok: false, error: "Failed to reset namespace" });
    }

    const logDb = await buildDbUrl(dbUrl, `${namespace}/adminLogs`);
    if (logDb) {
      await fetch(logDb.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset", scope, at: now }),
      }).catch(() => {});
    }

    return res.status(200).json({ ok: true, scope });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || "Internal error" });
  }
}
