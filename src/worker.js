// Secret Santa — API en Cloudflare Workers + D1.
// Sin cuentas: el organizador y cada participante se identifican con un token
// secreto que viaja en el fragmento (#) de su enlace y se envía como Bearer.
// En la base solo se guarda el SHA-256 del token.

import { cleanAnswers, cleanConfig, cleanPerson, getCookie, LIMITS, mutualExclusions, readGoogleIdToken, safeNext, solve } from './lib.js';

const SESSION_COOKIE = 'ss_session';
const OAUTH_COOKIE = 'ss_oauth';
const SESSION_DAYS = 30;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomId = (n = 9) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async s => {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
};
const now = () => new Date().toISOString();
const parse = (s, fallback) => {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
};

async function body(req) {
  const text = await req.text();
  if (text.length > 64_000) fail(413, 'Los datos son demasiado grandes.');
  const data = parse(text || '{}', null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'Datos inválidos.');
  return data;
}

function bearer(req) {
  const m = /^Bearer\s+([\w-]{16,64})$/.exec(req.headers.get('authorization') || '');
  if (!m) fail(401, 'Falta el enlace secreto.');
  return m[1];
}

// ---------- representación ----------

const eventRow = r => ({ id: r.id, status: r.status, drawnAt: r.drawn_at, config: cleanConfig(parse(r.config, {})) });

function personRow(r, config, { admin = false } = {}) {
  const p = {
    id: r.id,
    name: r.name,
    color: r.color,
    answers: cleanAnswers(parse(r.answers, {}), config.fields),
  };
  if (admin) {
    p.contact = r.contact;
    p.exclude = parse(r.exclude, []);
    p.createdAt = r.created_at;
    p.updatedAt = r.updated_at;
  }
  return p;
}

// ---------- acceso ----------

async function loadEvent(env, id) {
  const r = await env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(id).first();
  if (!r) fail(404, 'Este intercambio no existe o fue eliminado.');
  return r;
}

// ---------- sesiones (organizador con Google) ----------

const googleEnabled = env => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

const cookie = (name, value, { maxAge, path = '/' } = {}) =>
  `${name}=${encodeURIComponent(value)}; Path=${path}; HttpOnly; Secure; SameSite=Lax${maxAge !== undefined ? `; Max-Age=${maxAge}` : ''}`;

async function sessionUser(req, env) {
  const sid = getCookie(req.headers.get('cookie'), SESSION_COOKIE);
  if (!sid) return null;
  return env.DB.prepare(
    `SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id_hash = ? AND s.expires_at > ?`
  ).bind(await sha256(sid), now()).first();
}

// Con cookie, todo cambio debe venir de nuestra propia página (además de SameSite=Lax).
function sameOrigin(req, url) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  if (req.headers.get('origin') !== url.origin) fail(403, 'Origen no permitido.');
}

async function adminEvent(req, env, url) {
  if (req.headers.get('authorization')) {
    const r = await env.DB.prepare('SELECT * FROM events WHERE admin_hash = ?').bind(await sha256(bearer(req))).first();
    if (!r) fail(403, 'El enlace de organizador no es válido.');
    return r;
  }
  const user = await sessionUser(req, env);
  if (!user) fail(401, 'Inicia sesión para administrar tus intercambios.');
  sameOrigin(req, url);
  const r = await env.DB.prepare('SELECT * FROM events WHERE id = ? AND owner_id = ?').bind(url.searchParams.get('event') || '', user.id).first();
  if (!r) fail(404, 'Este intercambio no existe o no es tuyo.');
  return r;
}

