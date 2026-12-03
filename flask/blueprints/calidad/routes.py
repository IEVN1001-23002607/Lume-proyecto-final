
from decimal import Decimal, InvalidOperation
from flask import Blueprint, jsonify, request

from database import mysql
from utils import respuesta_error, serializar


calidad_bp = Blueprint(
    "calidad",
    __name__,
    url_prefix="/api/calidad"
)


def error(mensaje, codigo=400):
    return respuesta_error(mensaje, codigo)


def campo(datos, *nombres):
    for nombre in nombres:
        valor = datos.get(nombre)
        if valor is not None and valor != "":
            return valor
    return None


def entero(valor, nombre, minimo=0, obligatorio=True):
    if valor is None or valor == "":
        if obligatorio:
            raise ValueError(f"Falta el campo {nombre}")
        return None

    if isinstance(valor, bool):
        raise ValueError(f"{nombre} debe ser un entero")

    try:
        numero = int(valor)
        if str(valor).strip() != str(numero):
            raise ValueError()
    except (ValueError, TypeError):
        raise ValueError(f"{nombre} debe ser un entero")

    if numero < minimo:
        raise ValueError(
            f"{nombre} debe ser mayor o igual a {minimo}"
        )

    return numero


def decimal_no_negativo(valor, nombre):
    try:
        numero = Decimal(str(valor if valor is not None else 0))
        if not numero.is_finite() or numero < 0:
            raise ValueError()
        return numero.quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError(f"{nombre} debe ser un importe válido")


def indicador(valor, nombre):
    if valor is None:
        return 1
    if valor in (1, "1", True):
        return 1
    if valor in (0, "0", False):
        return 0
    raise ValueError(f"{nombre} debe ser 0 o 1")


@calidad_bp.get("/inspecciones")
def listar_inspecciones():
    cur = mysql.connection.cursor()
    try:
        cur.execute("""
            SELECT
                i.*,
                i.id AS idinspeccion,
                i.orden_id AS idlote_produccion,
                o.numero_lote AS codigo_lote,
                o.etapa AS estatus_lote,
                o.cantidad_fabricada,
                p.nombre AS producto
            FROM inspecciones_calidad i
            JOIN ordenes_produccion o
                ON o.id = i.orden_id
            JOIN productos p
                ON p.id = o.producto_id
            ORDER BY i.id DESC
        """)
        return jsonify({
            "exito": True,
            "inspecciones": serializar(cur.fetchall())
        }), 200
    finally:
        cur.close()


@calidad_bp.get("/defectos")
def listar_defectos():
    cur = mysql.connection.cursor()
    try:
        cur.execute("""
            SELECT
                i.id AS iddefecto,
                i.orden_id,
                o.numero_lote AS codigo_lote,
                i.cantidad_rechazada AS cantidad,
                i.motivo_rechazo AS tipo_defecto,
                i.observaciones AS descripcion,
                i.fecha_inspeccion AS fecha
            FROM inspecciones_calidad i
            JOIN ordenes_produccion o
                ON o.id = i.orden_id
            WHERE i.cantidad_rechazada > 0
            ORDER BY i.id DESC
        """)
        return jsonify({
            "exito": True,
            "defectos": serializar(cur.fetchall())
        }), 200
    finally:
        cur.close()


@calidad_bp.get("/empaquetados")
def listar_empaquetados():
    cur = mysql.connection.cursor()
    try:
        cur.execute("""
            SELECT
                e.*,
                e.id AS idempaquetado,
                e.orden_id AS idlote_produccion,
                e.tiempo_empaque_minutos AS tiempo_minutos,
                o.numero_lote AS codigo_lote,
                p.nombre AS producto
            FROM empaquetados e
            JOIN ordenes_produccion o
                ON o.id = e.orden_id
            JOIN productos p
                ON p.id = o.producto_id
            ORDER BY e.id DESC
        """)
        return jsonify({
            "exito": True,
            "empaquetados": serializar(cur.fetchall())
        }), 200
    finally:
        cur.close()


