import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { ApiError, type SweetMomentsClient } from './api/client.js';
import type { Abono, PedidoCreateInput } from './api/types.js';
import {
    buildProductoPedido, detallePedido, DomainError, estatusPagoPara, isoDateToApi, money,
    parseFechaEntrega, resumenPedido, toTimestamp, totalAbonado, totalDe,
} from './domain.js';

const text = (t: string): CallToolResult => ({ content: [{ type: 'text', text: t }] });

/** Convierte errores esperados en respuestas legibles para el modelo (isError) en lugar de excepciones. */
const safe = <A>(fn: (args: A) => Promise<CallToolResult>) => async (args: A): Promise<CallToolResult> => {
    try {
        return await fn(args);
    } catch (e) {
        if (e instanceof DomainError || e instanceof ApiError) {
            return { isError: true, content: [{ type: 'text', text: e.message }] };
        }
        throw e;
    }
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa AAAA-MM-DD');
const estatusPedido = z.enum(['TODO', 'DONE', 'CANCELED']);
const tipoPago = z.enum(['EFECTIVO', 'TRANSFERENCIA']);

export function registerTools(server: McpServer, api: SweetMomentsClient) {
    server.registerTool('listar_pedidos', {
        title: 'Listar pedidos',
        description:
            'Lista pedidos ordenados por estatus y fecha de creación. Filtra por estatus (TODO = por hacer, DONE = entregado, ' +
            'CANCELED = cancelado), rango de fecha de ENTREGA y nombre del cliente (prefijo). Usa "cursor" para la siguiente página.',
        inputSchema: {
            estatus: estatusPedido.optional(),
            entrega_desde: isoDate.optional().describe('Fecha de entrega mínima, AAAA-MM-DD'),
            entrega_hasta: isoDate.optional().describe('Fecha de entrega máxima, AAAA-MM-DD'),
            cliente: z.string().optional().describe('Inicio del nombre del cliente'),
            limite: z.number().int().min(1).max(50).default(15),
            cursor: z.string().optional().describe('nextCursor devuelto por la llamada anterior'),
        },
        annotations: { readOnlyHint: true },
    }, safe(async ({ estatus, entrega_desde, entrega_hasta, cliente, limite, cursor }) => {
        const res = await api.getPedidos({
            estatus,
            fechaInicio: entrega_desde && isoDateToApi(entrega_desde),
            fechaFin: entrega_hasta && isoDateToApi(entrega_hasta),
            cliente,
            pageSize: limite,
            cursorFechaCreacion: cursor,
        });
        if (!res.pedidos.length) return text('No hay pedidos con esos filtros.');
        const lines = res.pedidos.map(resumenPedido);
        if (res.hasMore && res.nextCursor) lines.push(`\nHay más resultados: cursor="${res.nextCursor}"`);
        return text(lines.join('\n'));
    }));

    server.registerTool('obtener_pedido', {
        title: 'Ver pedido',
        description: 'Muestra el detalle completo de un pedido: productos, entrega, pagos y abonos.',
        inputSchema: { id: z.string().min(1) },
        annotations: { readOnlyHint: true },
    }, safe(async ({ id }) => text(detallePedido(await api.getPedido(id)))));

    server.registerTool('resumen_pedidos', {
        title: 'Resumen de ventas',
        description: 'Totales de pedidos e ingresos en un rango de fechas de entrega (por defecto, el mes actual).',
        inputSchema: { desde: isoDate.optional(), hasta: isoDate.optional() },
        annotations: { readOnlyHint: true },
    }, safe(async ({ desde, hasta }) => {
        const r = await api.getResume(desde && isoDateToApi(desde), hasta && isoDateToApi(hasta));
        return text([
            `Pedidos: ${r.pedidosTotales} (por hacer ${r.porHacer}, entregados ${r.entregados}, cancelados ${r.cancelados})`,
            `Ingresos del periodo: ${money(r.totalDelMes)}`,
            `Entregado: ${money(r.totalEcho)} · Por hacer: ${money(r.totalPorHacer)} · Cancelado: ${money(r.totalCancelado)}`,
        ].join('\n'));
    }));

    server.registerTool('listar_productos', {
        title: 'Catálogo de productos',
        description: 'Lista los productos activos con sus tamaños y precios. Úsalo antes de crear un pedido.',
        inputSchema: {
            categoria: z.string().optional(),
            busqueda: z.string().optional().describe('Texto contenido en el nombre'),
        },
        annotations: { readOnlyHint: true },
    }, safe(async ({ categoria, busqueda }) => {
        const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const productos = (await api.getProductos())
            .filter(p => p.estatus !== false)
            .filter(p => !categoria || norm(p.category) === norm(categoria))
            .filter(p => !busqueda || norm(p.name).includes(norm(busqueda)));
        if (!productos.length) return text('No hay productos con esos filtros.');
        return text(productos.map(p =>
            `${p.name} (id ${p.id}) · ${p.category}: ${p.sizes.map(s => `${s.size} ${money(s.price)}`).join(', ')}`,
        ).join('\n'));
    }));

    server.registerTool('listar_categorias', {
        title: 'Categorías',
        description: 'Lista las categorías de productos.',
        annotations: { readOnlyHint: true },
    }, safe(async () => text((await api.getCategorias()).map(c => c.descripcion).join('\n') || 'Sin categorías')));

    server.registerTool('crear_pedido', {
        title: 'Crear pedido',
        description:
            'Registra un pedido nuevo. Los precios se toman del catálogo. Cada producto se indica por id o nombre y, si tiene ' +
            'varios tamaños, con su tamaño. Confirma los datos con el usuario antes de llamar esta herramienta.',
        inputSchema: {
            cliente: z.string().min(5).describe('Nombre completo del cliente (mínimo 5 caracteres)'),
            fecha_entrega: z.string().describe('Hora local de entrega, AAAA-MM-DDTHH:mm (sin hora = 12:00)'),
            lugar_entrega: z.string().optional(),
            productos: z.array(z.object({
                producto: z.string().describe('Id o nombre del producto'),
                tamano: z.string().optional().describe('Tamaño, p. ej. Chica, Mediana, Grande'),
                cantidad: z.number().int().min(1).default(1),
                caracteristicas: z.string().optional().describe('Sabor, decoración, mensaje...'),
            })).min(1),
            detalles: z.string().optional().describe('Notas generales del pedido'),
            tipo_pago: tipoPago.optional(),
            anticipo: z.number().positive().optional().describe('Monto abonado hoy, si lo hay'),
        },
        annotations: { destructiveHint: false, idempotentHint: false },
    }, safe(async (args) => {
        const fecha = parseFechaEntrega(args.fecha_entrega);
        const catalogo = await api.getProductos();
        const productos = args.productos.map(item => buildProductoPedido(catalogo, item));
        const total = totalDe(productos);
        const abonos: Abono[] = args.anticipo ? [{ monto: args.anticipo, fecha: toTimestamp(new Date()) }] : [];

        const pedido: PedidoCreateInput = {
            cliente: args.cliente.trim(),
            fechaEntrega: toTimestamp(fecha),
            lugarEntrega: args.lugar_entrega?.trim() || undefined,
            productos,
            estatus: 'TODO',
            estatusPago: 'PENDIENTE',
            tipoPago: args.tipo_pago,
            abonos,
            total,
            detalles: args.detalles?.trim() || undefined,
        };
        let creado = await api.createPedido(pedido);
        // El backend siempre crea como PENDIENTE; si hubo anticipo, se ajusta el estatus de pago.
        if (abonos.length) creado = await api.updatePedido(creado.id, { estatusPago: estatusPagoPara(total, abonos) });
        return text(`Pedido creado.\n\n${detallePedido(creado)}`);
    }));

    server.registerTool('actualizar_pedido', {
        title: 'Actualizar pedido',
        description: 'Cambia estatus, estatus de pago, tipo de pago, fecha/lugar de entrega o notas de un pedido existente.',
        inputSchema: {
            id: z.string().min(1),
            estatus: estatusPedido.optional(),
            estatus_pago: z.enum(['PENDIENTE', 'ABONADO', 'PAGADO']).optional(),
            tipo_pago: tipoPago.optional(),
            fecha_entrega: z.string().optional().describe('AAAA-MM-DDTHH:mm'),
            lugar_entrega: z.string().optional(),
            detalles: z.string().optional(),
        },
        annotations: { destructiveHint: false, idempotentHint: true },
    }, safe(async ({ id, estatus, estatus_pago, tipo_pago, fecha_entrega, lugar_entrega, detalles }) => {
        const cambios: Partial<PedidoCreateInput> = {
            ...(estatus && { estatus }),
            ...(estatus_pago && { estatusPago: estatus_pago }),
            ...(tipo_pago && { tipoPago: tipo_pago }),
            ...(fecha_entrega && { fechaEntrega: toTimestamp(parseFechaEntrega(fecha_entrega)) }),
            ...(lugar_entrega !== undefined && { lugarEntrega: lugar_entrega }),
            ...(detalles !== undefined && { detalles }),
        };
        if (!Object.keys(cambios).length) throw new DomainError('No indicaste ningún cambio.');
        return text(`Pedido actualizado.\n\n${detallePedido(await api.updatePedido(id, cambios))}`);
    }));

    server.registerTool('registrar_abono', {
        title: 'Registrar abono',
        description: 'Agrega un pago parcial a un pedido y recalcula su estatus de pago (ABONADO o PAGADO).',
        inputSchema: {
            id: z.string().min(1),
            monto: z.number().positive(),
            tipo_pago: tipoPago.optional(),
        },
        annotations: { destructiveHint: false, idempotentHint: false },
    }, safe(async ({ id, monto, tipo_pago }) => {
        const pedido = await api.getPedido(id);
        const restante = pedido.total - totalAbonado(pedido.abonos);
        if (monto > restante + 0.005) {
            throw new DomainError(`El abono (${money(monto)}) excede lo que resta por pagar (${money(restante)}).`);
        }
        const abonos = [...(pedido.abonos ?? []), { monto, fecha: toTimestamp(new Date()) }];
        const actualizado = await api.updatePedido(id, {
            abonos,
            estatusPago: estatusPagoPara(pedido.total, abonos),
            ...(tipo_pago && { tipoPago: tipo_pago }),
        });
        return text(`Abono registrado.\n\n${detallePedido(actualizado)}`);
    }));
}
