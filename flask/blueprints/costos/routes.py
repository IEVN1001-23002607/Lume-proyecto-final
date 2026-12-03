
from datetime import date
from decimal import Decimal, InvalidOperation

from flask import Blueprint, jsonify, request

from database import mysql
from utils import respuesta_error, serializar


costos_bp = Blueprint(
    "costos",
    __name__,
    url_prefix="/api/costos"
)


# ==========================================
# 1. CONSULTAR COSTOS Y PRECIOS
# ==========================================

@costos_bp.get("/produccion")
def consultar_costos():
    cur = mysql.connection.cursor()

    try:
        cur.execute("""
            SELECT
                c.id,
                c.id AS idcosto_produccion,
                c.producto_id,
                p.nombre AS producto,
                p.presentacion,

                c.costo_materiales,
                c.costo_empaque,
                c.mano_obra,
                c.gastos_indirectos,

                (
                    COALESCE(c.costo_materiales, 0) +
                    COALESCE(c.costo_empaque, 0) +
                    COALESCE(c.mano_obra, 0) +
                    COALESCE(c.gastos_indirectos, 0)
                ) AS costo_total,

                c.precio_venta,

                (
                    COALESCE(c.precio_venta, 0) -
                    (
                        COALESCE(c.costo_materiales, 0) +
                        COALESCE(c.costo_empaque, 0) +
                        COALESCE(c.mano_obra, 0) +
                        COALESCE(c.gastos_indirectos, 0)
                    )
                ) AS utilidad_estimada,

                CASE
                    WHEN c.precio_venta > 0 THEN
                        ROUND(
                            (
                                (
                                    c.precio_venta -
                                    (
                                        COALESCE(c.costo_materiales, 0) +
                                        COALESCE(c.costo_empaque, 0) +
                                        COALESCE(c.mano_obra, 0) +
                                        COALESCE(c.gastos_indirectos, 0)
                                    )
                                ) / c.precio_venta
                            ) * 100,
                            2
                        )
                    ELSE 0
                END AS margen_estimado,

                c.fecha_actualizacion

            FROM costos_produccion c

            INNER JOIN productos p
                ON p.id = c.producto_id

            ORDER BY p.nombre
        """)

        costos = cur.fetchall()

        return jsonify({
            "exito": True,
            "costos": serializar(costos)
        }), 200

    finally:
        cur.close()


# ==========================================
# 2. CONSULTAR GASTOS
# ==========================================

@costos_bp.get("/gastos")
def listar_gastos():
    cur = mysql.connection.cursor()

    try:
        cur.execute("""
            SELECT
                g.*,
                g.id AS idgasto,
                g.rubro AS categoria,
                g.descripcion AS concepto,
                g.fecha_gasto AS fecha

            FROM gastos_operativos g

            ORDER BY g.fecha_gasto DESC, g.id DESC
        """)

        gastos = cur.fetchall()

        return jsonify({
            "exito": True,
            "gastos": serializar(gastos)
        }), 200

    finally:
        cur.close()


# ==========================================
# 3. REGISTRAR GASTO
# ==========================================

