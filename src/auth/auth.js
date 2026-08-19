/**
 * @file 用户认证模块
 * 注册、登录、JWT令牌签发与验证
 * 使用 Node.js 内置 crypto 模块，无需外部依赖
 */

import crypto from 'crypto';
import { readUsers, writeUsers } from '../data/userStore.js';

const SECRET = process.env.JWT_SECRET || 'diet-engine-secret-2026';
const TOKEN_TTL = 7 * 24 * 60 * 60 * 1000; // 7天

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(test));
}

function signToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ ...payload, iat: Date.now(), exp: Date.now() + TOKEN_TTL })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SECRET).update(`${header}.${body}`).digest('base64url');
  if (sig !== expectedSig) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function register(username, password) {
  const users = readUsers();
  if (users[username]) {
    return { error: '用户名已存在' };
  }
  if (password.length < 6) {
    return { error: '密码至少6位' };
  }
  users[username] = {
    username,
    password: hashPassword(password),
    createdAt: new Date().toISOString(),
  };
  writeUsers(users);
  const token = signToken({ username });
  return { token, user: { username } };
}

export function login(username, password) {
  const users = readUsers();
  const user = users[username];
  if (!user || !verifyPassword(password, user.password)) {
    return { error: '用户名或密码错误' };
  }
  const token = signToken({ username });
  return { token, user: { username } };
}

export function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未登录' });
  }
  const token = auth.slice(7);
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
  req.user = payload;
  next();
}

export function optionalAuth(req, _res, next) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const payload = verifyToken(auth.slice(7));
    if (payload) req.user = payload;
  }
  next();
}
