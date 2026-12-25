import { buildDbUrl } from "../_firebaseAdmin.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });
  const key = req.headers["x-admin-key"] || req.body?.adminKey;
  if (!process.env.ADMIN_API_KEY || key !== process.env.ADMIN_API_KEY) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  const dbUrl = process.env.FIREBASE_DB_URL;
  if (!dbUrl) return res.status(500).json({ ok: false, error: "Missing Firebase DB config" });

  const { scope = "personal", target, targetUser, currency = "coins", mode = "set", amount, quote = "", reason = "" } = req.body || {};
  const resolvedTarget = String(target || targetUser || "").trim();
  const amt = Number(amount);
  if (!Number.isFinite(amt)) return res.status(400).json({ ok: false, error: "Invalid amount" });
  if (!["coins", "vault", "credits", "prestige"].includes(currency)) {
    return res.status(400).json({ ok: false, error: "Unsupported currency" });
  }
  if (!["add", "sub", "set"].includes(mode)) {
    return res.status(400).json({ ok: false, error: "Unsupported mode" });
  }

  const ns = process.env.S9_NAMESPACE || "s9";
  const usersDb = await buildDbUrl(dbUrl, `${ns}/users`);
  if (!usersDb) return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });

  try {
    const usersRes = await fetch(usersDb.url, { cache: "no-store" });
    if (!usersRes.ok) return res.status(502).json({ ok: false, error: "Failed to load users" });
    const users = (await usersRes.json()) || {};

    const targets = scope === "all"
      ? Object.keys(users).filter((k) => k && k !== "Guest" && users[k] && !users[k].deleted)
      : resolvedTarget ? [resolvedTarget] : [];

    if (!targets.length) {
      return res.status(404).json({ ok: false, error: "Target user not found" });
    }

    const now = Date.now();
    const results = {};
    for (const name of targets) {
      const cur = users[name];
      if (!cur || typeof cur !== "object") continue;
      const enc = encodeURIComponent(name);

      if (cur.subAdmin && currency !== "prestige") {
        const bkDb = await buildDbUrl(dbUrl, `${ns}/adjutant_backups/${enc}`);
        if (!bkDb) return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });
        const bk = await (await fetch(bkDb.url, { cache: "no-store" })).json().catch(() => null);
        if (bk && typeof bk === "object") {
          const baseBk = Number(bk[currency] || 0);
          const nextBk = mode === "set" ? amt : mode === "sub" ? baseBk - amt : baseBk + amt;
          const clampedBk = Math.max(0, Math.min(1e300, nextBk));
          const bkRes = await fetch(bkDb.url, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ [currency]: clampedBk, updatedAt: now }),
          });
          if (!bkRes.ok) return res.status(502).json({ ok: false, error: "Failed to update backup balance" });
          results[name] = clampedBk;
        }
        continue;
      }

      const base = Number(cur[currency] || 0);
      const next = mode === "add" ? base + amt : mode === "sub" ? base - amt : amt;
      const clamped = Math.max(0, Math.min(1e300, next));
      const userDb = await buildDbUrl(dbUrl, `${ns}/users/${enc}`);
      if (!userDb) return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });

      const patchRes = await fetch(userDb.url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [currency]: clamped, updatedAt: now }),
      });
      if (!patchRes.ok) return res.status(502).json({ ok: false, error: "Failed to update balance" });
      results[name] = clamped;
    }

    const updatedCount = Object.keys(results).length;
    if (updatedCount === 0) {
      return res.status(404).json({ ok: false, error: "No matching user updated", target: resolvedTarget });
    }

    const note = quote || reason;
    const [giftsDb, logsDb] = await Promise.all([
      buildDbUrl(dbUrl, `${ns}/live_gifts`),
      buildDbUrl(dbUrl, `${ns}/adminLogs`),
    ]);
    if (giftsDb && logsDb) {
      const payload = { scope, target: scope === "all" ? "全員" : resolvedTarget, mode, amount: amt, at: now };
      await Promise.all([
        fetch(giftsDb.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, from: "saku", currency, quote: note }),
        }),
        fetch(logsDb.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, action: "balance", currency, reason: note }),
        }),
      ]).catch(() => {});
    }

    return res.status(200).json({ ok: true, updatedCount, results });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || "Internal error" });
  }
}
