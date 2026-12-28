const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const { randomBytes, scrypt: scryptCallback, timingSafeEqual } = require('crypto');
const { validateGoogleConfig } = require('./google-oauth');

const scrypt = promisify(scryptCallback);
const usersPath = path.join(__dirname, '..', 'data', 'users.json');
const sessions = new Map();
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const cookieName = 'campaign_session';
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD;

function readUsers() {
  return JSON.parse(fs.readFileSync(usersPath, 'utf8'));
}

function writeUsers(users) {
  fs.writeFileSync(usersPath, `${JSON.stringify(users, null, 2)}\n`);
}

async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = await scrypt(password, salt, 64);
  return { salt, passwordHash: hash.toString('hex') };
}

async function passwordMatches(password, user) {
  const candidate = await scrypt(password, user.salt, 64);
  const expected = Buffer.from(user.passwordHash, 'hex');
  return expected.length === candidate.length && timingSafeEqual(expected, candidate);
}

async function initializeAuth() {
  fs.mkdirSync(path.dirname(usersPath), { recursive: true });
  if (!fs.existsSync(usersPath)) writeUsers([]);

  validateGoogleConfig();
  if (Boolean(adminEmail) !== Boolean(adminPassword)) {
    throw new Error('Set both ADMIN_EMAIL and ADMIN_PASSWORD to configure the admin account.');
  }
  if (!adminEmail) return;
  if (adminPassword.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }

  const users = readUsers();
  const existing = users.find((user) => user.email === adminEmail);
  if (existing && existing.role !== 'admin') {
    throw new Error('ADMIN_EMAIL is already registered as a user. Choose a different admin email.');
  }
  const credentials = await hashPassword(adminPassword);
  if (existing) {
    Object.assign(existing, credentials);
    delete existing.hash;
  }
  else users.push({ email: adminEmail, role: 'admin', ...credentials, createdAt: new Date().toISOString() });
  writeUsers(users);
}

function setSessionCookie(response, id) {
  const secure = response.req.secure ? '; Secure' : '';
  response.append('Set-Cookie', `${cookieName}=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetimeMs / 1000}${secure}`);
}

function clearSessionCookie(response) {
  const secure = response.req.secure ? '; Secure' : '';
  response.append('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

function createSession(user, response) {
  const id = randomBytes(32).toString('hex');
  sessions.set(id, { user: { email: user.email, role: user.role }, expiresAt: Date.now() + sessionLifetimeMs });
  setSessionCookie(response, id);
}

function requireAuth(request, response, next) {
  const cookie = request.headers.cookie || '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${cookieName}=([a-f0-9]{64})(?:;|$)`));
  const session = match && sessions.get(match[1]);
  if (!session || session.expiresAt <= Date.now()) {
    if (match) sessions.delete(match[1]);
    return response.status(401).json({ error: 'Please sign in to continue.' });
  }
  request.user = session.user;
  return next();
}

function requireAdmin(request, response, next) {
  if (request.user?.role !== 'admin') {
    return response.status(403).json({ error: 'Admin access is required for this action.' });
  }
  return next();
}

function getUser(request) {
  const cookie = request.headers.cookie || '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${cookieName}=([a-f0-9]{64})(?:;|$)`));
  const session = match && sessions.get(match[1]);
  if (!session || session.expiresAt <= Date.now()) return null;
  return session.user;
}

function destroySession(request, response) {
  const cookie = request.headers.cookie || '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${cookieName}=([a-f0-9]{64})(?:;|$)`));
  if (match) sessions.delete(match[1]);
  clearSessionCookie(response);
}

module.exports = {
  hashPassword,
  initializeAuth,
  passwordMatches,
  readUsers,
  writeUsers,
  createSession,
  destroySession,
  getUser,
  requireAuth,
  requireAdmin,
  adminEmail
};
