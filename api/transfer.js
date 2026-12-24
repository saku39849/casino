import { buildDbUrl } from "./_firebaseAdmin.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { from, to, amount } = req.body || {};
  const amt = Math.floor(Number(amount || 0));
  if (!from || !to || from === to || !Number.isFinite(amt) || amt < 1) {
    return res.status(400).json({ error: "Invalid transfer payload" });
  }

  const dbUrl = process.env.FIREBASE_DB_URL;
  if (!dbUrl) return res.status(501).json({ error: "Server DB credentials not configured" });

  const namespace = process.env.S9_NAMESPACE || "s9";
  const encFrom = encodeURIComponent(from);
  const encTo = encodeURIComponent(to);

  const [fromDb, toDb, giftsDb] = await Promise.all([
    buildDbUrl(dbUrl, `${namespace}/users/${encFrom}`),
    buildDbUrl(dbUrl, `${namespace}/users/${encTo}`),
    buildDbUrl(dbUrl, `${namespace}/live_gifts`),
  ]);

  if (!fromDb || !toDb || !giftsDb) {
    return res.status(501).json({ error: "Server DB credentials not configured" });
  }

  const [fromRes, toRes] = await Promise.all([fetch(fromDb.url), fetch(toDb.url)]);
  const fromUser = await fromRes.json().catch(() => null);
  const toUser = await toRes.json().catch(() => null);
  if (!fromUser || fromUser.deleted || !toUser || toUser.deleted) {
    return res.status(404).json({ error: "User not found" });
  }

  const fromCoins = Number(fromUser.coins || 0);
  if (!fromUser.subAdmin && fromCoins < amt) {
    return res.status(400).json({ error: "Insufficient coins" });
  }

  const now = Date.now();
  const nextFromCoins = fromUser.subAdmin ? fromCoins : fromCoins - amt;
  const nextToCoins = toUser.subAdmin ? Number(toUser.coins || 0) : Number(toUser.coins || 0) + amt;

  await Promise.all([
    fetch(fromDb.url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coins: nextFromCoins, updatedAt: now }),
    }),
    fetch(toDb.url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coins: nextToCoins, updatedAt: now }),
    }),
    fetch(giftsDb.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        scope: "personal",
        target: to,
        mode: "add",
        currency: "coin",
        amount: amt,
        quote: "個人コイン譲渡",
        at: now,
      }),
    }),
  ]);

  return res.status(200).json({ ok: true, fromCoins: nextFromCoins, toCoins: nextToCoins });
}
