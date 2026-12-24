export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const key = req.headers["x-admin-key"] || req.body?.adminKey;
  if (!process.env.ADMIN_API_KEY || key !== process.env.ADMIN_API_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const dbUrl = (process.env.FIREBASE_DB_URL || "").replace(/\/+$/, "");
  const secret = process.env.FIREBASE_DB_SECRET;
  const { username } = req.body || {};
  if (!username || !dbUrl || !secret) {
    return res.status(400).json({ error: "Missing params" });
  }

  const auth = `?auth=${encodeURIComponent(secret)}`;
  const enc = encodeURIComponent(username);
  const userUrl = `${dbUrl}/s9/users/${enc}.json${auth}`;
  const archiveUrl = `${dbUrl}/s9/deletedUsers/${enc}.json${auth}`;
  const logoutUrl = `${dbUrl}/s9/forced_logouts/${enc}.json${auth}`;

  const [userRes, archRes] = await Promise.all([fetch(userUrl), fetch(archiveUrl)]);
  const user = await userRes.json().catch(() => null);
  const arch = await archRes.json().catch(() => null);

  if (user && typeof user === "object") {
    await fetch(userUrl, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deleted: false, restoredAt: Date.now() }),
    });
  } else if (arch && typeof arch === "object") {
    const { deletedAt, deletedBy, deleteReason, ...rest } = arch;
    await fetch(userUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...rest, deleted: false, restoredAt: Date.now() }),
    });
  } else {
    return res.status(404).json({ error: "User not found" });
  }

  await fetch(logoutUrl, { method: "DELETE" }).catch(() => {});
  return res.status(200).json({ ok: true, username });
}
