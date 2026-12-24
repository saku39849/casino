import crypto from "crypto";

let cachedToken = null;
let cachedExpiresAt = 0;

function base64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function loadServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;

  let parsed = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    const unquoted =
      (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.includes('\\"'))
        ? JSON.parse(trimmed)
        : trimmed;
    parsed = typeof unquoted === "string" ? JSON.parse(unquoted) : unquoted;
  }

  if (!parsed?.client_email || !parsed?.private_key) {
    throw new Error("Invalid FIREBASE_SERVICE_ACCOUNT_JSON");
  }

  return {
    ...parsed,
    private_key: String(parsed.private_key).replace(/\\n/g, "\n"),
  };
}

export async function getFirebaseAccessToken() {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedToken && nowSec < cachedExpiresAt - 60) {
    return cachedToken;
  }

  const sa = loadServiceAccount();
  if (!sa) return null;

  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: sa.client_email,
      sub: sa.client_email,
      aud: sa.token_uri || "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
      scope:
        "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database",
    })
  );

  const unsigned = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  const signature = base64url(signer.sign(sa.private_key));
  const assertion = `${unsigned}.${signature}`;

  const res = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Token exchange failed (${res.status}): ${text}`);
  }

  const data = await res.json();
  cachedToken = data.access_token;
  cachedExpiresAt = nowSec + Number(data.expires_in || 3600);
  return cachedToken;
}

export async function buildDbUrl(dbUrl, path) {
  const base = String(dbUrl || "").replace(/\/+$/, "");
  const cleanPath = String(path || "").replace(/^\/+/, "");
  const token = await getFirebaseAccessToken();

  if (token) {
    return {
      url: `${base}/${cleanPath}.json?access_token=${encodeURIComponent(token)}`,
      authMode: "service_account",
    };
  }

  const secret = process.env.FIREBASE_DB_SECRET;
  if (secret) {
    return {
      url: `${base}/${cleanPath}.json?auth=${encodeURIComponent(secret)}`,
      authMode: "legacy_secret",
    };
  }

  return null;
}
