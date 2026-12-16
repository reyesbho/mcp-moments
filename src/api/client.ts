import type { Config } from '../config.js';
import type { Category, Pedido, PedidoCreateInput, PedidosResponse, Producto, Resume } from './types.js';

const FIREBASE_SIGN_IN = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword';
// El backend emite una cookie de sesión de 1 hora; renovamos un poco antes.
const SESSION_TTL_MS = 55 * 60 * 1000;

export class ApiError extends Error {
    constructor(message: string, readonly status?: number) {
        super(message);
    }
}

export interface PedidosQuery {
    estatus?: string;
    fechaInicio?: string; // DD-MM-YYYY (formato que espera sm-node)
    fechaFin?: string;
    cliente?: string;
    pageSize?: number;
    cursorFechaCreacion?: string;
}

/**
 * Cliente de sm-node. Inicia sesión con Firebase (email/contraseña), cambia el
 * idToken por la cookie de sesión del backend y la manda como Bearer.
 */
export class SweetMomentsClient {
    private session: { token: string; expiresAt: number } | null = null;
    private productosCache: { data: Producto[]; at: number } | null = null;

    constructor(private readonly config: Config, private readonly fetchImpl: typeof fetch = fetch) {}

    private async login(): Promise<string> {
        const fb = await this.fetchImpl(`${FIREBASE_SIGN_IN}?key=${encodeURIComponent(this.config.firebaseApiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: this.config.email, password: this.config.password, returnSecureToken: true }),
        });
        if (!fb.ok) {
            const body = await fb.json().catch(() => ({})) as { error?: { message?: string } };
            throw new ApiError(`Firebase rechazó el inicio de sesión: ${body.error?.message ?? fb.status}`, fb.status);
        }
        const { idToken } = await fb.json() as { idToken: string };

        const res = await this.fetchImpl(`${this.config.apiBaseUrl}/api/user/auth`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
        });
        if (!res.ok) throw new ApiError(`El backend rechazó el inicio de sesión (${res.status})`, res.status);

        const cookie = res.headers.getSetCookie().find(c => c.startsWith('access_token='));
        const token = cookie?.split(';')[0].slice('access_token='.length);
        if (!token) throw new ApiError('El backend no devolvió la cookie de sesión');

        this.session = { token, expiresAt: Date.now() + SESSION_TTL_MS };
        return token;
    }

    private async token(): Promise<string> {
        if (this.session && Date.now() < this.session.expiresAt) return this.session.token;
        return this.login();
    }

    private async request<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
        const res = await this.fetchImpl(`${this.config.apiBaseUrl}/api${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${await this.token()}`,
                ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });

        if (res.status === 401 && retry) {
            this.session = null; // sesión vencida o revocada: reintenta una vez con sesión nueva
            return this.request<T>(method, path, body, false);
        }
        if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new ApiError(`${method} ${path} → ${res.status} ${text.slice(0, 500)}`, res.status);
        }
        return res.json() as Promise<T>;
    }

    getPedidos(q: PedidosQuery = {}): Promise<PedidosResponse> {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') params.set(k, String(v));
        const qs = params.toString();
        return this.request('GET', `/pedidos${qs ? `?${qs}` : ''}`);
    }

    getPedido(id: string): Promise<Pedido> {
        return this.request('GET', `/pedidos/${encodeURIComponent(id)}`);
    }

    getResume(fechaInicio?: string, fechaFin?: string): Promise<Resume> {
        const params = new URLSearchParams();
        if (fechaInicio) params.set('fechaInicio', fechaInicio);
        if (fechaFin) params.set('fechaFin', fechaFin);
        const qs = params.toString();
        return this.request('GET', `/pedidos/resume${qs ? `?${qs}` : ''}`);
    }

    createPedido(pedido: PedidoCreateInput): Promise<Pedido> {
        return this.request('POST', '/pedidos', pedido);
    }

    updatePedido(id: string, cambios: Partial<PedidoCreateInput>): Promise<Pedido> {
        return this.request('PATCH', `/pedidos/${encodeURIComponent(id)}`, cambios);
    }

    /** Catálogo con caché de 5 minutos (cambia poco y se consulta en cada pedido). */
    async getProductos(force = false): Promise<Producto[]> {
        if (!force && this.productosCache && Date.now() - this.productosCache.at < 5 * 60 * 1000) {
            return this.productosCache.data;
        }
        const data = await this.request<Producto[]>('GET', '/productos');
        this.productosCache = { data, at: Date.now() };
        return data;
    }

    getCategorias(): Promise<Category[]> {
        return this.request('GET', '/categories');
    }
}
