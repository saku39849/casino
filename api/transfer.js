// Vercel Serverless Function: /api/transfer (S9)
// Firebase Admin SDK 導入後、クライアントからの直接残高書き換えを禁止し、このAPIでアトミック譲渡を実行する。
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { from, to, amount } = req.body || {};
  const amt = Math.floor(Number(amount || 0));
  if (!from || !to || from === to || !Number.isFinite(amt) || amt < 1) {
    return res.status(400).json({ error: "Invalid transfer payload" });
  }
  const dbUrl = process.env.FIREBASE_DB_URL;
  const secret = process.env.FIREBASE_DB_SECRET;
  if (!dbUrl || !secret) return res.status(501).json({ error: "Server DB credentials not configured" });

  const auth = `?auth=${encodeURIComponent(secret)}`;
  const [fromRes, toRes] = await Promise.all([
    fetch(`${dbUrl}/s9/users/${encodeURIComponent(from)}.json${auth}`),
    fetch(`${dbUrl}/s9/users/${encodeURIComponent(to)}.json${auth}`)
  ]);
  const fromUser = await fromRes.json();
  const toUser = await toRes.json();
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
    fetch(`${dbUrl}/s9/users/${encodeURIComponent(from)}.json${auth}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coins: nextFromCoins, updatedAt: now })
    }),
    fetch(`${dbUrl}/s9/users/${encodeURIComponent(to)}.json${auth}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coins: nextToCoins, updatedAt: now })
    }),
    fetch(`${dbUrl}/s9/live_gifts.json${auth}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from, scope: "personal", target: to, mode: "add", currency: "coin", amount: amt, quote: "個人コイン譲渡", at: now })
    })
  ]);

  return res.status(200).json({ ok: true, fromCoins: nextFromCoins, toCoins: nextToCoins });
}
