export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const adminPass = process.env.ADMIN_PASS;
  if (!adminPass) {
    return res.status(500).json({ ok: false, error: "ADMIN_PASS が Vercel に設定されていません。" });
  }

  const { password } = req.body || {};
  if (!password || password !== adminPass) {
    return res.status(401).json({ ok: false, error: "パスワードが違います。" });
  }

  return res.status(200).json({ ok: true });
}
