from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from flask import Blueprint, jsonify, request
from database import mysql
from utils import respuesta_error, serializar

compras_bp = Blueprint('compras', __name__, url_prefix='/api/compras')


def decimal_valor(valor, campo, decimales='0.001'):
    try:
        numero = Decimal(str(valor))
        if not numero.is_finite() or numero < 0:
            raise ValueError()
        if numero != numero.quantize(Decimal(decimales)):
            raise ValueError()
        return numero
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError(f'{campo} debe ser un número no negativo con precisión válida')


def usuario_valido(cursor, usuario_id):
    cursor.execute('SELECT id FROM usuarios WHERE id=%s AND estado=%s', (usuario_id, 'Activo'))
    return cursor.fetchone() is not None


@compras_bp.get('')
@compras_bp.get('/')
def listar_compras():
    cursor = mysql.connection.cursor()
    try:
        cursor.execute('''
            SELECT c.*, c.id AS idcompra, c.proveedor_id AS idproveedor,
                   c.costo_envio AS flete, c.estado AS estatus,
                   p.nombre_proveedor AS proveedor
            FROM compras c JOIN proveedores p ON p.id=c.proveedor_id
            ORDER BY c.id DESC
        ''')
        return jsonify(exito=True, compras=serializar(cursor.fetchall()))
    finally:
        cursor.close()


@compras_bp.get('/<int:idcompra>')
def obtener_compra(idcompra):
    cursor = mysql.connection.cursor()
    try:
        cursor.execute('''
            SELECT c.*, c.id AS idcompra, c.proveedor_id AS idproveedor,
                   c.estado AS estatus, p.nombre_proveedor AS proveedor
            FROM compras c JOIN proveedores p ON p.id=c.proveedor_id
            WHERE c.id=%s
        ''', (idcompra,))
        compra = cursor.fetchone()
        if not compra:
            return respuesta_error('Compra no encontrada', 404)
        cursor.execute('''
            SELECT d.*, d.id AS iddetalle_compra, d.material_id AS idmaterial,
                   m.nombre AS material
            FROM compra_detalles d JOIN materiales m ON m.id=d.material_id
            WHERE d.compra_id=%s ORDER BY d.id
        ''', (idcompra,))
        return jsonify(exito=True, compra=serializar(compra), detalles=serializar(cursor.fetchall()))
    finally:
        cursor.close()


