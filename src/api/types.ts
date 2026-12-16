/** Tipos de la API de sm-node (subconjunto que usa el MCP). */

export interface FirestoreTimestamp {
    seconds: number;
    nanoseconds: number;
}

export type EstatusPedido = 'TODO' | 'DONE' | 'CANCELED' | 'DELETE';
export type EstatusPago = 'PENDIENTE' | 'ABONADO' | 'PAGADO';
export type TipoPago = 'EFECTIVO' | 'TRANSFERENCIA';

export interface Size {
    size: string;
    price: number;
}

export interface Producto {
    id: string;
    name: string;
    imagen?: string | null;
    sizes: Size[];
    category: string;
    descripcion?: string;
    estatus: boolean;
}

export interface Category {
    id: string;
    descripcion: string;
}

export interface ProductoPedido {
    id: string;
    cantidad: number;
    size: Size;
    producto: { id: string; name: string; imagen?: string | null };
    caracteristicas?: string;
    subtotal: number;
}

export interface Abono {
    monto: number;
    fecha: FirestoreTimestamp;
}

export interface Pedido {
    id: string;
    cliente: string;
    lugarEntrega?: string;
    fechaEntrega: FirestoreTimestamp;
    fechaCreacion?: FirestoreTimestamp;
    productos: ProductoPedido[];
    estatus: EstatusPedido;
    estatusPago: EstatusPago;
    tipoPago?: TipoPago;
    abonos?: Abono[];
    total: number;
    detalles?: string;
    registradoPor?: string;
}

export interface PedidosResponse {
    pedidos: Pedido[];
    nextCursor: string | null;
    hasMore: boolean;
    totalDocs?: number;
}

export interface Resume {
    pedidosTotales: number;
    porHacer: number;
    entregados: number;
    cancelados: number;
    totalDelMes: number;
    totalCancelado: number;
    totalEcho: number;
    totalPorHacer: number;
}

export type PedidoCreateInput = Omit<Pedido, 'id' | 'fechaCreacion' | 'registradoPor'>;
