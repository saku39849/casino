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

  const {
    scope = "personal",
    target,
    targetUser,
    currency = "coins",
    mode = "set",
    amount,
    quote = "",
    reason = "",
  } = req.body || {};

  const resolvedTarget = target || targetUser;
  const amt = Number(amount);
  if (!Number.isFinite(amt)) {
    return res.status(400).json({ ok: false, error: "Invalid amount" });
  }

  const allowedCurrencies = ["coins", "vault", "credits", "prestige"];
  if (!allowedCurrencies.includes(currency)) {
    return res.status(400).json({ ok: false, error: "Unsupported currency" });
  }

  const namespace = process.env.S9_NAMESPACE || "s9";
  const usersDb = await buildDbUrl(dbUrl, `${namespace}/users`);
  if (!usersDb) {
    return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });
  }

  try {
    const usersRes = await fetch(usersDb.url);
    if (!usersRes.ok) {
      return res.status(502).json({ ok: false, error: "Failed to load users" });
    }
    const users = (await usersRes.json()) || {};

    const targets =
      scope === "all"
        ? Object.keys(users).filter((k) => k && k !== "Guest" && users[k] && !users[k].deleted)
        : resolvedTarget
        ? [resolvedTarget]
        : [];

    if (!targets.length) {
      return res.status(404).json({ ok: false, error: "Target user not found" });
    }

    const INFINITE_CAP = 1e300;
    const now = Date.now();
    const results = {};

    for (const name of targets) {
      const cur = users[name];
      if (!cur || typeof cur !== "object") continue;

      const enc = encodeURIComponent(name);

      if (cur.subAdmin && currency !== "prestige") {
        const bkDb = await buildDbUrl(dbUrl, `${namespace}/adjutant_backups/${enc}`);
        if (!bkDb) {
          return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });
        }
        const bk = await (await fetch(bkDb.url)).json().catch(() => null);
        if (bk && typeof bk === "object") {
          const baseBk = Number(bk[currency] || 0);
          const nextBk =
            mode === "set"
              ? amt
              : mode === "sub"
              ? baseBk - amt
              : mode === "add"
              ? baseBk + amt
              : NaN;
          if (!Number.isFinite(nextBk)) {
            return res.status(400).json({ ok: false, error: "Unsupported mode" });
          }
          await fetch(bkDb.url, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ [currency]: nextBk, updatedAt: now }),
          });
          results[name] = nextBk;
        }
        continue;
      }

      const base = Number(cur[currency] || 0);
      let next = amt;
      if (mode === "add") next = base + amt;
      else if (mode === "sub") next = base - amt;
      else if (mode !== "set") {
        return res.status(400).json({ ok: false, error: "Unsupported mode" });
      }

      next = Math.max(0, Math.min(INFINITE_CAP, next));
      const userDb = await buildDbUrl(dbUrl, `${namespace}/users/${enc}`);
      if (!userDb) {
        return res.status(500).json({ ok: false, error: "Server DB credentials not configured" });
      }
      const patchRes = await fetch(userDb.url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [currency]: next, updatedAt: now }),
      });
      if (!patchRes.ok) {
        return res.status(502).json({ ok: false, error: "Failed to update balance" });
      }
      results[name] = next;
    }

    const note = quote || reason;
    const [giftsDb, logsDb] = await Promise.all([
      buildDbUrl(dbUrl, `${namespace}/live_gifts`),
      buildDbUrl(dbUrl, `${namespace}/adminLogs`),
    ]);

    if (giftsDb && logsDb) {
      await Promise.all([
        fetch(giftsDb.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            from: "saku",
            scope,
            target: scope === "all" ? "全員" : resolvedTarget,
            mode,
            currency: currency === "credits" ? "credit" : "coin",
            amount: amt,
            quote: note,
            at: now,
          }),
        }),
        fetch(logsDb.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "balance",
            scope,
            target: scope === "all" ? "全員" : resolvedTarget,
            currency