@compras_bp.post('')
@compras_bp.post('/')
def crear_compra():
    datos = request.get_json(silent=True) or {}
    try:
        proveedor_id = int(datos.get('proveedor_id', datos.get('idproveedor')))
        usuario_id = int(datos['usuario_id'])
        fecha_compra = str(datos.get('fecha_compra') or date.today().isoformat())
        date.fromisoformat(fecha_compra)
        envio = decimal_valor(datos.get('costo_envio', datos.get('flete', 0)), 'Costo de envío', '0.01')
        observaciones = datos.get('observaciones')
        detalles = datos.get('detalles')
        if proveedor_id <= 0 or usuario_id <= 0 or not isinstance(detalles, list) or not detalles:
            raise ValueError('Indica proveedor, usuario y al menos un material')
        if envio > Decimal('99999999.99'):
            raise ValueError('Costo de envío demasiado alto')
        items = []
        for d in detalles:
            material_id = int(d.get('material_id', d.get('idmaterial')))
            cantidad = decimal_valor(d['cantidad'], 'Cantidad')
            precio = decimal_valor(d['precio_unitario'], 'Precio unitario', '0.01')
            unidad = str(d.get('unidad') or '').strip()
            if material_id <= 0 or cantidad <= 0 or precio <= 0:
                raise ValueError('Material, cantidad y precio deben ser positivos')
            if cantidad > Decimal('9999999.999') or precio > Decimal('99999999.99'):
                raise ValueError('Cantidad o precio fuera de rango')
            items.append((material_id, cantidad, precio, unidad))
    except (ValueError, TypeError, KeyError) as error:
        return respuesta_error(str(error), 400)

    cursor = mysql.connection.cursor()
    try:
        cursor.execute('SELECT id FROM proveedores WHERE id=%s AND estado=%s', (proveedor_id, 'Activo'))
        if not cursor.fetchone():
            return respuesta_error('Proveedor inexistente o inactivo', 400)
        if not usuario_valido(cursor, usuario_id):
            return respuesta_error('Usuario inexistente o inactivo', 400)
        procesados = []
        subtotal = Decimal('0')
        for material_id, cantidad, precio, unidad in items:
            cursor.execute('''
                SELECT id, unidad_medida, unidad_base, factor_a_base
                FROM materiales WHERE id=%s
            ''', (material_id,))
            material = cursor.fetchone()
            if not material:
                return respuesta_error(f'Material {material_id} no existe', 400)
            unidad = unidad or material['unidad_medida']
            conversiones = {'g': ('g', Decimal('1')), 'kg': ('g', Decimal('1000')),
                            'ml': ('ml', Decimal('1')), 'L': ('ml', Decimal('1000')),
                            'pza': ('pza', Decimal('1'))}
            if unidad not in conversiones or conversiones[unidad][0] != material['unidad_base']:
                return respuesta_error(f'Unidad incompatible para material {material_id}', 400)
            cantidad_base = cantidad * conversiones[unidad][1]
            if cantidad_base > Decimal('999999999.999'):
                return respuesta_error('Cantidad en unidad base fuera de rango', 400)
            importe = (cantidad * precio).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
            if importe > Decimal('99999999.99'):
                return respuesta_error('Subtotal de material fuera de rango', 400)
            subtotal += importe
            procesados.append((material_id, cantidad, unidad, cantidad_base, precio, importe))
        total = subtotal + envio
        if total > Decimal('99999999.99'):
            return respuesta_error('Total fuera de rango', 400)
        # Folio provisional único; se reemplaza por folio legible usando el ID autogenerado.
        from uuid import uuid4
        folio_temporal = 'TMP-' + uuid4().hex[:24]
        cursor.execute('''
            INSERT INTO compras
            (folio, proveedor_id, fecha_compra, costo_envio, subtotal, total,
             estado, observaciones, usuario_id)
            VALUES (%s,%s,%s,%s,%s,%s,'Pendiente de recepción',%s,%s)
        ''', (folio_temporal, proveedor_id, fecha_compra, envio, subtotal, total,
              observaciones, usuario_id))
        idcompra = cursor.lastrowid
        folio = f'COM-{idcompra:06d}'
        cursor.execute('UPDATE compras SET folio=%s WHERE id=%s', (folio, idcompra))
        for material_id, cantidad, unidad, cantidad_base, precio, importe in procesados:
            cursor.execute('''
                INSERT INTO compra_detalles
                (compra_id, material_id, cantidad, unidad, cantidad_en_base,
                 precio_unitario, subtotal)
                VALUES (%s,%s,%s,%s,%s,%s,%s)
            ''', (idcompra, material_id, cantidad, unidad, cantidad_base, precio, importe))
        mysql.connection.commit()
        return jsonify(exito=True, mensaje='Compra registrada; pendiente de recepción',
                       idcompra=idcompra, id=idcompra, folio=folio), 201
    except Exception:
        mysql.connection.rollback()
        raise
    finally:
        cursor.close()


@compras_bp.patch('/<int:idcompra>/enviar')
def enviar_compra(idcompra):
    # El esquema no tiene estado 'Enviada'. Evitar escribir un valor ENUM inválido.
    return respuesta_error('Esta base de datos no maneja el estado Enviada; la compra ya queda pendiente de recepción', 409)


@compras_bp.get('/<int:idcompra>/recepciones')
def consultar_recepciones(idcompra):
    cursor = mysql.connection.cursor()
    try:
        cursor.execute('''
            SELECT r.*, r.id AS idrecepcion
            FROM recepciones r WHERE r.compra_id=%s ORDER BY r.id DESC
        ''', (idcompra,))
        return jsonify(exito=True, recepciones=serializar(cursor.fetchall()))
    finally:
        cursor.close()


