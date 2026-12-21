// Secret Santa — frontend sin dependencias.
// Rutas: /            inicio y crear intercambio
//        /i/<id>      invitación: cada quien se anota y llena su lista
//        /yo#<token>  página personal: editar mi lista y ver a quién le regalo
//        /admin#<token> panel del organizador

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hex = c => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#999999');

const PALS = {
  clasico: ['Clásico', ['#b3122e', '#14593a', '#f2b632']],
  nieve: ['Nieve', ['#1d4f91', '#8fc1e3', '#ff5d73']],
  dulce: ['Dulce', ['#c93d7d', '#3f9e88', '#ffd166']],
  noche: ['Medianoche', ['#2a1f4f', '#c8a24a', '#e8505b']],
  bosque: ['Bosque', ['#1f4d3a', '#a63d40', '#e9c46a']],
};
const CURS = ['MXN', 'USD', 'EUR', 'COP', 'ARS', 'CLP', 'PEN', 'GTQ', 'CRC', 'DOP', 'UYU', 'BOB'];
const AVC = ['#e4572e', '#17a398', '#e0a100', '#5d9b3a', '#7768ae', '#ef476f', '#118ab2', '#d1603d', '#9c4f96', '#2f6690', '#3d405b', '#bc4749'];
const PRESET = ['#d62828', '#7b1e2b', '#f77f00', '#fcbf49', '#c9a227', '#2a9d8f', '#2d6a4f', '#90be6d', '#48cae4', '#1d4ed8', '#14213d', '#7b2cbf', '#c8b6ff', '#ff8fab', '#e5007e', '#7f5539', '#e9d8a6', '#111111', '#8d99ae', '#f8f9fa'];
const TYPES = { list: 'Lista', text: 'Texto libre', colors: 'Colores', choice: 'Opciones' };
const SUGS = [
  ['Talla de calzado', 'choice', ['22', '23', '24', '25', '26', '27', '28', '29', '30']],
  ['Libros o autores', 'list'], ['Enlaces a tu wishlist', 'list'], ['Bebida favorita', 'text'],
  ['Snacks favoritos', 'list'], ['Marcas que te gustan', 'list'], ['Alergias', 'text'],
  ['Aromas favoritos', 'list'], ['Colores que no te gustan', 'colors'],
  ['¿Dulce o salado?', 'choice', ['Dulce', 'Salado', 'Ambos']],
];
const DEF_MSG = '¡Hola! Estás invitado al intercambio «{evento}».\nAnótate y llena tu lista de deseos aquí: {enlace}\nPresupuesto: {presupuesto}. Fecha: {fecha}, {lugar}.';
const CN = [['rojo', [200, 30, 40]], ['vino', [110, 20, 40]], ['naranja', [240, 130, 30]], ['amarillo', [245, 210, 40]], ['dorado', [200, 160, 60]], ['verde', [40, 150, 70]], ['verde bosque', [40, 100, 70]], ['verde olivo', [110, 120, 50]], ['menta', [150, 220, 180]], ['turquesa', [30, 170, 160]], ['azul cielo', [90, 200, 230]], ['azul', [30, 70, 210]], ['azul marino', [20, 30, 70]], ['morado', [120, 45, 190]], ['lila', [200, 180, 255]], ['rosa', [250, 140, 170]], ['fucsia', [225, 0, 125]], ['café', [127, 85, 57]], ['beige', [233, 216, 166]], ['negro', [17, 17, 17]], ['gris', [141, 153, 174]], ['blanco', [248, 249, 250]]];

// ---------- utilidades ----------
const rgb = h => [1, 3, 5].map(i => parseInt(hex(h).slice(i, i + 2), 16));
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const colorName = h => { const c = rgb(h); let best = '', d = 1e9; for (const [n, v] of CN) { const x = (c[0] - v[0]) ** 2 + (c[1] - v[1]) ** 2 + (c[2] - v[2]) ** 2; if (x < d) { d = x; best = n; } } return best; };
const initials = n => (String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
const linkOr = t => /^https:\/\//i.test(t) ? `<a href="${esc(t)}" target="_blank" rel="noopener noreferrer">${esc(t.replace(/^https:\/\/(www\.)?/i, '').slice(0, 42))}${t.length > 50 ? '…' : ''}</a>` : esc(t);
const shortDate = iso => { try { return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }); } catch { return ''; } };
const longDateTime = iso => { try { return new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

function money(n, cur) { try { return new Intl.NumberFormat('es-MX', { style: 'currency', currency: cur || 'MXN', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n); } catch { return '$' + n; } }
function budget(c) { const a = +c.bmin || 0, b = +c.bmax || 0; if (a && b) return a === b ? money(a, c.currency) : `${money(Math.min(a, b), c.currency)} – ${money(Math.max(a, b), c.currency)}`; if (b) return 'Hasta ' + money(b, c.currency); if (a) return 'Desde ' + money(a, c.currency); return ''; }
function evDate(c) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c.date || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; }
function dateText(c) { const d = evDate(c); if (!d) return ''; let t = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(d); if (c.time) t += ', ' + c.time + ' h'; return t; }
const fill = (tpl, c, link) => String(tpl || DEF_MSG).replace(/\{(evento|enlace|fecha|presupuesto|lugar)\}/g, (_, k) => ({ evento: c.name, enlace: link, fecha: dateText(c) || 'fecha por confirmar', presupuesto: budget(c) || 'libre', lugar: c.place || 'lugar por confirmar' })[k]);

const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2400); };

