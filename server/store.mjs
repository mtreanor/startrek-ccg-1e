// Where decks and games are kept: MongoDB when MONGODB_URI is set, otherwise a
// folder of files (for working on the site; Render wipes files on every restart).
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MongoClient } from 'mongodb';

export async function openStore({ uri = '', dir = '.data' } = {}) {
  return uri ? mongoStore(uri) : fileStore(dir);
}

async function mongoStore(uri) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  // The database named in the address, or "stccg".
  const named = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/.exec(uri)?.[1];
  const db = client.db(named || 'stccg');
  await db.command({ ping: 1 });
  await db.collection('games').createIndex({ updatedAt: -1 });
  const clean = (doc) => { if (!doc) return null; const { _id, ...rest } = doc; return { id: _id, ...rest }; };
  return {
    kind: 'mongodb',
    list: async (what, { without = [] } = {}) => (await db.collection(what).find({}, { projection: Object.fromEntries(without.map((k) => [k, 0])) }).sort({ updatedAt: -1 }).limit(500).toArray()).map(clean),
    get: async (what, id) => clean(await db.collection(what).findOne({ _id: String(id) })),
    put: async (what, { id, ...doc }) => { await db.collection(what).replaceOne({ _id: String(id) }, doc, { upsert: true }); },
    remove: async (what, id) => { await db.collection(what).deleteOne({ _id: String(id) }); },
    close: () => client.close(),
  };
}

async function fileStore(dir) {
  const folder = (what) => join(dir, what);
  const file = (what, id) => { if (!/^[\w-]+$/.test(id)) throw new Error('Bad id'); return join(folder(what), `${id}.json`); };
  await Promise.all(['decks', 'games'].map((w) => mkdir(folder(w), { recursive: true })));
  const read = async (path) => { try { return JSON.parse(await readFile(path, 'utf8')); } catch (err) { if (err.code === 'ENOENT') return null; throw err; } };
  return {
    kind: 'files',
    async list(what, { without = [] } = {}) {
      const names = (await readdir(folder(what))).filter((n) => n.endsWith('.json'));
      const all = (await Promise.all(names.map((n) => read(join(folder(what), n))))).filter(Boolean);
      for (const doc of all) for (const k of without) delete doc[k];
      return all.sort((a, b) => b.updatedAt - a.updatedAt);
    },
    get: async (what, id) => (/^[\w-]+$/.test(id) ? read(file(what, id)) : null),
    async put(what, doc) { const path = file(what, doc.id); await writeFile(`${path}.tmp`, JSON.stringify(doc)); await rename(`${path}.tmp`, path); },
    remove: async (what, id) => { await rm(file(what, id), { force: true }); },
    close: async () => {},
  };
}
