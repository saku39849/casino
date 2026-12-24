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

  const { targetUser, mode = 'set', amount, reason = '' } = req.body || {};
  const numericAmount = Number(amount);
  if (!targetUser || !Number.isFinite(numericAmount)) {
    return res.status(400).json({ ok: false, error: 'Invalid targetUser or amount' });
  }

  const namespace = process.env.S9_NAMESPACE || 's9';
  const userPath = `${dbUrl}/${namespace}/users/${encodeURIComponent(targetUser)}.json?auth=${encodeURIComponent(dbSecret)}`;

  try {
    const currentRes = await fetch(userPath);
    if (!currentRes.ok) {
      return res.status(502).json({ ok: false, error: 'Failed to read target user' });
    }
    const currentUser = await currentRes.json();
    if (!currentUser || typeof currentUser !== 'object') {
      return res.status(404).json({ ok: false, error: 'Target user not found' });
    }

    const INFINITE_CAP = 1e300;
    const currentCoins = Number(currentUser.coins ?? 0);
    let nextCoins = numericAmount;

    if (currentUser.subAdmin) {
      nextCoins = INFINITE_CAP;
    } else if (mode === 'add') {
      nextCoins = currentCoins + numericAmount;
    } else if (mode === 'sub') {
      nextCoins = currentCoins - numericAmount;
    } else if (mode !== 'set') {
      return res.status(400).json({ ok: false, error: 'Unsupported mode' });
    }

    nextCoins = Math.max(0, Math.min(INFINITE_CAP, nextCoins));

    const patchRes = await fetch(userPath, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coins: nextCoins, updatedAt: Date.now() }),
    });
    if (!patchRes.ok) {
      return res.status(502).json({ ok: false, error: 'Failed to update balance' });
    }

    const logPath = `${dbUrl}/${namespace}/adminLogs.json?auth=${encodeURIComponent(dbSecret)}`;
    await fetch(logPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'balance',
        targetUser,
        mode,
        amount: numericAmount,
        nextCoins,
        reason,
        at: Date.now(),
      }),
    });

    return res.status(200).json({ ok: true, targetUser, coins: nextCoins });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || 'Internal error' });
  }
}
