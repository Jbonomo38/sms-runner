import { JSONFilePreset } from 'lowdb/node';
import { nanoid } from 'nanoid';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '../data/blockers.json');

let db = null;

const defaultData = {
  blockers: [],
  responses: [],
  config: {
    autoResolveTimeout: null // minutes, null = never
  }
};

export async function initStore() {
  db = await JSONFilePreset(DB_PATH, defaultData);
  return db;
}

export async function getStore() {
  if (!db) {
    await initStore();
  }
  return db;
}

export async function createBlocker({ title, description, options = [], context = {}, callbackUrl = null }) {
  const store = await getStore();

  const blocker = {
    id: nanoid(6).toUpperCase(),
    title,
    description,
    options,
    context,
    callbackUrl,
    status: 'pending',
    createdAt: new Date().toISOString(),
    resolvedAt: null,
    response: null
  };

  await store.update(({ blockers }) => blockers.push(blocker));
  return blocker;
}

export async function getBlocker(id) {
  const store = await getStore();
  return store.data.blockers.find(b => b.id === id);
}

export async function getPendingBlockers() {
  const store = await getStore();
  return store.data.blockers.filter(b => b.status === 'pending');
}

export async function getLatestPendingBlocker() {
  const pending = await getPendingBlockers();
  return pending[pending.length - 1] || null;
}

export async function resolveBlocker(id, response) {
  const store = await getStore();

  await store.update(({ blockers, responses }) => {
    const blocker = blockers.find(b => b.id === id);
    if (blocker) {
      blocker.status = 'resolved';
      blocker.resolvedAt = new Date().toISOString();
      blocker.response = response;

      responses.push({
        blockerId: id,
        response,
        receivedAt: new Date().toISOString()
      });
    }
  });

  return getBlocker(id);
}

export async function resolveLatestBlocker(response) {
  const latest = await getLatestPendingBlocker();
  if (!latest) {
    return null;
  }
  return resolveBlocker(latest.id, response);
}

export async function getAllBlockers() {
  const store = await getStore();
  return store.data.blockers;
}

export async function clearResolvedBlockers() {
  const store = await getStore();
  await store.update(({ blockers }) => {
    const pending = blockers.filter(b => b.status === 'pending');
    blockers.length = 0;
    blockers.push(...pending);
  });
}
