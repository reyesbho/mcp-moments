/** Lógica pura (sin red) para armar y mostrar pedidos. Probada en test/domain.test.ts. */
import type { Abono, EstatusPago, FirestoreTimestamp, Pedido, Producto, ProductoPedido } from './api/types.js';

const ESTATUS_LABEL: Record<string, string> = { TODO: 'Por hacer', DONE: 'Entregado', CANCELED: 'Cancelado', DELETE: 'Eliminado' };
const PAGO_LABEL: Record<string, string> = { PENDIENTE: 'Pendiente', ABONADO: 'Abonado', PAGADO: 'Pagado' };

export class DomainError extends Error {}

const normalize = (s: string) =>
    s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** "2026-12-20" → "20-12-2026" (formato de filtros de sm-node). */
export function isoDateToApi(iso: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) throw new DomainError(`Fecha inválida "${iso}", usa AAAA-MM-DD`);
    return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Fecha/hora de entrega en hora local del equipo: "2026-12-20T15:30" o "2026-12-20 15:30".
 * Sin hora se toma las 12:00.
 */
export function parseFechaEntrega(value: string): Date {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(value.trim());
    if (!m) throw new DomainError(`Fecha de entrega inválida "${value}", usa AAAA-MM-DDTHH:mm`);
    const [, y, mo, d, h = '12', mi = '00'] = m;
    const date = new Date(+y, +mo - 1, +d, +h, +mi, 0, 0);
    if (date.getMonth() !== +mo - 1 || date.getDate() !== +d) {
        throw new DomainError(`La fecha "${value}" no existe`);
    }
    return date;
}

export const toTimestamp = (date: Date): FirestoreTimestamp => ({
    seconds: Math.floor(date.getTime() / 1000),
    nanoseconds: (date.getTime() % 1000) * 1e6,
});

export const fromTimestamp = (ts: FirestoreTimestamp | { _seconds: number; _nanoseconds: number }): Date => {
    const seconds = 'seconds' in ts ? ts.seconds : ts._seconds;
    return new Date(seconds * 1000);
};

export const money = (n: number) =>
    new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);

export const fechaHora = (d: Date) =>
    d.toLocaleString('es-MX', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function findProducto(catalogo: Producto[], ref: string): Producto {
    const byId = catalogo.find(p => p.id === ref);
    if (byId) return byId;
    const q = normalize(ref);
    const exact = catalogo.filter(p => normalize(p.name) === q);
    if (exact.length === 1) return exact[0];
    const partial = catalogo.filter(p => normalize(p.name).includes(q));
    if (partial.length === 1) return partial[0];
    const candidatos = (exact.length ? exact : partial).map(p => `${p.name} (${p.id})`);
    throw new DomainError(
        candidatos.length
            ? `"${ref}" es ambiguo, coincide con: ${candidatos.join(', ')}`
            : `No existe el producto "${ref}". Usa listar_productos para ver el catálogo.`,
    );
}

export interface ItemSolicitado {
    producto: string; // id o nombre
    tamano?: string;
    cantidad: number;
    caracteristicas?: string;
}

let lineSeq = 0;
const lineId = () => `${Date.now().toString(36)}-${(lineSeq++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function buildProductoPedido(catalogo: Producto[], item: ItemSolicitado): ProductoPedido {
    const producto = findProducto(catalogo, item.producto);
    if (producto.estatus === false) throw new DomainError(`"${producto.name}" está inactivo`);
    if (!producto.sizes?.length) throw new DomainError(`"${producto.name}" no tiene tamaños con precio`);

    const size = item.tamano
        ? producto.sizes.find(s => normalize(s.size) === normalize(item.tamano!))
        : producto.sizes.length === 1
            ? producto.sizes[0]
            : producto.sizes.find(s => s.size === 'Por defecto');
    if (!size) {
        const opciones = producto.sizes.map(s => `${s.size} (${money(s.price)})`).join(', ');
        throw new DomainError(
            item.tamano
                ? `"${producto.name}" no tiene tamaño "${item.tamano}". Opciones: ${opciones}`
                : `Indica el tamaño de "${producto.name}". Opciones: ${opciones}`,
        );
    }
    if (!Number.isInteger(item.cantidad) || item.cantidad < 1) throw new DomainError('La cantidad debe ser un entero ≥ 1');

    return {
        id: lineId(),
        cantidad: item.cantidad,
        size,
        producto: { id: producto.id, name: producto.name, imagen: producto.imagen ?? null },
        caracteristicas: item.caracteristicas?.trim() || undefined,
        subtotal: size.price * item.cantidad,
    };
}

export const totalDe = (productos: ProductoPedido[]) => productos.reduce((acc, p) => acc + p.subtotal, 0);

export const totalAbonado = (abonos: Abono[] = []) => abonos.reduce((acc, a) => acc + a.monto, 0);

export function estatusPagoPara(total: number, abonos: Abono[] = []): EstatusPago {
    const abonado = totalAbonado(abonos);
    if (abonado <= 0) return 'PENDIENTE';
    return abonado + 0.005 >= total ? 'PAGADO' : 'ABONADO';
}

export function resumenPedido(p: Pedido): string {
    return `#${p.id} · ${p.cliente} · ${fechaHora(fromTimestamp(p.fechaEntrega))} · ${ESTATUS_LABEL[p.estatus] ?? p.estatus} · ${money(p.total)} (${PAGO_LABEL[p.estatusPago] ?? p.estatusPago})`;
}

export function detallePedido(p: Pedido): string {
    const abonado = totalAbonado(p.abonos);
    const lines = [
        `Pedido #${p.id}`,
        `Cliente: ${p.cliente}`,
        `Entrega: ${fechaHora(fromTimestamp(p.fechaEntrega))}${p.lugarEntrega ? ` en ${p.lugarEntrega}` : ''}`,
        `Estatus: ${ESTATUS_LABEL[p.estatus] ?? p.estatus}`,
        `Pago: ${PAGO_LABEL[p.estatusPago] ?? p.estatusPago}${p.tipoPago ? ` (${p.tipoPago.toLowerCase()})` : ''} · abonado ${money(abonado)} · restante ${money(p.total - abonado)}`,
        'Productos:',
        ...p.productos.map(i => `  - ${i.cantidad} × ${i.producto.name} [${i.size.size}] ${money(i.size.price)} = ${money(i.subtotal)}${i.caracteristicas ? ` — ${i.caracteristicas}` : ''}`),
        `Total: ${money(p.total)}`,
    ];
    if (p.detalles) lines.push(`Notas: ${p.detalles}`);
    return lines.join('\n');
}