function dialog({ title = '', text = '', ok = 'Aceptar', cancel = true, copyText = null }) {
  const d = $('#dlg');
  $('#dlg-h').textContent = title; $('#dlg-t').textContent = text;
  const x = $('#dlg-x'); x.hidden = copyText == null; x.value = copyText ?? '';
  $('#dlg-ok').textContent = ok; $('#dlg-no').hidden = !cancel; $('#dlg-copy').hidden = copyText == null;
  return new Promise(res => {
    const done = v => { d.close(); $('#dlg-ok').onclick = $('#dlg-no').onclick = $('#dlg-copy').onclick = d.oncancel = null; res(v); };
    $('#dlg-ok').onclick = () => done(true);
    $('#dlg-no').onclick = () => done(false);
    $('#dlg-copy').onclick = () => copy(copyText);
    d.oncancel = () => done(false);
    d.showModal();
    if (copyText != null) { x.focus(); x.select(); }
  });
}
async function copy(t) {
  try { await navigator.clipboard.writeText(t); toast('Copiado'); }
  catch { dialog({ title: 'Copia el texto', text: 'Selecciónalo y cópialo:', copyText: t, cancel: false, ok: 'Listo' }); }
}
async function share(text, url) {
  if (navigator.share) { try { await navigator.share({ text, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  copy(url ? `${text}` : text);
}

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (body) headers['content-type'] = 'application/json';
  let r;
  try { r = await fetch('/api/' + path, { method, headers, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('Sin conexión. Revisa tu internet e intenta de nuevo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || 'Error ' + r.status); e.status = r.status; throw e; }
  return d;
}

// Intercambios guardados en este dispositivo
const MINE = 'ss-mine-v1';
const mine = {
  all() { try { return JSON.parse(localStorage.getItem(MINE)) || []; } catch { return []; } },
  save(l) { try { localStorage.setItem(MINE, JSON.stringify(l.slice(0, 40))); } catch { /* sin almacenamiento */ } },
  add(x) { const l = mine.all().filter(y => y.token !== x.token && !(x.kind === 'admin' && y.kind === 'admin' && y.eventId === x.eventId)); l.unshift({ ...x, at: Date.now() }); mine.save(l); },
  drop(fn) { mine.save(mine.all().filter(y => !fn(y))); },
};
const origin = location.origin;
const inviteUrl = id => `${origin}/i/${id}`;
const meUrl = t => `${origin}/yo#${t}`;
const adminUrl = t => `${origin}/admin#${t}`;

// ---------- sesión del organizador (Google) ----------
let SESSION = { user: null, google: false };
const loginUrl = (next = location.pathname + location.hash) => `/auth/google?next=${encodeURIComponent(next)}`;
const G_LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const googleBtn = (next, label = 'Continuar con Google') => `<a class="gbtn" href="${esc(loginUrl(next))}">${G_LOGO}${esc(label)}</a>`;
async function loadSession() { try { SESSION = await api('session'); } catch { /* sin sesión */ } }
function renderAcct(show = true) {
  const el = $('#acct');
  if (!show || !SESSION.google) { el.innerHTML = ''; return; }
  el.innerHTML = SESSION.user
    ? `<span>${esc(SESSION.user.name || SESSION.user.email)}</span><a href="/">Mis intercambios</a><button type="button" id="logout">Salir</button>`
    : `<a href="${esc(loginUrl())}">Entrar con Google</a>`;
  const lo = $('#logout');
  if (lo) lo.onclick = async () => { try { await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch { /* */ } location.href = '/'; };
}

// ---------- aspecto ----------
function applyPalette(c) {
  const p = c?.palette === 'custom' ? (c.custom || []).map(hex) : (PALS[c?.palette] || PALS.clasico)[1];
  const r = document.documentElement.style;
  r.setProperty('--c1', p[0]); r.setProperty('--c2', p[1]); r.setProperty('--c3', p[2]);
  r.setProperty('--on1', lum(p[0]) > 0.45 ? '#1d1416' : '#ffffff');
  r.setProperty('--on2', lum(p[1]) > 0.45 ? '#1d1416' : '#ffffff');
  r.setProperty('--on3', lum(p[2]) > 0.35 ? '#1d1416' : '#ffffff');
  $('meta[name=theme-color]').content = p[0];
}
const STATUS = { open: 'Inscripciones abiertas', closed: 'Inscripciones cerradas', drawn: 'Sorteo hecho' };
function hero(ev, count) {
  const c = ev.config;
  applyPalette(c);
  document.title = `${c.name} · Secret Santa`;
  $('#h-name').textContent = c.name;
  $('#h-meta').textContent = [dateText(c), c.place].filter(Boolean).join(' · ') || 'Fecha y lugar por confirmar';
  $('#h-figs').hidden = false;
  $('#h-budget').textContent = budget(c) || 'Libre';
  $('#h-count').textContent = count;
  const d = evDate(c);
  if (d) {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const k = Math.round((d - t) / 864e5);
    $('#h-days').textContent = k > 1 ? k + ' días' : k === 1 ? 'Mañana' : k === 0 ? '¡Hoy!' : 'Ya pasó';
    $('#h-days-l').textContent = k > 1 ? 'para el intercambio' : 'el intercambio';
  } else { $('#h-days').textContent = '—'; $('#h-days-l').textContent = 'sin fecha todavía'; }
  const s = $('#h-state'); s.hidden = false; s.textContent = STATUS[ev.status] || '';
}
const main = html => { $('#app').innerHTML = `<div class="wrap">${html}</div>`; };
const fatal = (title, text) => main(`<div class="empty"><h2>${esc(title)}</h2><p class="mute">${esc(text)}</p><p><a href="/">Ir al inicio</a></p></div>`);

// ---------- lista de deseos: vista y editor ----------
const swatch = (c, rm) => `<span class="sw" style="--s:${hex(c)}"><i></i>${esc(colorName(c))}${rm ? `<button type="button" data-a="rmc" data-v="${esc(c)}" aria-label="Quitar ${esc(colorName(c))}">×</button>` : ''}</span>`;

function wishView(fields, answers) {
  const out = fields.map(f => {
    const v = answers?.[f.id];
    if (v == null || (Array.isArray(v) && !v.length) || v === '') return '';
    let body = '';
    if (f.type === 'text' || f.type === 'choice') body = `<p style="margin:0;white-space:pre-wrap">${esc(v)}</p>`;
    else if (f.type === 'colors') body = `<div class="sws">${v.map(c => swatch(c)).join('')}</div>`;
    else body = `<div class="chips">${v.map(t => `<span class="chip"><span>${linkOr(t)}</span></span>`).join('')}</div>`;
    return `<div class="wf"><span class="fl">${esc(f.label)}</span>${body}</div>`;
  }).join('');
  return out ? `<div class="wish ro">${out}</div>` : '';
}

function wishEditor(box, fields, answers, onChange) {
  const A = structuredClone(answers || {});
  const fieldHtml = f => {
    const v = A[f.id], id = 'w-' + f.id;
    const head = `<label class="fl" for="${esc(id)}">${esc(f.label)}</label>${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}`;
    if (f.type === 'text') return head + `<textarea id="${esc(id)}" data-k="text" rows="2">${esc(v || '')}</textarea>`;
    if (f.type === 'choice') return head.replace('<label', '<span').replace('</label>', '</span>').replace(/ for="[^"]*"/, '') +
      `<div class="chips" role="group" aria-label="${esc(f.label)}">${f.options.map(o => `<button type="button" class="opt" data-a="opt" data-v="${esc(o)}" aria-pressed="${v === o}">${esc(o)}</button>`).join('') || '<span class="small mute">Sin opciones</span>'}</div>`;
    if (f.type === 'colors') {
      const cs = Array.isArray(v) ? v : [];
      return head.replace('<label', '<span').replace('</label>', '</span>').replace(/ for="[^"]*"/, '') +
        `<div class="sws">${cs.map(c => swatch(c, true)).join('') || '<span class="small mute">Toca los colores que te gustan</span>'}</div>
        <div class="preset">${PRESET.map(c => `<button type="button" data-a="tgc" data-v="${c}" style="--s:${c}" aria-pressed="${cs.includes(c)}" aria-label="${esc(colorName(c))}" title="${esc(colorName(c))}"></button>`).join('')}
        <label class="addc">Otro color<input type="color" data-k="pick" value="#c0392b" aria-label="Elegir otro color"></label></div>`;
    }
    const ls = Array.isArray(v) ? v : [];
    return head + `<div class="chips" data-chips>${ls.map((t, i) => `<span class="chip"><span>${linkOr(t)}</span><button type="button" data-a="rm" data-v="${i}" aria-label="Quitar ${esc(t)}">×</button></span>`).join('')}</div>
      <div class="adder"><input id="${esc(id)}" data-k="add" placeholder="Escribe y pulsa Agregar" enterkeyhint="done" autocomplete="off"><button type="button" data-a="add">Agregar</button></div>`;
  };
  const draw = () => { box.innerHTML = `<div class="wish">${fields.map(f => `<div class="wf" data-f="${esc(f.id)}">${fieldHtml(f)}</div>`).join('')}</div>`; };
  const redraw = (fid, focus) => {
    const w = box.querySelector(`.wf[data-f="${CSS.escape(fid)}"]`), f = fields.find(x => x.id === fid);
    if (!w || !f) return;
    w.innerHTML = fieldHtml(f);
    if (focus) w.querySelector(focus)?.focus();
  };
  const changed = () => onChange(structuredClone(A));
  const add = inp => {
    const fid = inp.closest('.wf').dataset.f, t = inp.value.trim();
    if (!t) return;
    const l = Array.isArray(A[fid]) ? A[fid] : [];
    if (l.length >= 30) return toast('Máximo 30 elementos');
    A[fid] = [...l, t.slice(0, 200)]; redraw(fid, '[data-k=add]'); changed();
  };
  const toggleColor = (fid, c) => {
    const l = Array.isArray(A[fid]) ? A[fid] : [];
    c = c.toLowerCase();
    if (l.includes(c)) A[fid] = l.filter(x => x !== c);
    else if (l.length < 12) A[fid] = [...l, c];
    else return toast('Máximo 12 colores');
    changed();
  };
  box.oninput = e => { const t = e.target; if (t.dataset.k === 'text') { A[t.closest('.wf').dataset.f] = t.value; changed(); } };
  box.onkeydown = e => { if (e.key === 'Enter' && e.target.dataset.k === 'add') { e.preventDefault(); add(e.target); } };
  box.onchange = e => { const t = e.target; if (t.dataset.k === 'pick') { const fid = t.closest('.wf').dataset.f; toggleColor(fid, t.value); redraw(fid); } };
  box.onclick = e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const fid = b.closest('.wf').dataset.f, a = b.dataset.a, v = b.dataset.v;
    if (a === 'add') return add(b.previousElementSibling);
    if (a === 'rm') { const l = [...(A[fid] || [])]; l.splice(+v, 1); A[fid] = l; redraw(fid, '[data-k=add]'); changed(); }
    if (a === 'rmc' || a === 'tgc') { toggleColor(fid, v); redraw(fid, a === 'tgc' ? `[data-v="${v}"]` : null); }
    if (a === 'opt') { A[fid] = A[fid] === v ? '' : v; redraw(fid, `[data-v="${CSS.escape(v)}"]`); changed(); }
  };
  draw();
  return { get: () => structuredClone(A) };
}

const avPicker = (sel, name = 'Color') => `<div class="avpick" role="group" aria-label="${name}">${AVC.map(c => `<button type="button" data-av="${c}" style="--s:${c}" aria-pressed="${c === sel}" aria-label="Color ${esc(colorName(c))}"></button>`).join('')}</div>`;
function bindAvPicker(box, get, set) {
  box.addEventListener('click', e => { const b = e.target.closest('[data-av]'); if (!b) return; set(b.dataset.av); $$('[data-av]', box).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.av === get()))); });
}
const linkBox = (id, url, label) => `<div class="link"><input id="${id}" value="${esc(url)}" readonly aria-label="${esc(label)}"><button type="button" class="btn" data-copy="${id}">Copiar</button></div>`;
document.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (b) copy($('#' + b.dataset.copy).value); });

// ================= INICIO / MIS INTERCAMBIOS =================
async function viewHome() {
  applyPalette(null);
  renderAcct();
  const q = new URLSearchParams(location.search).get('login');
  if (q === 'error') toast('No se pudo iniciar sesión con Google. Intenta de nuevo.');
  if (q) history.replaceState(null, '', '/');
  const parts = mine.all().filter(x => x.kind === 'me');
  const legacy = mine.all().filter(x => x.kind === 'admin');
  const steps = `<div class="steps">
      <div class="step"><b>Invita con un enlace</b>Mándalo al grupo. Los participantes no necesitan cuenta.</div>
      <div class="step"><b>Cada quien llena su lista</b>Ideas de regalo, colores favoritos, tallas y lo que tú agregues.</div>
      <div class="step"><b>Haz el sorteo</b>Respeta parejas y restricciones. Nadie ve los pares, ni tú.</div>
      <div class="step"><b>Descubren su amigo secreto</b>Cada uno lo ve en su enlace personal, con la lista de deseos de esa persona.</div>
    </div>`;
  const partList = parts.length ? `<div class="sec"><h3>Participas en</h3><div class="mine-list">${parts.map(x => `<a href="/yo#${esc(x.token)}"><b>${esc(x.name || 'Intercambio')}</b><span>como ${esc(x.who || '')}</span></a>`).join('')}</div></div>` : '';
  const createForm = `<form class="create" id="create">
      <input id="c-name" placeholder="Nombre: Intercambio navideño de la familia" aria-label="Nombre del intercambio" maxlength="100" required>
      <button class="btn big" type="submit">Crear intercambio</button>
    </form><p class="mute small" id="c-msg" role="status"></p>`;

  // Google configurado y sin sesión: pedir login para organizar.
  if (SESSION.google && !SESSION.user) {
    main(`<h2>Organiza tu intercambio</h2>
      <p class="mute">Entra con tu cuenta de Google para crear intercambios y administrarlos desde cualquier dispositivo. Los participantes no necesitan cuenta: solo un enlace.</p>
      <div style="margin-top:18px">${googleBtn('/')}</div>
      ${steps}${partList}
      ${legacy.length ? `<div class="sec"><h3>Organizados con enlace en este dispositivo</h3><p class="mute small">Entra con Google y ábrelos para vincularlos a tu cuenta.</p><div class="mine-list">${legacy.map(x => `<a href="/admin#${esc(x.token)}"><b>${esc(x.name || 'Intercambio')}</b><span>Organizas</span></a>`).join('')}</div></div>` : ''}`);
    return;
  }

  let events = null;
  if (SESSION.user) { try { events = (await api('my/events')).events; } catch { events = []; } }
  const card = e => {
    const p = e.palette === 'custom' ? (e.custom || []).map(hex) : (PALS[e.palette] || PALS.clasico)[1];
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.test(e.date || '') ? dateText({ date: e.date }) : '';
    return `<div class="evc" style="--e1:${p[0]};--eo:${lum(p[0]) > 0.45 ? '#1d1416' : '#fff'}"><a class="top" href="/panel/${esc(e.id)}"><b>${esc(e.name)}</b>${esc(d || 'Sin fecha')}</a><div class="bot"><span>${e.count} participante${e.count === 1 ? '' : 's'} · ${esc(STATUS[e.status] || '')}</span><button type="button" class="x danger" data-del="${esc(e.id)}" aria-label="Eliminar ${esc(e.name)}">Eliminar</button></div></div>`;
  };
  main(`
    <h2>${SESSION.user ? 'Mis intercambios' : 'Crea tu intercambio'}</h2>
    <p class="mute">Te damos un enlace de invitación para mandar por WhatsApp. Cada quien se anota y llena su propia lista de deseos, sin crear cuenta.</p>
    ${createForm}
    ${events ? (events.length ? `<div class="evlist">${events.map(card).join('')}</div>` : '<div class="empty" style="margin-top:18px"><h3>Aún no tienes intercambios</h3><p class="mute">Ponle nombre arriba y crea el primero.</p></div>') : ''}
    ${legacy.length && SESSION.user ? `<div class="sec"><h3>Creados con enlace en este dispositivo</h3><p class="mute small">Ábrelos y pulsa «Vincular a mi cuenta» para tenerlos aquí.</p><div class="mine-list">${legacy.map(x => `<a href="/admin#${esc(x.token)}"><b>${esc(x.name || 'Intercambio')}</b><span>Vincular</span></a>`).join('')}</div></div>` : ''}
    ${!SESSION.user && legacy.length ? `<div class="sec"><h3>Organizas</h3><div class="mine-list">${legacy.map(x => `<a href="/admin#${esc(x.token)}"><b>${esc(x.name || 'Intercambio')}</b><span>Organizas</span></a>`).join('')}</div></div>` : ''}
    ${events && events.length ? '' : steps}
    ${partList}
    ${SESSION.user ? `<div class="sec"><h3>Tu cuenta</h3><p class="mute small">Entraste como ${esc(SESSION.user.email)}. Al eliminar tu cuenta se borran todos tus intercambios, con sus participantes y listas de deseos.</p><button type="button" class="danger" id="del-acct">Eliminar mi cuenta</button></div>` : ''}`);
  const list = $('.evlist');
  if (list) list.onclick = async ev => {
    const b = ev.target.closest('[data-del]'); if (!b) return;
    const e = events.find(x => x.id === b.dataset.del); if (!e) return;
    const ok = await dialog({ title: `¿Eliminar «${e.name}»?`, text: `Se borran ${e.count ? `sus ${e.count} participante${e.count === 1 ? '' : 's'}, sus listas de deseos` : 'su configuración'} y el sorteo. Los enlaces dejarán de funcionar. No se puede deshacer.`, ok: 'Eliminar' });
    if (!ok) return;
    b.disabled = true;
    try { await api(`admin?event=${encodeURIComponent(e.id)}`, { method: 'DELETE' }); toast('Intercambio eliminado'); viewHome(); }
    catch (err) { b.disabled = false; dialog({ title: 'No se pudo eliminar', text: err.message, cancel: false }); }
  };
  const da = $('#del-acct');
  if (da) da.onclick = async () => {
    if (!(await dialog({ title: '¿Eliminar tu cuenta?', text: `Se borran ${events?.length || 0} intercambio(s) con todos sus participantes, listas y sorteos. Los enlaces dejarán de funcionar. No se puede deshacer.`, ok: 'Eliminar todo' }))) return;
    try { await api('my/account', { method: 'DELETE' }); mine.drop(x => x.kind === 'admin'); location.href = '/'; }
    catch (err) { dialog({ title: 'No se pudo', text: err.message, cancel: false }); }
  };
  $('#create').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#c-name').value.trim(); if (!name) return;
    const b = e.submitter; b.disabled = true; $('#c-msg').textContent = 'Creando…';
    try {
      const r = await api('events', { method: 'POST', body: { config: { name, msg: DEF_MSG, noRecip: true } } });
      try { sessionStorage.setItem('ss-new', r.id); } catch { /* */ }
      if (r.owned) location.href = `/panel/${r.id}`;
      else { mine.add({ kind: 'admin', eventId: r.id, token: r.adminToken, name }); location.href = adminUrl(r.adminToken); }
    } catch (err) {
      if (err.status === 401) { location.href = loginUrl('/'); return; }
      $('#c-msg').textContent = err.message; b.disabled = false;
    }
  });
}

