import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Producto } from '../src/api/types.ts';
import {
    buildProductoPedido, DomainError, estatusPagoPara, findProducto, isoDateToApi, parseFechaEntrega, toTimestamp, totalDe,
} from '../src/domain.ts';

const catalogo: Producto[] = [
    { id: 'p1', name: 'Pastel de Chocolate', category: 'Pasteles', estatus: true, sizes: [{ size: 'Chica', price: 250 }, { size: 'Grande', price: 450 }] },
    { id: 'p2', name: 'Pay de Limón', category: 'Pays', estatus: true, sizes: [{ size: 'Por defecto', price: 180 }] },
    { id: 'p3', name: 'Pastel de Zanahoria', category: 'Pasteles', estatus: false, sizes: [{ size: 'Chica', price: 300 }] },
    { id: 'p4', name: 'Galletas', category: 'Galletas', estatus: true, sizes: [{ size: 'Mini', price: 10 }, { size: 'Por defecto', price: 20 }] },
];

describe('fechas', () => {
    it('convierte ISO al formato de filtros del backend', () => {
        assert.equal(isoDateToApi('2026-12-05'), '05-12-2026');
        assert.throws(() => isoDateToApi('05/12/2026'), DomainError);
    });

    it('interpreta la fecha de entrega en hora local, 12:00 por defecto', () => {
        const d = parseFechaEntrega('2026-12-20T15:30');
        assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()], [2026, 11, 20, 15, 30]);
        assert.equal(parseFechaEntrega('2026-12-20').getHours(), 12);
        assert.throws(() => parseFechaEntrega('2026-02-30T10:00'), DomainError);
    });

    it('genera timestamps de Firestore', () => {
        assert.deepEqual(toTimestamp(new Date(1_700_000_000_250)), { seconds: 1_700_000_000, nanoseconds: 250_000_000 });
    });
});

describe('productos', () => {
    it('encuentra por id, nombre exacto sin acentos o nombre parcial único', () => {
        assert.equal(findProducto(catalogo, 'p2').id, 'p2');
        assert.equal(findProducto(catalogo, 'pay de limon').id, 'p2');
        assert.equal(findProducto(catalogo, 'chocolate').id, 'p1');
    });

    it('rechaza nombres ambiguos o inexistentes con mensaje útil', () => {
        assert.throws(() => findProducto(catalogo, 'pastel'), /ambiguo/);
        assert.throws(() => findProducto(catalogo, 'brownie'), /No existe/);
    });

    it('arma el renglón con precio del tamaño y subtotal', () => {
        const item = buildProductoPedido(catalogo, { producto: 'chocolate', tamano: 'grande', cantidad: 2, caracteristicas: ' feliz cumple ' });
        assert.equal(item.size.price, 450);
        assert.equal(item.subtotal, 900);
        assert.equal(item.caracteristicas, 'feliz cumple');
        assert.equal(item.producto.id, 'p1');
    });

    it('elige tamaño automáticamente si hay uno solo o "Por defecto"', () => {
        assert.equal(buildProductoPedido(catalogo, { producto: 'p2', cantidad: 1 }).size.size, 'Por defecto');
        assert.equal(buildProductoPedido(catalogo, { producto: 'galletas', cantidad: 3 }).subtotal, 60);
    });

    it('exige tamaño cuando hay varios sin "Por defecto"', () => {
        assert.throws(() => buildProductoPedido(catalogo, { producto: 'p1', cantidad: 1 }), /Indica el tamaño/);
        assert.throws(() => buildProductoPedido(catalogo, { producto: 'p1', tamano: 'Familiar', cantidad: 1 }), /no tiene tamaño/);
    });

    it('rechaza productos inactivos y cantidades inválidas', () => {
        assert.throws(() => buildProductoPedido(catalogo, { producto: 'p3', cantidad: 1 }), /inactivo/);
        assert.throws(() => buildProductoPedido(catalogo, { producto: 'p2', cantidad: 0 }), /cantidad/);
    });

    it('genera ids distintos por renglón', () => {
        const a = buildProductoPedido(catalogo, { producto: 'p2', cantidad: 1 });
        const b = buildProductoPedido(catalogo, { producto: 'p2', cantidad: 1 });
        assert.notEqual(a.id, b.id);
        assert.equal(totalDe([a, b]), 360);
    });
});

describe('pagos', () => {
    const ts = { seconds: 0, nanoseconds: 0 };
    it('calcula el estatus de pago según los abonos', () => {
        assert.equal(estatusPagoPara(500, []), 'PENDIENTE');
        assert.equal(estatusPagoPara(500, [{ monto: 200, fecha: ts }]), 'ABONADO');
        assert.equal(estatusPagoPara(500, [{ monto: 200, fecha: ts }, { monto: 300, fecha: ts }]), 'PAGADO');
    });
});