@costos_bp.post("/gastos")
def registrar_gasto():
    datos = request.get_json(silent=True) or {}

    rubro = str(
        datos.get("rubro") or
        datos.get("categoria") or ""
    ).strip()

    descripcion = str(
        datos.get("descripcion") or
        datos.get("concepto") or ""
    ).strip()

    fecha = (
        datos.get("fecha_gasto") or
        datos.get("fecha") or
        date.today().isoformat()
    )

    try:
        monto = Decimal(str(datos.get("monto")))

        if not monto.is_finite() or monto <= 0:
            raise ValueError(
                "El monto debe ser mayor que cero"
            )

        if monto != monto.quantize(Decimal("0.01")):
            raise ValueError(
                "El monto debe tener máximo dos decimales"
            )

        if monto > Decimal("99999999.99"):
            raise ValueError(
                "El monto supera el máximo permitido"
            )

        date.fromisoformat(str(fecha))

        usuario_id = int(datos.get("usuario_id") or 0)

        if usuario_id <= 0:
            raise ValueError(
                "Selecciona un usuario responsable"
            )

        if not rubro:
            raise ValueError(
                "La categoría del gasto es obligatoria"
            )

        if not descripcion:
            raise ValueError(
                "La descripción del gasto es obligatoria"
            )

    except (InvalidOperation, ValueError, TypeError) as error:
        return respuesta_error(
            str(error) or "Datos del gasto inválidos",
            400
        )

    cur = mysql.connection.cursor()

    try:
        # Verificar que el responsable exista
        cur.execute("""
            SELECT id
            FROM usuarios
            WHERE id = %s
        """, (usuario_id,))

        usuario = cur.fetchone()

        if not usuario:
            return respuesta_error(
                "El usuario responsable no existe",
                404
            )

        # Registrar el gasto
        cur.execute("""
            INSERT INTO gastos_operativos (
                rubro,
                monto,
                fecha_gasto,
                descripcion,
                usuario_id
            )
            VALUES (%s, %s, %s, %s, %s)
        """, (
            rubro,
            str(monto),
            fecha,
            descripcion,
            usuario_id
        ))

        nuevo_id = cur.lastrowid

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Gasto registrado correctamente",
            "idgasto": nuevo_id
        }), 201

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cur.close()


# ==========================================
# 4. CONSULTAR PRESUPUESTOS
# ==========================================

@costos_bp.get("/presupuestos")
def listar_presupuestos():
    return jsonify({
        "exito": True,
        "presupuestos": [],
        "mensaje": (
            "La base actual no contiene "
            "un módulo de presupuestos."
        )
    }), 200


# ==========================================
# 5. CONSULTAR INVERSIONES
# ==========================================

@costos_bp.get("/inversiones")
def listar_inversiones():
    cur = mysql.connection.cursor()

    try:
        cur.execute("""
            SELECT
                i.*,
                i.id AS idinversion

            FROM inversiones_capital i

            ORDER BY i.fecha DESC, i.id DESC
        """)

        inversiones = cur.fetchall()

        return jsonify({
            "exito": True,
            "inversiones": serializar(inversiones)
        }), 200

    finally:
        cur.close()



# ==========================================
# 6. REGISTRAR INVERSIÓN
# POST /api/costos/inversiones
# ==========================================

@costos_bp.post("/inversiones")
def registrar_inversion():
    datos = request.get_json(silent=True) or {}

    concepto = str(
        datos.get("concepto") or ""
    ).strip()

    categoria = str(
        datos.get("categoria") or ""
    ).strip()

    descripcion = str(
        datos.get("descripcion") or ""
    ).strip()

    fecha = datos.get("fecha") or date.today().isoformat()

    try:
        if not concepto:
            raise ValueError(
                "El concepto de la inversión es obligatorio"
            )

        if len(concepto) > 150:
            raise ValueError(
                "El concepto no puede superar 150 caracteres"
            )

        if not categoria:
            raise ValueError(
                "Selecciona una categoría de inversión"
            )

        monto = Decimal(str(datos.get("monto")))

        if not monto.is_finite() or monto <= 0:
            raise ValueError(
                "El monto debe ser mayor que cero"
            )

        if monto != monto.quantize(Decimal("0.01")):
            raise ValueError(
                "El monto debe tener máximo dos decimales"
            )

        if monto > Decimal("9999999999.99"):
            raise ValueError(
                "El monto supera el máximo permitido"
            )

        fecha = date.fromisoformat(str(fecha)).isoformat()

    except (InvalidOperation, ValueError, TypeError) as error:
        return respuesta_error(
            str(error) or "Datos de inversión inválidos",
            400
        )

    notas = f"Categoría: {categoria}"

    if descripcion:
        notas += f"\nDescripción: {descripcion}"

    cur = mysql.connection.cursor()

    try:
        cur.execute("""
            INSERT INTO inversiones_capital (
                concepto,
                monto,
                fecha,
                notas
            )
            VALUES (%s, %s, %s, %s)
        """, (
            concepto,
            str(monto),
            fecha,
            notas
        ))

        nuevo_id = cur.lastrowid

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Inversión registrada correctamente",
            "idinversion": nuevo_id
        }), 201

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cur.close()