// ================= INVITACIÓN =================
async function viewInvite(id) {
  let d;
  try { d = await api(`events/${encodeURIComponent(id)}/public`); }
  catch (e) { return fatal('No encontramos este intercambio', e.message); }
  const ev = d.event, c = ev.config;
  hero(ev, d.people.length);
  const here = mine.all().filter(x => x.kind === 'me' && x.eventId === id);
  const who = d.people.length ? `<div class="who-list">${d.people.map(p => `<span><i style="--a:${hex(p.color)}">${esc(initials(p.name))}</i>${esc(p.name)}</span>`).join('')}</div>` : '<p class="mute">Aún no se anota nadie. ¡Sé el primero!</p>';
  const info = `${c.theme ? `<p class="note"><b>Temática:</b> ${esc(c.theme)}</p>` : ''}${c.notes ? `<p class="note" style="white-space:pre-wrap">${esc(c.notes)}</p>` : ''}`;
  const already = here.length ? `<div class="panel"><b>Ya te anotaste desde este dispositivo</b>${here.map(x => `<a class="btn" style="text-decoration:none;display:inline-block;padding:10px 16px;border-radius:10px" href="/yo#${esc(x.token)}">Ir a la página de ${esc(x.who)}</a>`).join('')}<span class="small mute">¿Alguien más usa este teléfono? Puede anotarse abajo.</span></div>` : '';
  if (ev.status !== 'open') {
    return main(`<h2>${ev.status === 'drawn' ? 'El sorteo ya se hizo' : 'Las inscripciones están cerradas'}</h2>
      <p class="mute">Si te anotaste, entra con tu enlace personal. Si no, pídele al organizador que te agregue.</p>${already}${info}<div class="sec"><h3>Participan</h3>${who}</div>`);
  }
  let color = AVC[d.people.length % AVC.length];
  main(`<div class="grid2">
    <div>
      <h2>Anótate</h2>
      <p class="mute">Llena tu lista de deseos para que tu amigo secreto acierte. La podrás cambiar después con tu enlace personal.</p>
      ${already}
      <form id="join" class="wish" style="margin-top:18px">
        <div class="f"><label for="j-name">Tu nombre</label><input id="j-name" maxlength="60" autocomplete="name" required placeholder="Como te conocen en el grupo"></div>
        <div class="f"><label for="j-contact">Contacto (opcional)</label><input id="j-contact" maxlength="120" placeholder="Teléfono o correo, por si el organizador necesita avisarte"></div>
        <div class="f"><span class="fl">Tu color</span><div id="j-av">${avPicker(color, 'Tu color')}</div></div>
        <div id="j-wish"></div>
        <div><button class="btn big" type="submit">Anotarme</button><p id="j-msg" role="status"></p></div>
      </form>
    </div>
    <div>${info}<h3 style="margin-top:14px">Ya se anotaron</h3>${who}</div>
  </div>`);
  bindAvPicker($('#j-av'), () => color, v => { color = v; });
  const ed = wishEditor($('#j-wish'), c.fields, {}, () => {});
  $('#join').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#j-name').value.trim(); if (!name) return;
    const b = e.submitter; b.disabled = true; $('#j-msg').textContent = 'Guardando…';
    try {
      const r = await api(`events/${encodeURIComponent(id)}/join`, { method: 'POST', body: { name, contact: $('#j-contact').value, color, answers: ed.get() } });
      mine.add({ kind: 'me', eventId: id, token: r.token, name: c.name, who: name });
      try { sessionStorage.setItem('ss-joined', r.token); } catch { /* */ }
      location.href = meUrl(r.token);
    } catch (err) { $('#j-msg').textContent = err.message; b.disabled = false; }
  });
}

