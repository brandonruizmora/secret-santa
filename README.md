# Secret Santa

Intercambio de regalos abierto: **nadie necesita cuenta**. El organizador comparte un enlace de invitación,
cada participante se anota y **llena su propia lista de deseos**, y después del sorteo cada quien ve a quién
le regala en su enlace personal. Ni el organizador ve los pares.

Cloudflare Workers (API + archivos estáticos) y D1 (SQLite). Frontend en JavaScript sin dependencias ni build.

## Cómo se usa

| Quién | Enlace | Qué hace |
|---|---|---|
| Organizador | `/admin#<token>` | Configura el evento y los campos, ve participantes, marca restricciones, sortea |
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

## Despliegue en Cloudflare

```bash
npx wrangler login
npx wrangler d1 create secret-santa      # copia el database_id a wrangler.jsonc
npm run deploy                            # aplica migraciones remotas y despliega
```

Queda en `https://secret-santa.<tu-subdominio>.workers.dev`. Se puede añadir un dominio propio desde el panel.

## Estructura

```
src/worker.js        API (/api/*) y entrega de archivos
src/lib.js           validación y algoritmo del sorteo (probado con node --test)
migrations/          esquema D1
public/              index.html, app.js, style.css, _headers (CSP)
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
