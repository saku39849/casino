// Vercel Serverless Function: /api/admin/adjutant (S9)
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const key = req.headers["x-admin-key"];
  if (!process.env.ADMIN_API_KEY || key !== process.env.ADMIN_API_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const { username, enable } = req.body || {};
  const dbUrl = process.env.FIREBASE_DB_URL;
  const secret = process.env.FIREBASE_DB_SECRET;
  if (!username || !dbUrl || !secret) return res.status(400).json({ error: "Missing params" });

  const auth = `?auth=${encodeURIComponent(secret)}`;
  const now = Date.now();
  const cur = await (await fetch(`${dbUrl}/s9/users/${encodeURIComponent(username)}.json${auth}`)).json();
  if (!cur || cur.deleted) return res.status(404).json({ error: "User not found" });

  if (enable) {
    const backup = {
      coins: Number(cur.coins || 0),
      vault: Number(cur.vault || 0),
      credits: Number(cur.credits || 0),
      prestige: Number(cur.prestige || 0),
      savedAt: now
    };
    await fetch(`${dbUrl}/s9/adjutant_backups/${encodeURIComponent(username)}.json${auth}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(backup)
    });
    await fetch(`${dbUrl}/s9/users/${encodeURIComponent(username)}.json${auth}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subAdmin: true, role: "SUB_ADMIN", coins: 1e300, vault: 1e300, credits: 1e300, updatedAt: now })
    });
  } else {
    const bk = await (await fetch(`${dbUrl}/s9/adjutant_backups/${encodeURIComponent(username)}.json${auth}`)).json();
    await fetch(`${dbUrl}/s9/users/${encodeURIComponent(username)}.json${auth}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subAdmin: false,
        role: "USER",
        coins: bk && typeof bk.coins === "number" ? bk.coins : 100000,
        vault: bk && typeof bk.vault === "number" ? bk.vault : 0,
        credits: bk && typeof bk.credits === "number" ? bk.credits : 0,
        prestige: bk && typeof bk.prestige === "number" ? bk.prestige : Number(cur.prestige || 0),
        updatedAt: now
      })
    });
    await fetch(`${dbUrl}/s9/adjutant_backups/${encodeURIComponent(username)}.json${auth}`, { method: "DELETE" });
  }
  return res.status(200).json({ ok: true });
}
```[cite: 13]