// ================= PÁGINA PERSONAL =================
async function viewMe(token) {
  if (!token) return fatal('Falta tu enlace', 'Abre el enlace personal que recibiste al anotarte.');
  let d;
  try { d = await api('me', { token }); }
  catch (e) { if (e.status === 403) mine.drop(x => x.token === token); return fatal('Este enlace no funciona', e.message); }
  const ev = d.event, c = ev.config;
  hero(ev, d.people.length);
  mine.add({ kind: 'me', eventId: ev.id, token, name: c.name, who: d.me.name });
  let justJoined = false;
  try { justJoined = sessionStorage.getItem('ss-joined') === token; sessionStorage.removeItem('ss-joined'); } catch { /* */ }
  let state = { name: d.me.name, contact: d.me.contact || '', color: d.me.color, answers: d.me.answers };
  let revealed = false;

  const giftHtml = () => {
    if (ev.status !== 'drawn' || !d.giftee) return `<div class="panel"><p class="status-big">El sorteo aún no se hace</p><p class="mute">Cuando el organizador lo haga, aquí verás a quién le regalas. Vuelve a este mismo enlace.</p></div>`;
    if (!revealed) return `<div class="closed-gift"><p class="status-big" style="margin:0">Ya tienes amigo secreto</p><p>Asegúrate de que nadie esté viendo tu pantalla.</p><button type="button" class="btn big" id="reveal">Descubrir a quién le regalo</button></div>`;
    const g = d.giftee;
    const facts = [[budget(c), 'presupuesto'], [dateText(c), 'fecha'], [c.place, 'lugar'], [c.theme, 'temática']].filter(x => x[0]);
    return `<div class="gc"><div class="gc-top"><p>${esc(state.name)}, te tocó regalarle a</p><div class="row" style="gap:14px;margin-top:6px"><span class="av lg" style="--a:${hex(g.color)}">${esc(initials(g.name))}</span><h2 class="who">${esc(g.name)}</h2></div></div>
      <div class="gc-body">
        ${facts.length ? `<div class="facts">${facts.map(([v, l]) => `<div><b>${esc(v)}</b><span>${l}</span></div>`).join('')}</div>` : ''}
        <h3>Su lista de deseos</h3>
        ${wishView(c.fields, g.answers) || '<p class="mute">Todavía no llena su lista. ¡Vuelve más tarde o pregúntale con disimulo!</p>'}
        <div class="row"><button type="button" id="hide">Ocultar</button></div>
      </div></div>`;
  };

  main(`
    ${justJoined ? `<div class="note ok"><b>¡Listo, ya estás anotado!</b> Guarda tu enlace personal: con él editas tu lista y, después del sorteo, ves a quién le regalas.</div>` : ''}
    <div class="grid2">
      <div>
        <div id="gift">${giftHtml()}</div>
        ${c.notes ? `<p class="note" style="white-space:pre-wrap">${esc(c.notes)}</p>` : ''}
        <div class="panel accent" style="margin-top:22px">
          <b>Tu enlace personal</b>
          <span class="small">Es tu llave: guárdalo y no lo compartas, o alguien más podría ver a quién le regalas.</span>
          ${linkBox('my-link', meUrl(token), 'Tu enlace personal')}
        </div>
        <div class="sec"><h3>Participan (${d.people.length})</h3><div class="who-list">${d.people.map(p => `<span><i style="--a:${hex(p.color)}">${esc(initials(p.name))}</i>${esc(p.name)}</span>`).join('')}</div></div>
      </div>
      <div>
        <h2>Mi lista de deseos</h2>
        <p class="save" id="me-save">Los cambios se guardan solos.</p>
        <div class="wish">
          <div class="f"><label for="me-name">Tu nombre</label><input id="me-name" maxlength="60" value="${esc(state.name)}"></div>
          <div class="f"><label for="me-contact">Contacto (opcional)</label><input id="me-contact" maxlength="120" value="${esc(state.contact)}"></div>
          <div class="f"><span class="fl">Tu color</span><div id="me-av">${avPicker(state.color, 'Tu color')}</div></div>
          <div id="me-wish"></div>
        </div>
      </div>
    </div>`);

  const giftBox = $('#gift');
  giftBox.addEventListener('click', e => {
    if (e.target.id === 'reveal') { revealed = true; giftBox.innerHTML = giftHtml(); giftBox.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    if (e.target.id === 'hide') { revealed = false; giftBox.innerHTML = giftHtml(); }
  });

  let timer = null, saving = Promise.resolve();
  const status = t => { $('#me-save').textContent = t; };
  const queue = () => {
    status('Guardando…');
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!state.name.trim()) return status('Tu nombre no puede quedar vacío.');
      const snap = structuredClone(state);
      saving = saving.then(() => api('me', { method: 'PUT', token, body: snap }))
        .then(() => { status('Guardado'); toast('✓ Cambios guardados'); })
        .catch(e => { status('No se guardó: ' + e.message); toast('No se guardó: ' + e.message); });
    }, 700);
  };
  $('#me-name').addEventListener('input', e => { state.name = e.target.value; queue(); });
  $('#me-contact').addEventListener('input', e => { state.contact = e.target.value; queue(); });
  bindAvPicker($('#me-av'), () => state.color, v => { state.color = v; queue(); });
  wishEditor($('#me-wish'), c.fields, state.answers, a => { state.answers = a; queue(); });

  // Al volver a la pestaña, revisar si ya se hizo el sorteo.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || revealed) return;
    try {
      const n = await api('me', { token });
      if (n.event.status !== ev.status || !!n.giftee !== !!d.giftee) { d.giftee = n.giftee; ev.status = n.event.status; giftBox.innerHTML = giftHtml(); hero(n.event, n.people.length); }
    } catch { /* se reintenta en la siguiente visita */ }
  });
}

