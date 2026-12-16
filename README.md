# mcp-moments

Servidor [MCP](https://modelcontextprotocol.io) para gestionar los pedidos de **Sweet Moments** desde un asistente de IA (Claude Desktop, Claude Code, etc.). Habla con el backend [`sm-node`](https://github.com/reyesbho/sm-node) usando el mismo inicio de sesión de Firebase que la app.

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `listar_pedidos` | Lista pedidos filtrando por estatus, rango de fecha de entrega y cliente (paginado con `cursor`) |
| `obtener_pedido` | Detalle completo: productos, entrega, pagos y abonos |
| `resumen_pedidos` | Totales e ingresos de un periodo (por defecto el mes actual) |
| `listar_productos` | Catálogo activo con tamaños y precios |
| `listar_categorias` | Categorías del catálogo |
| `crear_pedido` | Registra un pedido; precios tomados del catálogo; anticipo opcional |
| `actualizar_pedido` | Cambia estatus, pago, fecha/lugar de entrega o notas |
| `registrar_abono` | Agrega un pago parcial y recalcula el estatus de pago |

Las fechas se escriben `AAAA-MM-DD` y la de entrega `AAAA-MM-DDTHH:mm` en hora local del equipo donde corre el servidor.

## Configuración

```bash
npm install
cp .env.example .env   # y llena los valores
npm run build
```

| Variable | Descripción |
|---|---|
| `API_BASE_URL` | URL del backend, sin `/api` (p. ej. `https://services.sweetmoments.mx` o `http://localhost:3000`) |
| `API_EMAIL` / `API_PASSWORD` | Usuario de Firebase Auth con el que el MCP inicia sesión |
| `FIREBASE_API_KEY` | API key **web** de Firebase (la misma que usan los clientes) |

Cómo autentica: inicia sesión en Firebase con email/contraseña → manda el `idToken` a `POST /api/user/auth` → usa la cookie de sesión que devuelve el backend como `Authorization: Bearer`. La sesión se renueva sola (dura 1 h).

## Conectarlo a un cliente

**Claude Code**

```bash
claude mcp add sweet-moments -- node C:/ruta/a/mcp-moments/dist/index.js
```

**Claude Desktop** (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "sweet-moments": {
      "command": "node",
      "args": ["C:/ruta/a/mcp-moments/dist/index.js"]
    }
  }
}
```

El `.env` se lee desde la carpeta del proyecto, así que no hace falta pasar variables en la configuración del cliente.

## Desarrollo

```bash
npm run dev        # ejecuta src/index.ts con tsx
npm test           # pruebas de la lógica de dominio (node:test)
npm run typecheck
npm run inspect    # abre MCP Inspector para probar herramientas a mano
```

> Con transporte stdio, **stdout es el canal del protocolo**: cualquier log debe ir con `console.error`, nunca `console.log`.

## Estructura

```
src/
├── index.ts        # arranque del servidor (stdio)
├── config.ts       # carga y valida .env
├── tools.ts        # definición de herramientas MCP
├── domain.ts       # lógica pura: fechas, armado de pedidos, totales, formato
└── api/
    ├── client.ts   # cliente HTTP de sm-node + sesión Firebase
    └── types.ts
test/
└── domain.test.ts
```
