/**
 * @file JSON文件存储模块
 * 管理用户账户和推荐历史记录
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '../../data/store');

if (!existsSync(DATA_DIR)) {
  mkdirSync(DATA_DIR, { recursive: true });
}

const USERS_FILE = join(DATA_DIR, 'users.json');
const HISTORY_DIR = join(DATA_DIR, 'history');

if (!existsSync(HISTORY_DIR)) {
  mkdirSync(HISTORY_DIR, { recursive: true });
}

export function readUsers() {
  try {
    return JSON.parse(readFileSync(USERS_FILE, 'utf-8'));
  } catch {
    return {};
  }
}

export function writeUsers(users) {
  writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
}

export function saveHistory(username, record) {
  const userHistoryFile = join(HISTORY_DIR, `${username}.json`);
  let history = [];
  try {
    history = JSON.parse(readFileSync(userHistoryFile, 'utf-8'));
  } catch {
    // 新用户
  }
  const entry = {
    id: `${Date.now()}`,
    createdAt: new Date().toISOString(),
    input: record.input,
    engineResult: record.engineResult,
    aiResult: record.aiResult,
    recipePlan: record.recipePlan,
  };
  history.unshift(entry);
  if (history.length > 20) history = history.slice(0, 20);
  writeFileSync(userHistoryFile, JSON.stringify(history, null, 2), 'utf-8');
  return entry;
}

export function getHistory(username) {
  const userHistoryFile = join(HISTORY_DIR, `${username}.json`);
  try {
    return JSON.parse(readFileSync(userHistoryFile, 'utf-8'));
  } catch {
    return [];
  }
}

export function getHistoryById(username, id) {
  const history = getHistory(username);
  return history.find(h => h.id === id) || null;
}