// ================= ORGANIZADOR =================
// auth = { token } (enlace de organizador) o { eventId } (sesión de Google)
async function viewAdmin(auth) {
  const token = auth.token || '';
  if (!token && !auth.eventId) return fatal('Falta el enlace de organizador', 'Abre el enlace que recibiste al crear el intercambio.');
  const A = (path, opts = {}) => api(auth.eventId ? `${path}${path.includes('?') ? '&' : '?'}event=${encodeURIComponent(auth.eventId)}` : path, { ...opts, token: token || undefined });
  renderAcct();
  let D;
  try { D = await A('admin', {}); }
  catch (e) {
    if (e.status === 401) { location.href = loginUrl(); return; }
    if (e.status === 403 && token) mine.drop(x => x.token === token);
    return fatal(token ? 'Este enlace de organizador no funciona' : 'No encontramos este intercambio en tu cuenta', e.message);
  }
  let cfg = structuredClone(D.event.config);
  if (token) {
    // Si ya es mío y tengo sesión, mejor usar el panel con cuenta.
    if (D.ownership === 'mine') { mine.drop(x => x.token === token); location.replace(`/panel/${D.event.id}`); return; }
    mine.add({ kind: 'admin', eventId: D.event.id, token, name: cfg.name });
  }
  const claimBanner = () => {
    if (!token || !SESSION.google || D.ownership === 'mine') return '';
    if (D.ownership === 'other') return '<div class="note">Este intercambio está vinculado a otra cuenta de Google. Puedes administrarlo con este enlace.</div>';
    return SESSION.user
      ? `<div class="note ok row" style="justify-content:space-between"><span><b>Guárdalo en tu cuenta</b> para administrarlo desde cualquier dispositivo sin este enlace.</span><button type="button" class="btn" id="claim">Vincular a mi cuenta</button></div>`
      : `<div class="note row" style="justify-content:space-between"><span>Entra con Google para guardar este intercambio en tu cuenta.</span>${googleBtn(location.pathname + location.hash, 'Entrar con Google')}</div>`;
  };
  let isNew = false;
  try { isNew = sessionStorage.getItem('ss-new') === D.event.id; sessionStorage.removeItem('ss-new'); } catch { /* */ }
  let tab = 'personas';
  try { tab = sessionStorage.getItem('ss-tab') || tab; } catch { /* */ }
  const openEx = new Set();

  const reload = async () => { D = await A('admin', {}); hero(D.event, D.people.length); };
  const run = async (fn, okMsg) => {
    try { await fn(); await reload(); render(); if (okMsg) toast(okMsg); }
    catch (e) { dialog({ title: 'No se pudo', text: e.message, cancel: false }); }
  };

  // --- guardado de configuración con espera
  let cfgTimer = null, cfgChain = Promise.resolve();
  const saveState = t => { const s = $('#cfg-save'); if (s) s.textContent = t; };
  const saveCfg = (ms = 700) => {
    hero({ ...D.event, config: cfg }, D.people.length);
    saveState('Guardando…');
    clearTimeout(cfgTimer);
    cfgTimer = setTimeout(() => {
      if (!cfg.name.trim()) return saveState('El intercambio necesita un nombre.');
      const snap = structuredClone(cfg);
      cfgChain = cfgChain.then(() => A('admin/config', { method: 'PUT', body: { config: snap } }))
        .then(r => { D.event.config = r.config; saveState('Guardado'); toast('✓ Cambios guardados'); })
        .catch(e => { saveState('No se guardó: ' + e.message); toast('No se guardó: ' + e.message); });
    }, ms);
  };

  const tabs = [['personas', 'Participantes'], ['evento', 'Evento y lista de deseos'], ['sorteo', 'Sorteo']];
  const tabsEl = $('#tabs');
  tabsEl.hidden = false;
  const drawTabs = () => { $('#tabs-in').innerHTML = tabs.map(([k, n]) => `<button type="button" data-tab="${k}" ${tab === k ? 'aria-current="page"' : ''}>${n}</button>`).join(''); };
  tabsEl.onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; try { sessionStorage.setItem('ss-tab', tab); } catch { /* */ } render(); };

  // --- participantes
  const exclOf = id => {
    const s = new Set(D.people.find(p => p.id === id)?.exclude || []);
    for (const p of D.people) if ((p.exclude || []).includes(id)) s.add(p.id);
    s.delete(id); return s;
  };
  const personCard = p => {
    const ex = exclOf(p.id), others = D.people.filter(o => o.id !== p.id);
    return `<article class="pc" data-id="${esc(p.id)}">
      <div class="pch"><span class="av" style="--a:${hex(p.color)}">${esc(initials(p.name))}</span><div><h3>${esc(p.name)}</h3><span class="small mute">Se anotó el ${esc(shortDate(p.createdAt))}${p.contact ? ' · ' + esc(p.contact) : ''}</span></div></div>
      ${wishView(cfg.fields, p.answers) || '<p class="small mute">Aún no llena su lista de deseos.</p>'}
      ${others.length ? `<details data-ex="${esc(p.id)}" ${openEx.has(p.id) ? 'open' : ''}><summary>Restricciones${ex.size ? ' · ' + ex.size : ''}</summary><p class="small mute">No le puede tocar regalarle a (vale en ambos sentidos):</p><div class="chips">${others.map(o => `<button type="button" class="tg" data-a="ex" data-o="${esc(o.id)}" aria-pressed="${ex.has(o.id)}">${esc(o.name)}</button>`).join('')}</div></details>` : ''}
      <div class="row"><button type="button" data-a="link">Nuevo enlace</button><button type="button" class="danger" data-a="del">Quitar</button></div>
    </article>`;
  };
  function renderPeople() {
    const s = D.event.status, inv = inviteUrl(D.event.id);
    return `
      ${claimBanner()}
      ${isNew ? `<div class="note ok"><b>¡Intercambio creado!</b> ${token ? 'Guarda tu enlace de organizador (está en la pestaña Evento). ' : 'Quedó guardado en tu cuenta. '}Ahora comparte la invitación.</div>` : ''}
      <div class="grid2">
        <div class="panel accent">
          <b style="font-size:20px">Enlace de invitación</b>
          <span class="small">Cualquiera con este enlace puede anotarse y llenar su lista. No necesita cuenta.</span>
          ${linkBox('inv-link', inv, 'Enlace de invitación')}
          <div class="row"><button type="button" class="btn" id="inv-share">Copiar invitación con mensaje</button>
          ${s !== 'drawn' ? `<button type="button" id="inv-toggle">${s === 'open' ? 'Cerrar inscripciones' : 'Reabrir inscripciones'}</button>` : ''}</div>
          <span class="small">${esc(STATUS[s])}</span>
        </div>
        <div class="panel">
          <b>Anotar a alguien tú mismo</b>
          <span class="small mute">Para quien no use WhatsApp o internet: lo anotas y le pasas su enlace personal. Él mismo podrá llenar su lista con ese enlace.</span>
          <form class="adder" id="add-p"><input id="add-name" placeholder="Nombre" maxlength="60" aria-label="Nombre del participante"><button class="btn" type="submit" ${s === 'drawn' ? 'disabled' : ''}>Anotar</button></form>
        </div>
      </div>
      <div class="sec"><h2>Participantes (${D.people.length})</h2>
      ${D.people.length ? `<div class="plist" id="plist">${D.people.map(personCard).join('')}</div>` : '<div class="empty" style="margin-top:18px"><h3>Todavía no se anota nadie</h3><p class="mute">Comparte el enlace de invitación. Cada persona aparecerá aquí con su lista de deseos.</p></div>'}</div>`;
  }
  function bindPeople() {
    const cl = $('#claim');
    if (cl) cl.onclick = async () => {
      try { await A('admin/claim', { method: 'POST' }); mine.drop(x => x.token === token); toast('Vinculado a tu cuenta'); location.replace(`/panel/${D.event.id}`); }
      catch (err) { dialog({ title: 'No se pudo vincular', text: err.message, cancel: false }); }
    };
    $('#inv-share').onclick = () => share(fill(cfg.msg, cfg, inviteUrl(D.event.id)));
    const tg = $('#inv-toggle');
    if (tg) tg.onclick = () => run(() => A('admin/status', { method: 'PUT', body: { status: D.event.status === 'open' ? 'closed' : 'open' } }), D.event.status === 'open' ? 'Inscripciones cerradas' : 'Inscripciones abiertas');
    $('#add-p').onsubmit = async e => {
      e.preventDefault();
      const name = $('#add-name').value.trim(); if (!name) return;
      try {
        const r = await A('admin/participants', { method: 'POST', body: { name, color: AVC[D.people.length % AVC.length] } });
        await reload(); render();
        dialog({ title: `${name} ya está anotado`, text: 'Mándale su enlace personal para que llene su lista y luego vea a quién le regala. No lo abras tú.', copyText: meUrl(r.token), cancel: false, ok: 'Listo' });
      } catch (err) { dialog({ title: 'No se pudo', text: err.message, cancel: false }); }
    };
    const pl = $('#plist');
    if (!pl) return;
    pl.addEventListener('toggle', e => { const d = e.target; if (d.dataset?.ex) d.open ? openEx.add(d.dataset.ex) : openEx.delete(d.dataset.ex); }, true);
    pl.onclick = async e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const id = b.closest('.pc').dataset.id, p = D.people.find(x => x.id === id); if (!p) return;
      if (b.dataset.a === 'ex') {
        const o = b.dataset.o, ex = exclOf(id);
        const own = new Set(p.exclude || []);
        if (ex.has(o)) own.delete(o); else own.add(o);
        return run(() => A(`admin/participants/${encodeURIComponent(id)}`, { method: 'PATCH', body: { exclude: [...own] } }));
      }
      if (b.dataset.a === 'del') {
        const drawn = D.event.status === 'drawn';
        if (!(await dialog({ title: `¿Quitar a ${p.name}?`, text: drawn ? 'El sorteo ya se hizo: al quitarlo se deshace y tendrás que repetirlo.' : 'Se borra su lista de deseos y su enlace deja de funcionar.', ok: 'Quitar' }))) return;
        return run(() => A(`admin/participants/${encodeURIComponent(id)}`, { method: 'DELETE' }), 'Participante quitado');
      }
      if (b.dataset.a === 'link') {
        if (!(await dialog({ title: `Nuevo enlace para ${p.name}`, text: 'Úsalo si perdió el suyo. El enlace anterior dejará de funcionar. Ojo: con este enlace se ve a quién le regala, así que mándaselo sin abrirlo.', ok: 'Generar enlace' }))) return;
        try {
          const r = await A(`admin/participants/${encodeURIComponent(id)}/link`, { method: 'POST' });
          dialog({ title: `Enlace de ${p.name}`, text: 'Cópialo y envíaselo.', copyText: meUrl(r.token), cancel: false, ok: 'Listo' });
        } catch (err) { dialog({ title: 'No se pudo', text: err.message, cancel: false }); }
      }
    };
  }

  // --- evento y campos
  function renderEvent() {
    const pal = Object.entries(PALS).map(([k, [n, c]]) => `<button type="button" class="pal" data-pal="${k}" aria-pressed="${cfg.palette === k}"><span class="dots">${c.map(x => `<i style="background:${x}"></i>`).join('')}</span>${n}</button>`).join('')
      + `<button type="button" class="pal" data-pal="custom" aria-pressed="${cfg.palette === 'custom'}"><span class="dots">${cfg.custom.map(x => `<i style="background:${hex(x)}"></i>`).join('')}</span>Personalizado</button>`;
    return `
      <p class="save" id="cfg-save">Los cambios se guardan solos.</p>
      <div class="grid" id="cfg">
        <div class="f wide"><label for="e-name">Nombre del intercambio</label><input id="e-name" data-c="name" maxlength="100" value="${esc(cfg.name)}"></div>
        <div class="f"><label for="e-date">Fecha</label><input id="e-date" type="date" data-c="date" value="${esc(cfg.date)}"></div>
        <div class="f"><label for="e-time">Hora</label><input id="e-time" type="time" data-c="time" value="${esc(cfg.time)}"></div>
        <div class="f"><label for="e-place">Lugar</label><input id="e-place" data-c="place" maxlength="160" value="${esc(cfg.place)}" placeholder="Casa de la abuela, oficina…"></div>
        <div class="f"><label for="e-cur">Moneda</label><select id="e-cur" data-c="currency">${CURS.map(x => `<option ${x === cfg.currency ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="f"><label for="e-bmin">Monto mínimo</label><input id="e-bmin" type="number" min="0" step="any" inputmode="decimal" data-c="bmin" value="${esc(cfg.bmin)}" placeholder="300"></div>
        <div class="f"><label for="e-bmax">Monto máximo</label><input id="e-bmax" type="number" min="0" step="any" inputmode="decimal" data-c="bmax" value="${esc(cfg.bmax)}" placeholder="500"></div>
        <div class="f wide"><label for="e-theme">Temática del regalo (opcional)</label><input id="e-theme" data-c="theme" maxlength="200" value="${esc(cfg.theme)}" placeholder="Algo hecho a mano, algo para el invierno, libros…"></div>
        <div class="f wide"><label for="e-notes">Reglas o mensaje para todos</label><textarea id="e-notes" data-c="notes" rows="3" maxlength="2000" placeholder="Envuelve tu regalo con el nombre de quien lo recibe.">${esc(cfg.notes)}</textarea></div>
        <div class="f wide"><label for="e-msg">Mensaje de invitación</label><textarea id="e-msg" data-c="msg" rows="4" maxlength="1500">${esc(cfg.msg || DEF_MSG)}</textarea><span class="small mute">Puedes usar {evento} {enlace} {fecha} {presupuesto} {lugar}.</span></div>
      </div>

      <div class="sec"><h3>Campos de la lista de deseos</h3>
        <p class="mute">Lo que cada participante llena. Renómbralos, cambia su tipo, ordénalos o inventa nuevos. En «Opciones» escribe las opciones separadas por coma.</p>
        <div id="fields">${fieldsHtml()}</div>
        <div class="row" style="margin-top:12px"><button type="button" id="add-field">Agregar campo</button></div>
        <div class="sugs" id="sugs">${sugsHtml()}</div>
      </div>

      <div class="sec"><h3>Colores</h3><p class="mute">Cambian la página para todos los participantes.</p>
        <div class="pals" id="pals">${pal}</div>
        <div class="cc"><span class="small mute">Personalizado:</span>${cfg.custom.map((c, i) => `<input type="color" data-cc="${i}" value="${hex(c)}" aria-label="Color ${i + 1}">`).join('')}</div>
      </div>

      ${token ? `<div class="sec"><h3>Tu enlace de organizador</h3>
        <p class="mute">Con él administras el intercambio desde cualquier dispositivo. Guárdalo y no lo compartas.</p>
        ${linkBox('adm-link', adminUrl(token), 'Enlace de organizador')}
      </div>` : `<div class="sec"><h3>Tu cuenta</h3><p class="mute">Este intercambio está guardado en ${esc(SESSION.user?.email || 'tu cuenta de Google')}. Lo encuentras en «Mis intercambios».</p></div>`}

      <div class="sec"><h3>Eliminar intercambio</h3><p class="mute">Borra participantes, listas y sorteo. No se puede deshacer.</p><button type="button" class="danger" id="del-ev">Eliminar intercambio</button></div>`;
  }
  const fieldsHtml = () => cfg.fields.map((f, i) => `<div class="frow" data-i="${i}">
      <input data-fk="label" value="${esc(f.label)}" maxlength="80" aria-label="Nombre del campo">
      <select data-fk="type" aria-label="Tipo de campo">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <input data-fk="hint" value="${esc(f.hint)}" maxlength="140" placeholder="Texto de ayuda (opcional)" aria-label="Texto de ayuda">
      <div class="fbtn"><button type="button" data-fa="up" aria-label="Subir" ${i ? '' : 'disabled'}>↑</button><button type="button" data-fa="down" aria-label="Bajar" ${i < cfg.fields.length - 1 ? '' : 'disabled'}>↓</button><button type="button" data-fa="del" aria-label="Eliminar campo">×</button></div>
      ${f.type === 'choice' ? `<input class="opts" data-fk="options" value="${esc(f.options.join(', '))}" placeholder="Opciones separadas por coma: S, M, L" aria-label="Opciones">` : ''}
    </div>`).join('') || '<p class="mute">Sin campos: los participantes solo dejarán su nombre.</p>';
  const sugsHtml = () => { const have = new Set(cfg.fields.map(f => f.label.toLowerCase())); return SUGS.filter(([l]) => !have.has(l.toLowerCase())).map(([l], i) => `<button type="button" data-sug="${i}">+ ${esc(l)}</button>`).join(''); };
  const redrawFields = () => { $('#fields').innerHTML = fieldsHtml(); $('#sugs').innerHTML = sugsHtml(); };
  const newId = () => 'f' + Math.random().toString(36).slice(2, 8);
  function bindEvent() {
    $('#cfg').oninput = e => { const el = e.target, k = el.dataset.c; if (!k) return; cfg[k] = el.value; saveCfg(); };
    $('#fields').oninput = e => {
      const el = e.target, k = el.dataset.fk; if (!k) return;
      const f = cfg.fields[+el.closest('.frow').dataset.i];
      if (k === 'options') f.options = el.value.split(',').map(s => s.trim()).filter(Boolean);
      else f[k] = el.value;
      if (k === 'type') { if (f.type === 'choice' && !f.options.length) f.options = ['Opción 1', 'Opción 2']; redrawFields(); }
      saveCfg();
    };
    $('#fields').onclick = e => {
      const b = e.target.closest('[data-fa]'); if (!b) return;
      const i = +b.closest('.frow').dataset.i, F = cfg.fields, a = b.dataset.fa;
      if (a === 'up' && i > 0) [F[i - 1], F[i]] = [F[i], F[i - 1]];
      if (a === 'down' && i < F.length - 1) [F[i + 1], F[i]] = [F[i], F[i + 1]];
      if (a === 'del') F.splice(i, 1);
      redrawFields(); saveCfg(300);
    };
    $('#add-field').onclick = () => { cfg.fields.push({ id: newId(), label: 'Nuevo campo', type: 'list', hint: '', options: [] }); redrawFields(); saveCfg(300); const ins = $$('#fields [data-fk=label]'); ins.at(-1)?.select(); };
    $('#sugs').onclick = e => { const b = e.target.closest('[data-sug]'); if (!b) return; const [label, type, options = []] = SUGS[+b.dataset.sug]; cfg.fields.push({ id: newId(), label, type, hint: '', options: [...options] }); redrawFields(); saveCfg(300); toast('Campo agregado'); };
    $('#pals').onclick = e => { const b = e.target.closest('[data-pal]'); if (!b) return; cfg.palette = b.dataset.pal; $$('#pals [data-pal]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.pal === cfg.palette))); saveCfg(300); };
    $$('[data-cc]').forEach(el => { el.oninput = () => { cfg.custom[+el.dataset.cc] = el.value; cfg.palette = 'custom'; $$('#pals [data-pal]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.pal === 'custom'))); saveCfg(); }; });
    $('#del-ev').onclick = async () => {
      if (!(await dialog({ title: '¿Eliminar el intercambio?', text: `Se borra «${cfg.name}» con todos sus participantes y el sorteo. Los enlaces dejarán de funcionar.`, ok: 'Eliminar' }))) return;
      try { await A('admin', { method: 'DELETE' }); mine.drop(x => x.eventId === D.event.id); location.href = '/'; }
      catch (err) { dialog({ title: 'No se pudo', text: err.message, cancel: false }); }
    };
  }

  // --- sorteo
  function renderDraw() {
    const s = D.event.status, n = D.people.length;
    const empty = D.people.filter(p => !Object.keys(p.answers || {}).length);
    const announce = `¡Ya hicimos el sorteo de «${cfg.name}»! Abre tu enlace personal para ver a quién le regalas. Presupuesto: ${budget(cfg) || 'libre'}. Fecha: ${dateText(cfg) || 'por confirmar'}.`;
    return `<div class="grid2">
      <div>
        <h2>Sorteo</h2>
        <p class="status-big">${s === 'drawn' ? 'Sorteo hecho el ' + esc(longDateTime(D.event.drawnAt)) : n < 3 ? `Faltan ${3 - n} para poder sortear` : `${n} participantes listos`}</p>
        ${s !== 'drawn' ? `
          <label class="chk"><input type="checkbox" id="o-recip" ${cfg.noRecip ? 'checked' : ''}> Evitar que dos personas se regalen entre sí</label>
          <label class="chk"><input type="checkbox" id="o-chain" ${cfg.oneChain ? 'checked' : ''}> Una sola cadena: A → B → C → … → A</label>
          <p class="small mute">Las restricciones (parejas, hermanos…) se marcan en la tarjeta de cada participante.</p>
          ${empty.length ? `<p class="note">${empty.length === 1 ? 'Una persona aún no llena' : empty.length + ' personas aún no llenan'} su lista: ${esc(empty.map(p => p.name).join(', '))}. Pueden hacerlo después del sorteo.</p>` : ''}
          <button type="button" class="btn big" id="do-draw" ${n < 3 ? 'disabled' : ''}>Hacer el sorteo</button>`
        : `<p>Cada participante ya ve a quién le regala en su enlace personal. Avísales:</p>
          <div class="row"><button type="button" class="btn" id="ann">Copiar aviso para el grupo</button><button type="button" class="danger" id="undo">Deshacer sorteo</button></div>`}
      </div>
      <div class="panel">
        <b>Así funciona</b>
        <p>El sorteo se hace en el servidor. Nadie se toca a sí mismo y se respetan las restricciones.</p>
        <p>Este panel nunca muestra quién le regala a quién: cada persona lo ve solo en su enlace.</p>
        <p class="small mute">Si alguien se suma o se quita después, deshaz el sorteo y repítelo.</p>
      </div>
    </div>`
    + (s === 'drawn' ? `<template id="ann-t">${esc(announce)}</template>` : '');
  }
  function bindDraw() {
    const r = $('#o-recip'), ch = $('#o-chain');
    if (r) r.onchange = () => { cfg.noRecip = r.checked; saveCfg(0); };
    if (ch) ch.onchange = () => { cfg.oneChain = ch.checked; saveCfg(0); };
    const d = $('#do-draw');
    if (d) d.onclick = async () => {
      if (!(await dialog({ title: '¿Hacer el sorteo?', text: 'Se cierran las inscripciones y cada participante podrá ver a quién le regala en su enlace.', ok: 'Sortear' }))) return;
      d.disabled = true;
      await cfgChain;
      run(() => A('admin/draw', { method: 'POST' }), '¡Sorteo hecho!');
    };
    const a = $('#ann');
    if (a) a.onclick = () => share($('#ann-t').content.textContent);
    const u = $('#undo');
    if (u) u.onclick = async () => {
      if (!(await dialog({ title: '¿Deshacer el sorteo?', text: 'Las asignaciones se borran y nadie verá su amigo secreto hasta que vuelvas a sortear (el resultado será distinto).', ok: 'Deshacer' }))) return;
      run(() => A('admin/draw', { method: 'DELETE' }), 'Sorteo deshecho');
    };
  }

  function render() {
    drawTabs();
    hero({ ...D.event, config: cfg }, D.people.length);
    if (tab === 'evento') { main(renderEvent()); bindEvent(); }
    else if (tab === 'sorteo') { main(renderDraw()); bindDraw(); }
    else { main(renderPeople()); bindPeople(); }
  }
  render();

  // Refresca participantes al volver a la pestaña (sin tocar el formulario del evento).
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || tab === 'evento') return;
    try { await reload(); render(); } catch { /* reintenta luego */ }
  });
}

// ---------- arranque ----------
const path = location.pathname.replace(/\/+$/, '') || '/';
const token = location.hash.slice(1);
const inv = /^\/i\/([\w-]{6,32})$/.exec(path);
const panel = /^\/panel\/([\w-]{6,32})$/.exec(path);
if (path === '/') loadSession().then(viewHome);
else if (inv) viewInvite(inv[1]);
else if (path === '/yo') viewMe(token);
else if (path === '/admin') loadSession().then(() => viewAdmin({ token }));
else if (panel) loadSession().then(() => viewAdmin({ eventId: panel[1] }));
else fatal('Página no encontrada', 'Revisa el enlace.');
