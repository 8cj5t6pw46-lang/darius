// Alfred's database, the same shape the Claude artifact uses: collections of JSON documents.
//   GET    ?c=coll          → { docs: [{ id, data }] }
//   POST   ?c=coll  {data}  → { id }            (new document, generated id)
//   GET    ?d=coll/id       → { exists, data }
//   PUT    ?d=coll/id {data}→ replace
//   PATCH  ?d=coll/id {data}→ change the given top-level fields (404 if missing)
//   DELETE ?d=coll/id
import { body, json, fail } from '../_lib/util.js';

const COLL = /^[A-Za-z0-9_-]{1,64}$/;
const MAX = 1_500_000;
const okId = id => typeof id === 'string' && id.length > 0 && id.length <= 200 && !id.includes('/') && id.trim() === id;

function target(url) {
  const c = url.searchParams.get('c'), d = url.searchParams.get('d');
  if (c != null) return COLL.test(c) ? { coll: c } : null;
  if (d != null) {
    const i = d.indexOf('/');
    if (i < 1) return null;
    const coll = d.slice(0, i), id = d.slice(i + 1);
    return COLL.test(coll) && okId(id) ? { coll, id } : null;
  }
  return null;
}
const plain = v => v && typeof v === 'object' && !Array.isArray(v);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export async function onRequest({ request, env }) {
  const url = new URL(request.url), t = target(url), m = request.method;
  if (!t) return fail(400, 'bad_path', 'Unknown collection or document.');
  const DB = env.DB, now = Date.now();

  if (!t.id) {
    if (m === 'GET') {
      const r = await DB.prepare('SELECT id, data FROM docs WHERE coll = ? ORDER BY id').bind(t.coll).all();
      return json({ docs: (r.results || []).map(x => ({ id: x.id, data: JSON.parse(x.data) })) });
    }
    if (m === 'POST') {
      const b = await body(request, MAX);
      if (!b || !plain(b.data)) return fail(400, 'bad_data', 'Send {data: {...}}.');
      const id = newId();
      await DB.prepare('INSERT INTO docs (coll, id, data, updated) VALUES (?, ?, ?, ?)').bind(t.coll, id, JSON.stringify(b.data), now).run();
      return json({ id });
    }
    return fail(405, 'method', 'Not allowed.');
  }

  const row = () => DB.prepare('SELECT data FROM docs WHERE coll = ? AND id = ?').bind(t.coll, t.id).first();
  if (m === 'GET') {
    const r = await row();
    return json(r ? { exists: true, data: JSON.parse(r.data) } : { exists: false });
  }
  if (m === 'PUT' || m === 'PATCH') {
    const b = await body(request, MAX);
    if (!b || !plain(b.data)) return fail(400, 'bad_data', 'Send {data: {...}}.');
    let data = b.data;
    if (m === 'PATCH') {
      const r = await row();
      if (!r) return fail(404, 'not_found', 'No such document.');
      data = { ...JSON.parse(r.data), ...b.data };
    }
    await DB.prepare('INSERT INTO docs (coll, id, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT (coll, id) DO UPDATE SET data = excluded.data, updated = excluded.updated')
      .bind(t.coll, t.id, JSON.stringify(data), now).run();
    return json({ ok: true });
  }
  if (m === 'DELETE') {
    await DB.prepare('DELETE FROM docs WHERE coll = ? AND id = ?').bind(t.coll, t.id).run();
    return json({ ok: true });
  }
  return fail(405, 'method', 'Not allowed.');
}
