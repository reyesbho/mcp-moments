
export interface ProductoPedidoRequest {
  producto: string;
  cantidad: number;
  precio: number;
  tamaño: string;
  caracteristicas?: string[];
}

export interface ProductoRequest {
  precio: number;
  producto: {
    id: string;
    imagen: string;
    descripcion: string;
  };
  id: string;
  caracteristicas: string[];
  size: {
    descripcion: string;
    id: string;
  };
  cantidad: number;
}

export interface PedidoRequest {
  total: number;
  lugarEntrega: string;
  productos: ProductoRequest[];
  cliente: string;
  fechaEntrega: {
    seconds: number;
    nanoseconds: number;
  };
  registradoPor: string;
}

export interface AuthResponse {
  success: boolean;
  token?: string;
  message?: string;
}


export interface PedidosRequest {
    fechaInicio?: string;
    fechaFin?: string;
    estatus?: string;
}