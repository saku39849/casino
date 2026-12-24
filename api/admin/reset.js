export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const adminKey = req.headers['x-admin-key'] || req.body?.adminKey;
  if (!process.env.ADMIN_API_KEY || adminKey !== process.env.ADMIN_API_KEY) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const dbUrl = (process.env.FIREBASE_DB_URL || '').replace(/\/+$/, '');
  const dbSecret = process.env.FIREBASE_DB_SECRET;
  if (!dbUrl || !dbSecret) {
    return res.status(500).json({ ok: false, error: 'Missing Firebase DB config' });
  }

  const { scope = 'balances', defaultCoins = 0, confirm } = req.body || {};
  if (confirm !== 'RESET_S9') {
    return res.status(400).json({ ok: false, error: 'Confirmation required (RESET_S9)' });
  }

  const namespace = process.env.S9_NAMESPACE || 's9';
  const usersUrl = `${dbUrl}/${namespace}/users.json?auth=${encodeURIComponent(dbSecret)}`;

  try {
    const resUsers = await fetch(usersUrl);
    if (!resUsers.ok) {
      return res.status(502).json({ ok: false, error: 'Failed to load users' });
    }
    const users = (await resUsers.json()) || {};

    if (scope === 'balances') {
      const patchBody = {};
      for (const [username, user] of Object.entries(users)) {
        if (!user || typeof user !== 'object') continue;
        patchBody[username] = {
          coins: user.subAdmin ? 1e300 : Number(defaultCoins) || 0,
          updatedAt: Date.now(),
        };
      }
      const patchRes = await fetch(usersUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patchBody),
      });
      if (!patchRes.ok) {
        return res.status(502).json({ ok: false, error: 'Failed to reset balances' });
      }
    } else if (scope === 'all_s9_data') {
      const rootUrl = `${dbUrl}/${namespace}.json?auth=${encodeURIComponent(dbSecret)}`;
      const putRes = await fetch(rootUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meta: { resetAt: Date.now() } }),
      });
      if (!putRes.ok) {
        return res.status(502).json({ ok: false, error: 'Failed to reset namespace' });
      }
    } else {
      return res.status(400).json({ ok: false, error: 'Unsupported scope' });
    }

    const logUrl = `${dbUrl}/${namespace}/adminLogs.json?auth=${encodeURIComponent(dbSecret)}`;
    await fetch(logUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset', scope, at: Date.now() }),
    });

    return res.status(200).json({ ok: true, scope });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || 'Internal error' });
  }
}