async function auth(req, env, url) {
  const [, , step] = url.pathname.split('/'); // /auth/<step>/...
  const redirect = (to, cookies = []) => {
    const h = new Headers({ location: to, 'cache-control': 'no-store' });
    for (const c of cookies) h.append('set-cookie', c);
    return new Response(null, { status: 302, headers: h });
  };

  if (step === 'google' && url.pathname === '/auth/google' && req.method === 'GET') {
    if (!googleEnabled(env)) return redirect('/?login=off');
    const state = randomId(18);
    const verifier = randomId(32);
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const next = safeNext(url.searchParams.get('next'));
    const q = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: `${url.origin}/auth/google/callback`,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`, [
      cookie(OAUTH_COOKIE, `${state}|${verifier}|${next}`, { maxAge: 600, path: '/auth' }),
    ]);
  }

  if (url.pathname === '/auth/google/callback' && req.method === 'GET') {
    const clear = cookie(OAUTH_COOKIE, '', { maxAge: 0, path: '/auth' });
    const [state, verifier, next = '/'] = getCookie(req.headers.get('cookie'), OAUTH_COOKIE).split('|');
    const code = url.searchParams.get('code');
    if (!googleEnabled(env) || !state || !code || url.searchParams.get('state') !== state) return redirect('/?login=error', [clear]);
    const tr = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/auth/google/callback`,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
    });
    const tok = await tr.json().catch(() => ({}));
    let g;
    try {
      if (!tr.ok) throw new Error(tok.error || 'token');
      g = readGoogleIdToken(tok.id_token, env.GOOGLE_CLIENT_ID);
    } catch (e) {
      console.error('login google:', e.message);
      return redirect('/?login=error', [clear]);
    }
    const t = now();
    await env.DB.prepare(
      `INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name, last_login_at = excluded.last_login_at`
    ).bind(randomId(), g.sub, g.email, g.name, t, t).run();
    const user = await env.DB.prepare('SELECT id FROM users WHERE google_sub = ?').bind(g.sub).first();
    const sid = randomId(32);
    const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').bind(user.id, t),
      env.DB.prepare('INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(await sha256(sid), user.id, expires, t),
    ]);
    return redirect(safeNext(next), [clear, cookie(SESSION_COOKIE, sid, { maxAge: SESSION_DAYS * 86400 })]);
  }

  if (url.pathname === '/auth/logout' && req.method === 'POST') {
    sameOrigin(req, url);
    const sid = getCookie(req.headers.get('cookie'), SESSION_COOKIE);
    if (sid) await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await sha256(sid)).run();
    return new Response(JSON.stringify({ ok: true }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'set-cookie': cookie(SESSION_COOKIE, '', { maxAge: 0 }) },
    });
  }

  fail(404, 'Ruta no encontrada.');
}

async function participantOf(req, env) {
  const r = await env.DB.prepare('SELECT * FROM participants WHERE token_hash = ?').bind(await sha256(bearer(req))).first();
  if (!r) fail(403, 'Tu enlace personal no es válido. Pídele uno nuevo al organizador.');
  return r;
}

const listPeople = async (env, eventId) =>
  (await env.DB.prepare('SELECT * FROM participants WHERE event_id = ? ORDER BY created_at, id').bind(eventId).all()).results;

async function countPeople(env, eventId) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM participants WHERE event_id = ?').bind(eventId).first();
  return r?.n ?? 0;
}

async function insertPerson(env, ev, data) {
  if ((await countPeople(env, ev.id)) >= LIMITS.participants) fail(409, 'El intercambio llegó al máximo de participantes.');
  const config = cleanConfig(parse(ev.config, {}));
  const p = cleanPerson(data);
  if (!p.name) fail(400, 'Escribe tu nombre.');
  const id = randomId();
  const token = randomId(18);
  const t = now();
  await env.DB.prepare(
    `INSERT INTO participants (id, event_id, token_hash, name, contact, color, answers, exclude, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`
  )
    .bind(id, ev.id, await sha256(token), p.name, p.contact, p.color, JSON.stringify(cleanAnswers(data.answers, config.fields)), t, t)
    .run();
  return { id, token };
}

// Borra las asignaciones y deja el intercambio cerrado (sin sorteo).
const resetDrawStmts = (env, eventId) => [
  env.DB.prepare('UPDATE participants SET assigned_to = NULL WHERE event_id = ?').bind(eventId),
  env.DB.prepare(`UPDATE events SET status = 'closed', drawn_at = NULL, updated_at = ? WHERE id = ?`).bind(now(), eventId),
];

// ---------- rutas ----------

