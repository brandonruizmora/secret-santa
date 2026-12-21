// Lógica pura: validación de datos y sorteo. Sin dependencias de Cloudflare para poder probarla con node --test.

export const FIELD_TYPES = ['list', 'text', 'colors', 'choice'];
export const PALETTES = ['clasico', 'nieve', 'dulce', 'noche', 'bosque', 'custom'];
export const LIMITS = { participants: 150, fields: 30, listItems: 30, colors: 12, options: 30 };

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const hex = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);
const money = v => {
  if (v === '' || v === null || v === undefined) return '';
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n * 100) / 100, 1e9) : '';
};

export const DEFAULT_FIELDS = [
  { id: 'ideas', label: 'Ideas de regalo', type: 'list', hint: 'Cosas que te encantaría recibir', options: [] },
  { id: 'colores', label: 'Colores favoritos', type: 'colors', hint: '', options: [] },
  { id: 'talla', label: 'Talla de ropa', type: 'choice', hint: '', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { id: 'gustos', label: 'Gustos y pasatiempos', type: 'list', hint: 'Café, series, deportes…', options: [] },
  { id: 'evitar', label: 'Mejor no', type: 'list', hint: 'Lo que no te gustaría recibir', options: [] },
  { id: 'notas', label: 'Notas', type: 'text', hint: 'Alergias, cosas que ya tienes, talla de calzado…', options: [] },
];

export function cleanFields(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, LIMITS.fields).map((f, i) => {
    f = isObj(f) ? f : {};
    let id = str(f.id, 40).replace(/[^\w-]/g, '') || `f${i}`;
    while (seen.has(id)) id += '_';
    seen.add(id);
    const type = FIELD_TYPES.includes(f.type) ? f.type : 'list';
    const options = Array.isArray(f.options)
      ? [...new Set(f.options.map(o => str(o, 60)).filter(Boolean))].slice(0, LIMITS.options)
      : [];
    return { id, label: str(f.label, 80) || 'Campo', type, hint: str(f.hint, 140), options };
  });
}

export function cleanConfig(c) {
  c = isObj(c) ? c : {};
  const custom = (Array.isArray(c.custom) ? c.custom : []).map(hex).filter(Boolean).slice(0, 3);
  while (custom.length < 3) custom.push(['#b3122e', '#14593a', '#f2b632'][custom.length]);
  return {
    name: str(c.name, 100),
    date: typeof c.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.date) ? c.date : '',
    time: typeof c.time === 'string' && /^\d{2}:\d{2}$/.test(c.time) ? c.time : '',
    place: str(c.place, 160),
    currency: typeof c.currency === 'string' && /^[A-Z]{3}$/.test(c.currency) ? c.currency : 'MXN',
    bmin: money(c.bmin),
    bmax: money(c.bmax),
    theme: str(c.theme, 200),
    notes: str(c.notes, 2000),
    palette: PALETTES.includes(c.palette) ? c.palette : 'clasico',
    custom,
    fields: Array.isArray(c.fields) ? cleanFields(c.fields) : cleanFields(DEFAULT_FIELDS),
    noRecip: c.noRecip === undefined ? true : !!c.noRecip,
    oneChain: !!c.oneChain,
    msg: str(c.msg, 1500),
  };
}

/** Deja solo respuestas de campos existentes y con el tipo correcto. */
export function cleanAnswers(a, fields) {
  a = isObj(a) ? a : {};
  const out = {};
  for (const f of fields) {
    const v = a[f.id];
    if (f.type === 'text') {
      const s = str(v, 1000);
      if (s) out[f.id] = s;
    } else if (f.type === 'choice') {
      const s = str(v, 60);
      if (s && f.options.includes(s)) out[f.id] = s;
    } else if (f.type === 'colors') {
      const cs = [...new Set((Array.isArray(v) ? v : []).map(hex).filter(Boolean))].slice(0, LIMITS.colors);
      if (cs.length) out[f.id] = cs;
    } else {
      const ls = (Array.isArray(v) ? v : []).map(x => str(x, 200)).filter(Boolean).slice(0, LIMITS.listItems);
      if (ls.length) out[f.id] = ls;
    }
  }
  return out;
}

