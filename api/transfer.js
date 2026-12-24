export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const dbUrl = (process.env.FIREBASE_DB_URL || "").replace(/\/+$/, "");
  if (!dbUrl) {
    return res.status(500).json({ ok: false, error: "FIREBASE_DB_URL is missing" });
  }

  const secret = process.env.FIREBASE_DB_SECRET;
  const authQuery = secret ? `?auth=${encodeURIComponent(secret)}` : "";

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const { fromUid, toUid, amount } = body;

    const numAmount = Number(amount);
    if (!fromUid || !toUid || fromUid === toUid || !Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ ok: false, error: "Invalid transfer parameters" });
    }

    const fromUrl = `${dbUrl}/users/${encodeURIComponent(fromUid)}/balance.json${authQuery}`;
    const toUrl = `${dbUrl}/users/${encodeURIComponent(toUid)}/balance.json${authQuery}`;

    const [fromRes, toRes] = await Promise.all([fetch(fromUrl), fetch(toUrl)]);
    if (!fromRes.ok || !toRes.ok) {
      return res.status(fromRes.status || 500).json({
        ok: false,
        error: "Failed to read balances",
        hint: !secret ? "FIREBASE_DB_SECRET is not set yet." : undefined,
      });
    }

    const fromBalance = Number(await fromRes.json());
    const toBalance = Number(await toRes.json());

    if (!Number.isFinite(fromBalance) || fromBalance < numAmount) {
      return res.status(400).json({ ok: false, error: "Insufficient balance" });
    }

    const nextFrom = fromBalance - numAmount;
    const nextTo = (Number.isFinite(toBalance) ? toBalance : 0) + numAmount;

    const [upFrom, upTo] = await Promise.all([
      fetch(fromUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextFrom),
      }),
      fetch(toUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextTo),
      }),
    ]);

    if (!upFrom.ok || !upTo.ok) {
      return res.status(upFrom.status || 500).json({
        ok: false,
        error: "Failed to update balances",
        hint: !secret ? "FIREBASE_DB_SECRET is not set yet." : undefined,
      });
    }

    return res.status(200).json({
      ok: true,
      fromUid,
      toUid,
      amount: numAmount,
      fromBalance: nextFrom,
      toBalance: nextTo,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || "Internal server error" });
  }
}