async function api(req, env, url) {
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const m = req.method;
  const [a, b, c, d] = parts;

  // Sesión actual
  if (a === 'session' && !b && m === 'GET') {
    const user = await sessionUser(req, env);
    return json({ user: user ? { email: user.email, name: user.name } : null, google: googleEnabled(env) });
  }

  // Mis intercambios (organizador con sesión)
  if (a === 'my' && b === 'events' && !c && m === 'GET') {
    const user = await sessionUser(req, env);
    if (!user) fail(401, 'Inicia sesión.');
    const { results } = await env.DB.prepare(
      `SELECT e.id, e.config, e.status, e.created_at,
              (SELECT COUNT(*) FROM participants p WHERE p.event_id = e.id) AS n
       FROM events e WHERE e.owner_id = ? ORDER BY e.created_at DESC`
    ).bind(user.id).all();
    return json({
      events: results.map(r => {
        const cfg = cleanConfig(parse(r.config, {}));
        return { id: r.id, name: cfg.name, date: cfg.date, place: cfg.place, palette: cfg.palette, custom: cfg.custom, status: r.status, count: r.n, createdAt: r.created_at };
      }),
    });
  }

  // Eliminar mi cuenta: borra mis intercambios (con sus participantes), sesiones y usuario.
  if (a === 'my' && b === 'account' && !c && m === 'DELETE') {
    const user = await sessionUser(req, env);
    if (!user) fail(401, 'Inicia sesión.');
    sameOrigin(req, url);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM participants WHERE event_id IN (SELECT id FROM events WHERE owner_id = ?)').bind(user.id),
      env.DB.prepare('DELETE FROM events WHERE owner_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
    ]);
    return new Response(JSON.stringify({ ok: true }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'set-cookie': cookie(SESSION_COOKIE, '', { maxAge: 0 }) },
    });
  }

  // Crear intercambio: con Google configurado exige sesión y queda en tu cuenta.
  if (a === 'events' && !b && m === 'POST') {
    const user = await sessionUser(req, env);
    if (googleEnabled(env) && !user) fail(401, 'Inicia sesión con Google para crear un intercambio.');
    if (user) sameOrigin(req, url);
    const data = await body(req);
    const config = cleanConfig(data.config);
    if (!config.name) fail(400, 'Ponle nombre al intercambio.');
    const id = randomId();
    const adminToken = randomId(18);
    const t = now();
    await env.DB.prepare('INSERT INTO events (id, admin_hash, config, status, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, await sha256(adminToken), JSON.stringify(config), 'open', user?.id ?? null, t, t)
      .run();
    return json({ id, adminToken, owned: !!user }, 201);
  }

  // Invitación pública
  if (a === 'events' && b && c === 'public' && m === 'GET') {
    const ev = await loadEvent(env, b);
    const people = await listPeople(env, ev.id);
    return json({ event: eventRow(ev), people: people.map(p => ({ name: p.name, color: p.color })) });
  }

  // Registrarse
  if (a === 'events' && b && c === 'join' && m === 'POST') {
    const ev = await loadEvent(env, b);
    if (ev.status !== 'open') fail(409, 'Las inscripciones ya están cerradas. Pídele al organizador que te agregue.');
    return json(await insertPerson(env, ev, await body(req)), 201);
  }

  // Participante
  if (a === 'me') {
    const me = await participantOf(req, env);
    const ev = await loadEvent(env, me.event_id);
    const config = cleanConfig(parse(ev.config, {}));
    if (!b && m === 'GET') {
      let giftee = null;
      if (ev.status === 'drawn' && me.assigned_to) {
        const g = await env.DB.prepare('SELECT * FROM participants WHERE id = ? AND event_id = ?').bind(me.assigned_to, ev.id).first();
        if (g) giftee = personRow(g, config);
      }
      const others = await listPeople(env, ev.id);
      return json({
        me: { ...personRow(me, config), contact: me.contact },
        event: eventRow(ev),
        giftee,
        people: others.map(p => ({ name: p.name, color: p.color })),
      });
    }
    if (!b && m === 'PUT') {
      const data = await body(req);
      const p = cleanPerson(data);
      if (!p.name) fail(400, 'Tu nombre no puede quedar vacío.');
      await env.DB.prepare('UPDATE participants SET name = ?, contact = ?, color = ?, answers = ?, updated_at = ? WHERE id = ?')
        .bind(p.name, p.contact, p.color, JSON.stringify(cleanAnswers(data.answers, config.fields)), now(), me.id)
        .run();
      return json({ ok: true });
    }
  }

  // Organizador
  if (a === 'admin') {
    const ev = await adminEvent(req, env, url);
    const config = cleanConfig(parse(ev.config, {}));

    if (!b && m === 'GET') {
      const people = await listPeople(env, ev.id);
      const user = await sessionUser(req, env);
      return json({
        event: eventRow(ev),
        people: people.map(p => personRow(p, config, { admin: true })),
        ownership: !ev.owner_id ? 'none' : user && user.id === ev.owner_id ? 'mine' : 'other',
      });
    }
    // Vincular a mi cuenta un intercambio creado solo con enlace de organizador.
    if (b === 'claim' && m === 'POST') {
      const user = await sessionUser(req, env);
      if (!user) fail(401, 'Inicia sesión con Google primero.');
      sameOrigin(req, url);
      if (ev.owner_id && ev.owner_id !== user.id) fail(409, 'Este intercambio ya pertenece a otra cuenta.');
      await env.DB.prepare('UPDATE events SET owner_id = ?, updated_at = ? WHERE id = ?').bind(user.id, now(), ev.id).run();
      return json({ ok: true, id: ev.id });
    }
    if (!b && m === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM participants WHERE event_id = ?').bind(ev.id),
        env.DB.prepare('DELETE FROM events WHERE id = ?').bind(ev.id),
      ]);
      return json({ ok: true });
    }
    if (b === 'config' && m === 'PUT') {
      const next = cleanConfig((await body(req)).config);
      if (!next.name) fail(400, 'El intercambio necesita un nombre.');
      await env.DB.prepare('UPDATE events SET config = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(next), now(), ev.id).run();
      return json({ ok: true, config: next });
    }
    if (b === 'status' && m === 'PUT') {
      const { status } = await body(req);
      if (!['open', 'closed'].includes(status)) fail(400, 'Estado inválido.');
      if (ev.status === 'drawn') fail(409, 'Primero deshaz el sorteo.');
      await env.DB.prepare('UPDATE events SET status = ?, updated_at = ? WHERE id = ?').bind(status, now(), ev.id).run();
      return json({ ok: true });
    }
    if (b === 'draw' && m === 'POST') {
      const people = (await listPeople(env, ev.id)).map(p => ({ id: p.id, exclude: parse(p.exclude, []) }));
      if (people.length < 3) fail(409, 'Se necesitan al menos 3 participantes.');
      const res = solve(people.map(p => p.id), mutualExclusions(people), config);
      if (!res) fail(409, 'No hay forma de cumplir todas las restricciones. Quita alguna o desactiva una opción del sorteo.');
      const t = now();
      await env.DB.batch([
        ...Object.entries(res).map(([from, to]) =>
          env.DB.prepare('UPDATE participants SET assigned_to = ? WHERE id = ? AND event_id = ?').bind(to, from, ev.id)
        ),
        env.DB.prepare(`UPDATE events SET status = 'drawn', drawn_at = ?, updated_at = ? WHERE id = ?`).bind(t, t, ev.id),
      ]);
      return json({ ok: true, count: people.length, drawnAt: t });
    }
    if (b === 'draw' && m === 'DELETE') {
      await env.DB.batch(resetDrawStmts(env, ev.id));
      return json({ ok: true });
    }
    if (b === 'participants' && !c && m === 'POST') {
      if (ev.status === 'drawn') fail(409, 'Deshaz el sorteo antes de agregar a alguien.');
      return json(await insertPerson(env, ev, await body(req)), 201);
    }
    if (b === 'participants' && c) {
      const p = await env.DB.prepare('SELECT * FROM participants WHERE id = ? AND event_id = ?').bind(c, ev.id).first();
      if (!p) fail(404, 'Ese participante ya no existe.');
      if (!d && m === 'PATCH') {
        const data = await body(req);
        const ids = new Set((await listPeople(env, ev.id)).map(x => x.id));
        const exclude = [...new Set((Array.isArray(data.exclude) ? data.exclude : []).filter(x => typeof x === 'string' && ids.has(x) && x !== c))];
        // La exclusión es mutua: al quitarla aquí, también se quita del otro lado.
        const stmts = [env.DB.prepare('UPDATE participants SET exclude = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(exclude), now(), c)];
        for (const o of await listPeople(env, ev.id)) {
          if (o.id === c) continue;
          const theirs = parse(o.exclude, []);
          if (theirs.includes(c) && !exclude.includes(o.id))
            stmts.push(env.DB.prepare('UPDATE participants SET exclude = ? WHERE id = ?').bind(JSON.stringify(theirs.filter(x => x !== c)), o.id));
        }
        await env.DB.batch(stmts);
        return json({ ok: true });
      }
      if (!d && m === 'DELETE') {
        const stmts = [env.DB.prepare('DELETE FROM participants WHERE id = ?').bind(c)];
        if (ev.status === 'drawn') stmts.push(...resetDrawStmts(env, ev.id));
        await env.DB.batch(stmts);
        return json({ ok: true, drawReset: ev.status === 'drawn' });
      }
      if (d === 'link' && m === 'POST') {
        const token = randomId(18);
        await env.DB.prepare('UPDATE participants SET token_hash = ?, updated_at = ? WHERE id = ?').bind(await sha256(token), now(), c).run();
        return json({ token });
      }
    }
  }

  fail(404, 'Ruta no encontrada.');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const isApi = url.pathname.startsWith('/api/');
    if (!isApi && !url.pathname.startsWith('/auth/')) return env.ASSETS.fetch(req);
    try {
      return await (isApi ? api(req, env, url) : auth(req, env, url));
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Error interno. Intenta de nuevo.' }, 500);
    }
  },
};
