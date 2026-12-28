const crypto = require('crypto');

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const redirectUri = process.env.GOOGLE_REDIRECT_URI || `http://localhost:${Number(process.env.PORT) || 3000}/api/auth/google/callback`;
let signingKeys = [];
let keysExpireAt = 0;

function isConfigured() {
  return Boolean(clientId && clientSecret);
}

function validateGoogleConfig() {
  if (Boolean(clientId) !== Boolean(clientSecret)) {
    throw new Error('Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable Google sign-in.');
  }
  if (clientId && process.env.NODE_ENV === 'production' && !process.env.GOOGLE_REDIRECT_URI) {
    throw new Error('Set GOOGLE_REDIRECT_URI to the public HTTPS callback URL in production.');
  }
  if (clientId && process.env.NODE_ENV === 'production' && !redirectUri.startsWith('https://')) {
    throw new Error('Google sign-in requires an HTTPS callback URL in production.');
  }
}

function createAuthorizationUrl({ state, nonce, codeChallenge }) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account'
  }).toString();
  return url.toString();
}

async function exchangeCode(code, codeVerifier) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier
      }),
      signal: controller.signal
    });
    const result = await response.json();
    if (!response.ok || typeof result.id_token !== 'string') {
      throw new Error('Google rejected the authorization code.');
    }
    return result.id_token;
  } finally {
    clearTimeout(timeout);
  }
}

function decodeJwtPart(value) {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
}

async function fetchSigningKeys() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: controller.signal });
    if (!response.ok) throw new Error('Google signing keys could not be retrieved.');
    const result = await response.json();
    if (!Array.isArray(result.keys)) throw new Error('Google returned invalid signing keys.');
    signingKeys = result.keys;
    const maxAge = Number((response.headers.get('cache-control') || '').match(/max-age=(\d+)/i)?.[1]) || 3600;
    keysExpireAt = Date.now() + Math.min(Math.max(maxAge, 60), 86400) * 1000;
  } finally {
    clearTimeout(timeout);
  }
}

async function findSigningKey(keyId, refresh = false) {
  if (refresh || Date.now() >= keysExpireAt) await fetchSigningKeys();
  let key = signingKeys.find((item) => item.kid === keyId && item.kty === 'RSA' && item.use === 'sig');
  if (!key && !refresh) {
    await fetchSigningKeys();
    key = signingKeys.find((item) => item.kid === keyId && item.kty === 'RSA' && item.use === 'sig');
  }
  if (!key) throw new Error('Google ID token uses an unknown signing key.');
  return key;
}

async function verifyIdToken(token, expectedNonce) {
  if (typeof token !== 'string') throw new Error('Google did not return an ID token.');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Google returned an invalid ID token.');
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeJwtPart(encodedHeader);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    throw new Error('Google ID token uses an unsupported signature.');
  }
  const jwk = await findSigningKey(header.kid);
  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const validSignature = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    publicKey,
    Buffer.from(encodedSignature, 'base64url')
  );
  if (!validSignature) throw new Error('Google ID token signature is invalid.');

  const claims = decodeJwtPart(encodedPayload);
  const audienceMatches = claims.aud === clientId || (Array.isArray(claims.aud) && claims.aud.includes(clientId));
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)
      || !audienceMatches
      || (claims.azp && claims.azp !== clientId)
      || !Number.isFinite(claims.exp)
      || claims.exp <= Date.now() / 1000
      || !Number.isFinite(claims.iat)
      || claims.iat > Date.now() / 1000 + 60
      || claims.nonce !== expectedNonce
      || claims.email_verified !== true
      || typeof claims.email !== 'string'
      || typeof claims.sub !== 'string') {
    throw new Error('Google ID token claims are invalid.');
  }
  return { email: claims.email.trim().toLowerCase(), subject: claims.sub };
}

module.exports = {
  createAuthorizationUrl,
  exchangeCode,
  isConfigured,
  validateGoogleConfig,
  verifyIdToken
};