@calidad_bp.post("/inspecciones")
def crear_inspeccion():
    datos = request.get_json(silent=True) or {}

    try:
        orden_id = entero(
            campo(datos, "orden_id", "idlote_produccion"),
            "orden_id", 1
        )
        inspector_id = entero(
            campo(datos, "inspector_id", "responsable_id"),
            "inspector_id", 1
        )
        aprobadas = entero(
            campo(datos, "cantidad_aprobada"),
            "cantidad_aprobada", 0
        )
        rechazadas = entero(
            campo(datos, "cantidad_rechazada") or 0,
            "cantidad_rechazada", 0
        )
        aspecto = indicador(
            datos.get("aspecto_visual"), "aspecto_visual"
        )
        envase = indicador(
            datos.get("seguridad_envase"), "seguridad_envase"
        )
        combustion = indicador(
            datos.get("combustion_correcta"),
            "combustion_correcta"
        )
        motivo = campo(
            datos, "motivo_rechazo", "tipo_defecto"
        )

        if aprobadas + rechazadas == 0:
            raise ValueError(
                "Debes registrar velas inspeccionadas"
            )
        if rechazadas > 0 and not str(motivo or "").strip():
            raise ValueError(
                "Indica el motivo de las velas rechazadas"
            )

    except ValueError as exc:
        return error(str(exc), 400)

    conexion = mysql.connection
    cur = conexion.cursor()

    try:
        cur.execute("""
            SELECT *
            FROM ordenes_produccion
            WHERE id = %s
            FOR UPDATE
        """, (orden_id,))
        orden = cur.fetchone()

        if not orden:
            conexion.rollback()
            return error("Orden de producción no encontrada", 404)

        if orden["etapa"] != "Pendiente de calidad":
            conexion.rollback()
            return error(
                "La orden debe estar en etapa "
                "'Pendiente de calidad'. "
                f"Etapa actual: {orden['etapa']}",
                409
            )

        if aprobadas + rechazadas != orden["cantidad_fabricada"]:
            conexion.rollback()
            return error(
                "Las cantidades aprobadas y rechazadas "
                "deben sumar las velas fabricadas: "
                f"{orden['cantidad_fabricada']}",
                409
            )

        cur.execute("""
            SELECT id FROM usuarios WHERE id = %s
        """, (inspector_id,))
        if not cur.fetchone():
            conexion.rollback()
            return error("El inspector no existe", 404)

        cur.execute("""
            SELECT id FROM inspecciones_calidad
            WHERE orden_id = %s LIMIT 1
        """, (orden_id,))
        if cur.fetchone():
            conexion.rollback()
            return error(
                "Esta orden ya tiene una inspección registrada",
                409
            )

        cur.execute("""
            INSERT INTO inspecciones_calidad (
                orden_id,
                aspecto_visual,
                seguridad_envase,
                combustion_correcta,
                cantidad_aprobada,
                cantidad_rechazada,
                motivo_rechazo,
                observaciones,
                inspector_id
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            orden_id,
            aspecto,
            envase,
            combustion,
            aprobadas,
            rechazadas,
            motivo,
            datos.get("observaciones"),
            inspector_id
        ))

        idinspeccion = cur.lastrowid

        cur.execute("""
            UPDATE ordenes_produccion
            SET cantidad_aprobada = %s,
                cantidad_rechazada = %s
            WHERE id = %s
        """, (aprobadas, rechazadas, orden_id))

        conexion.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Inspección registrada correctamente",
            "idinspeccion": idinspeccion,
            "cantidad_aprobada": aprobadas,
            "cantidad_rechazada": rechazadas
        }), 201

    except Exception:
        conexion.rollback()
        raise
    finally:
        cur.close()


@calidad_bp.post("/inspecciones/<int:idinspeccion>/liberar")
def liberar_calidad(idinspeccion):
    datos = request.get_json(silent=True) or {}

    try:
        responsable_id = entero(
            campo(
                datos,
                "responsable_id",
                "inspector_id",
                "usuario_id"
            ),
            "responsable_id", 1
        )
        tiempo = entero(
            campo(
                datos,
                "tiempo_empaque_minutos",
                "tiempo_minutos"
            ) or 0,
            "tiempo_empaque_minutos", 0
        )
        costo = decimal_no_negativo(
            datos.get("costo_empaque_total", 0),
            "costo_empaque_total"
        )

    except ValueError as exc:
        return error(str(exc), 400)

    conexion = mysql.connection
    cur = conexion.cursor()

    try:
        # Obtener primero la orden de la inspección
        cur.execute("""
            SELECT orden_id
            FROM inspecciones_calidad
            WHERE id = %s
        """, (idinspeccion,))
        referencia = cur.fetchone()

        if not referencia:
            return error("Inspección no encontrada", 404)

        orden_id = referencia["orden_id"]

        # Bloquear la orden para impedir liberaciones duplicadas
        cur.execute("""
            SELECT *
            FROM ordenes_produccion
            WHERE id = %s
            FOR UPDATE
        """, (orden_id,))
        orden = cur.fetchone()

        if not orden:
            conexion.rollback()
            return error("Orden no encontrada", 404)

        if orden["etapa"] != "Pendiente de calidad":
            conexion.rollback()
            return error(
                "La orden ya no está pendiente de calidad",
                409
            )

        cur.execute("""
            SELECT *
            FROM inspecciones_calidad
            WHERE id = %s AND orden_id = %s
        """, (idinspeccion, orden_id))
        inspeccion = cur.fetchone()

        aprobadas = inspeccion["cantidad_aprobada"]
        rechazadas = inspeccion["cantidad_rechazada"]

        # No es necesario reenviar las cantidades desde Angular.
        # Si Angular las envía, se comprueba su consistencia.
        cantidad_enviada = campo(
            datos, "cantidad_empaquetada"
        )
        if cantidad_enviada is None:
            empaquetadas = aprobadas
        else:
            try:
                empaquetadas = entero(
                    cantidad_enviada,
                    "cantidad_empaquetada", 0
                )
            except ValueError as exc:
                conexion.rollback()
                return error(str(exc), 400)

        if empaquetadas != aprobadas:
            conexion.rollback()
            return error(
                "La cantidad empaquetada debe coincidir "
                f"con las {aprobadas} velas aprobadas",
                409
            )

        cur.execute("""
            SELECT id FROM usuarios WHERE id = %s
        """, (responsable_id,))
        if not cur.fetchone():
            conexion.rollback()
            return error("El responsable no existe", 404)

        cur.execute("""
            SELECT id
            FROM empaquetados
            WHERE orden_id = %s LIMIT 1
        """, (orden_id,))
        if cur.fetchone():
            conexion.rollback()
            return error(
                "Esta orden ya fue empaquetada y liberada",
                409
            )

        cur.execute("""
            INSERT INTO empaquetados (
                orden_id,
                cantidad_empaquetada,
                tiempo_empaque_minutos,
                costo_empaque_total,
                liberado_a_inventario,
                responsable_id
            )
            VALUES (%s, %s, %s, %s, 0, %s)
        """, (
            orden_id,
            empaquetadas,
            tiempo,
            str(costo),
            responsable_id
        ))
        idempaquetado = cur.lastrowid

        if empaquetadas > 0:
            cur.execute("""
                SELECT *
                FROM inventario_terminado
                WHERE producto_id = %s
                FOR UPDATE
            """, (orden["producto_id"],))
            inventario = cur.fetchone()

            if inventario:
                fisica = (
                    inventario["cantidad_fisica"] + empaquetadas
                )
                reservada = inventario["cantidad_reservada"]

                cur.execute("""
                    UPDATE inventario_terminado
                    SET cantidad_fisica = %s
                    WHERE id = %s
                """, (fisica, inventario["id"]))
            else:
                fisica = empaquetadas
                reservada = 0

                cur.execute("""
                    INSERT INTO inventario_terminado (
                        producto_id,
                        cantidad_fisica,
                        cantidad_reservada
                    )
                    VALUES (%s, %s, 0)
                """, (orden["producto_id"], fisica))

            cur.execute("""
                INSERT INTO movimientos_inventario_terminado (
                    producto_id,
                    tipo_movimiento,
                    cantidad,
                    cantidad_fisica_posterior,
                    cantidad_reservada_posterior,
                    referencia_id,
                    motivo,
                    usuario_id
                )
                VALUES (
                    %s, 'Entrada por producción',
                    %s, %s, %s, %s, %s, %s
                )
            """, (
                orden["producto_id"],
                empaquetadas,
                fisica,
                reservada,
                orden_id,
                "Liberación de calidad y empaquetado",
                responsable_id
            ))

        cur.execute("""
            UPDATE empaquetados
            SET liberado_a_inventario = 1
            WHERE id = %s
        """, (idempaquetado,))

        cur.execute("""
            UPDATE ordenes_produccion
            SET cantidad_empaquetada = %s,
                etapa = 'Terminada',
                fecha_terminacion = NOW()
            WHERE id = %s
        """, (empaquetadas, orden_id))

        conexion.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Calidad y empaquetado finalizados",
            "idinspeccion": idinspeccion,
            "idempaquetado": idempaquetado,
            "cantidad_aprobada": aprobadas,
            "cantidad_rechazada": rechazadas,
            "cantidad_liberada": empaquetadas,
            "etapa": "Terminada"
        }), 200

    except Exception:
        conexion.rollback()
        raise
    finally:
        cur.close()
