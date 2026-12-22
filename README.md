# Secret Santa

Intercambio de regalos abierto: **los participantes no necesitan cuenta**. El organizador entra con Google
(o, si Google no está configurado, usa un enlace secreto de organizador), comparte un enlace de invitación,
cada participante se anota y **llena su propia lista de deseos**, y después del sorteo cada quien ve a quién
le regala en su enlace personal. Ni el organizador ve los pares.

Cloudflare Workers (API + archivos estáticos) y D1 (SQLite). Frontend en JavaScript sin dependencias ni build.

## Cómo se usa

| Quién | Enlace | Qué hace |
|---|---|---|
| Organizador con Google | `/` y `/panel/<id>` | «Mis intercambios»: crea y administra todos sus eventos desde cualquier dispositivo |
| Organizador con enlace | `/admin#<token>` | Lo mismo para un evento concreto; con sesión iniciada se puede vincular a la cuenta |
| Cualquiera | `/i/<id>` | Se anota y llena su lista de deseos |
| Participante | `/yo#<token>` | Edita su lista; tras el sorteo ve a quién le regala y la lista de esa persona |

El token va después del `#`, así que no viaja en la URL hacia el servidor ni a los logs: se manda como
`Authorization: Bearer`. En la base solo se guarda su SHA-256.

### Personalizable

- Evento: nombre, fecha, hora, lugar, moneda, monto mínimo/máximo, temática, reglas y mensaje de invitación.
- Campos de la lista de deseos: renombrar, reordenar, borrar, crear. Tipos: lista, texto libre, colores
  (paleta + selector libre, con nombre del color) y opciones (p. ej. tallas).
- Colores de la página: 5 paletas o una personalizada.
- Sorteo: restricciones por persona (en ambos sentidos), evitar pares recíprocos, una sola cadena.

## Desarrollo local

```bash
npm install
npm run db:migrate:local
npm run dev          # http://localhost:8787
npm test             # pruebas de la lógica del sorteo y validación
```

## Login con Google (organizadores)

1. En [Google Cloud Console](https://console.cloud.google.com/) crea un proyecto.
2. *APIs y servicios → Pantalla de consentimiento de OAuth*: tipo **Externo**, nombre de la app, correo de soporte.
   Ámbitos: `openid`, `email`, `profile` (no sensibles, no requieren verificación). Publica la app («En producción»).
3. *Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación web*. URIs de redirección autorizados:
   - `https://secret-santa.intercambios.workers.dev/auth/google/callback`
   - `http://localhost:8787/auth/google/callback` (desarrollo)
4. Pon el **ID de cliente** en `vars.GOOGLE_CLIENT_ID` de `wrangler.jsonc` (no es secreto).
5. Guarda el **secreto** en tu propia terminal, nunca en el repo ni en un chat: `npx wrangler secret put GOOGLE_CLIENT_SECRET`
6. Para desarrollo local crea `.dev.vars` (ignorado por git) con `GOOGLE_CLIENT_ID=...` y `GOOGLE_CLIENT_SECRET=...`.

Mientras falte cualquiera de los dos valores, el login se oculta y se puede crear con enlace de organizador como antes.
Sesión: cookie `HttpOnly; Secure; SameSite=Lax` de 30 días (en D1 solo el SHA-256), OAuth con `state` + PKCE,
y todo cambio autenticado por cookie exige `Origin` del propio sitio.

## Despliegue en Cloudflare

```bash
npx wrangler login
npx wrangler d1 create secret-santa      # copia el database_id a wrangler.jsonc
npm run deploy                            # aplica migraciones remotas y despliega
```

Queda en `https://secret-santa.<tu-subdominio>.workers.dev`. Se puede añadir un dominio propio desde el panel.

### Despliegue automático

El Worker está conectado a este repositorio con Workers Builds: cada `git push` a `main`
ejecuta `npm test` y, si pasa, `npm run deploy` (migraciones D1 remotas + publicación).
Las builds de otras ramas están desactivadas porque compartirían la base de datos de producción.
El avance se ve en el panel de Cloudflare, en *Workers & Pages → secret-santa → Deployments*.

## Estructura

```
src/worker.js        API (/api/*) y entrega de archivos
src/lib.js           validación y algoritmo del sorteo (probado con node --test)
migrations/          esquema D1 (0001 base, 0002 usuarios y sesiones)
public/              index.html, app.js, style.css, privacidad.html, terminos.html, _headers (CSP)
test/                pruebas unitarias
claude-artifact/     primera versión (página de Claude, requería cuenta)
```

## Privacidad

- La API del organizador nunca devuelve `assigned_to`. Quien tenga acceso directo a la base D1
  (el dueño de la cuenta de Cloudflare) sí podría consultarlo.
- "Nuevo enlace" para un participante invalida el anterior; quien lo genera podría abrirlo, por eso
  la interfaz avisa que se mande sin abrir.
- Quitar a alguien después del sorteo lo deshace automáticamente.
- Límite de 150 participantes por intercambio y tamaño máximo de datos por petición.