@compras_bp.post('/<int:idcompra>/recepciones/confirmar')
def confirmar_recepcion(idcompra):
    datos = request.get_json(silent=True) or {}
    try:
        usuario_id = int(datos['usuario_id'])
        if usuario_id <= 0:
            raise ValueError('Usuario inválido')
    except (ValueError, TypeError, KeyError) as error:
        return respuesta_error(f'Indica un usuario_id válido: {error}', 400)

    cursor = mysql.connection.cursor()
    try:
        cursor.execute('SELECT id, estado FROM compras WHERE id=%s FOR UPDATE', (idcompra,))
        compra = cursor.fetchone()
        if not compra:
            mysql.connection.rollback()
            return respuesta_error('Compra no encontrada', 404)
        if compra['estado'] != 'Pendiente de recepción':
            mysql.connection.rollback()
            return respuesta_error('La compra ya fue recibida o cancelada', 409)
        if not usuario_valido(cursor, usuario_id):
            mysql.connection.rollback()
            return respuesta_error('Usuario inexistente o inactivo', 400)
        cursor.execute('''
            SELECT material_id, SUM(cantidad_en_base) AS cantidad_base,
                   SUM(subtotal) AS costo_total
            FROM compra_detalles WHERE compra_id=%s
            GROUP BY material_id ORDER BY material_id
        ''', (idcompra,))
        detalles = cursor.fetchall()
        if not detalles:
            mysql.connection.rollback()
            return respuesta_error('La compra no contiene materiales', 409)
        # Recepción completa: la BD no registra cantidades recibidas por línea.
        cursor.execute('''
            INSERT INTO recepciones (compra_id, usuario_id, observaciones)
            VALUES (%s,%s,%s)
        ''', (idcompra, usuario_id, datos.get('observaciones')))
        idrecepcion = cursor.lastrowid
        movimientos = []
        for d in detalles:
            cursor.execute('''
                SELECT id, existencia, stock_minimo, costo_unitario_promedio
                FROM materiales WHERE id=%s FOR UPDATE
            ''', (d['material_id'],))
            m = cursor.fetchone()
            if not m:
                raise ValueError(f'Material {d["material_id"]} no encontrado')
            anterior = Decimal(str(m['existencia']))
            entrada = Decimal(str(d['cantidad_base']))
            posterior = anterior + entrada
            if posterior > Decimal('999999999.999'):
                raise ValueError('La existencia supera el máximo permitido')
            costo_previo = Decimal(str(m['costo_unitario_promedio']))
            costo_compra = Decimal(str(d['costo_total']))
            nuevo_costo = ((anterior * costo_previo + costo_compra) / posterior).quantize(
                Decimal('0.0001'), rounding=ROUND_HALF_UP)
            if nuevo_costo > Decimal('999999.9999'):
                raise ValueError('Costo promedio fuera de rango')
            minimo = Decimal(str(m['stock_minimo']))
            estado = 'Agotado' if posterior <= 0 else ('Bajo' if posterior <= minimo else 'Disponible')
            cursor.execute('''
                UPDATE materiales
                SET existencia=%s, costo_unitario_promedio=%s, estado=%s
                WHERE id=%s
            ''', (posterior, nuevo_costo, estado, m['id']))
            cursor.execute('''
                INSERT INTO movimientos_materiales
                (material_id, tipo_movimiento, cantidad, existencia_anterior,
                 existencia_posterior, referencia_id, motivo, usuario_id)
                VALUES (%s,'Entrada por compra',%s,%s,%s,%s,%s,%s)
            ''', (m['id'], entrada, anterior, posterior, idrecepcion,
                  f'Recepción de compra {idcompra}', usuario_id))
            movimientos.append({'idmaterial': m['id'], 'cantidad_base': str(entrada),
                                'existencia_posterior': str(posterior)})
        cursor.execute("UPDATE compras SET estado='Recibida' WHERE id=%s", (idcompra,))
        mysql.connection.commit()
        return jsonify(exito=True, mensaje='Recepción confirmada e inventario actualizado',
                       idrecepcion=idrecepcion, estatus_compra='Recibida',
                       movimientos=movimientos), 201
    except Exception:
        mysql.connection.rollback()
        raise
    finally:
        cursor.close()