export function cleanPerson(b) {
  b = isObj(b) ? b : {};
  return { name: str(b.name, 60), contact: str(b.contact, 120), color: hex(b.color) || '#e4572e' };
}

/** Índice aleatorio uniforme en [0, n). */
export function randInt(n) {
  const a = new Uint32Array(1);
  const lim = Math.floor(0x100000000 / n) * n;
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
}
export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Une las restricciones en ambos sentidos: si A excluye a B, B tampoco puede tocarle a A. */
export function mutualExclusions(people) {
  const ids = new Set(people.map(p => p.id));
  const ex = new Map(people.map(p => [p.id, new Set()]));
  for (const p of people)
    for (const o of p.exclude || [])
      if (ids.has(o) && o !== p.id) {
        ex.get(p.id).add(o);
        ex.get(o).add(p.id);
      }
  return ex;
}

/**
 * Sorteo: devuelve {idQueRegala: idQueRecibe} o null si es imposible.
 * Nadie se regala a sí mismo, se respetan las exclusiones, opcionalmente
 * sin pares recíprocos (A→B y B→A) o en una sola cadena.
 */
export function solve(ids, ex, { noRecip = true, oneChain = false } = {}) {
  const ok = (a, b) => a !== b && !ex.get(a)?.has(b);
  if (ids.length < 2) return null;
  if (oneChain) {
    for (let t = 0; t < 30000; t++) {
      const o = shuffle(ids.slice());
      if (o.every((a, i) => ok(a, o[(i + 1) % o.length])))
        return Object.fromEntries(o.map((a, i) => [a, o[(i + 1) % o.length]]));
    }
    return null;
  }
  const order = shuffle(ids.slice());
  const res = {};
  const used = new Set();
  let steps = 0;
  const bt = i => {
    if (i === order.length) return true;
    if (++steps > 300000) return false;
    const a = order[i];
    for (const b of shuffle(ids.slice())) {
      if (used.has(b) || !ok(a, b) || (noRecip && res[b] === a)) continue;
      res[a] = b;
      used.add(b);
      if (bt(i + 1)) return true;
      delete res[a];
      used.delete(b);
    }
    return false;
  };
  return bt(0) ? res : null;
}

// ---------- autenticación (organizador con Google) ----------

/** Lee una cookie por nombre. */
export function getCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}

/** Solo rutas internas como destino después del login (evita redirecciones abiertas). */
export function safeNext(next) {
  return typeof next === 'string' && /^\/(?![/\\])[\w\-./#?=&%]*$/.test(next) && next.length < 300 ? next : '/';
}

const b64urlDecode = s => {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  return decodeURIComponent(escape(atob(s + '='.repeat((4 - (s.length % 4)) % 4))));
};

/**
 * Valida los claims del id_token que Google devolvió directamente en el
 * intercambio de código (canal TLS autenticado con client_secret, por eso
 * no hace falta verificar la firma; ver la guía OpenID Connect de Google).
 */
export function readGoogleIdToken(idToken, clientId, nowSec = Math.floor(Date.now() / 1000)) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('id_token mal formado');
  let c;
  try { c = JSON.parse(b64urlDecode(parts[1])); } catch { throw new Error('id_token ilegible'); }
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(c.iss)) throw new Error('emisor inválido');
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(clientId)) throw new Error('audiencia inválida');
  if (typeof c.exp !== 'number' || c.exp < nowSec - 60) throw new Error('id_token vencido');
  if (!c.sub || !c.email) throw new Error('faltan datos de la cuenta');
  if (c.email_verified === false || c.email_verified === 'false') throw new Error('correo sin verificar');
  return { sub: String(c.sub), email: String(c.email).slice(0, 200), name: String(c.name || c.given_name || '').slice(0, 100) };
}
