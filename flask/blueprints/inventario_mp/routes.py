
from flask import Blueprint, jsonify, request
from database import mysql
from utils import respuesta_error, numero_decimal, serializar

inventario_mp_bp = Blueprint(
    "inventario_mp",
    __name__,
    url_prefix="/api/inventario-mp"
)

UNIDADES = {
    "g": ("g", 1),
    "kg": ("g", 1000),
    "ml": ("ml", 1),
    "L": ("ml", 1000),
    "pza": ("pza", 1)
}

CATEGORIAS = (
    "Cera", "Esencia", "Mecha",
    "Recipiente", "Empaque", "Etiqueta", "Otro"
)


def obtener_datos_material(datos):
    nombre = str(datos.get("nombre") or "").strip()
    categoria = str(datos.get("categoria") or "").strip()
    unidad = str(
        datos.get("unidad_medida") or
        datos.get("unidad") or ""
    ).strip()

    if not nombre:
        raise ValueError("El nombre es obligatorio")

    if categoria not in CATEGORIAS:
        raise ValueError("Categoría inválida")

    if unidad not in UNIDADES:
        raise ValueError("Unidad de medida inválida")

    minimo = numero_decimal(
        datos.get("stock_minimo", 0),
        "Stock mínimo"
    )

    if minimo < 0:
        raise ValueError(
            "El stock mínimo no puede ser negativo"
        )

    unidad_base, factor = UNIDADES[unidad]

    return {
        "nombre": nombre,
        "categoria": categoria,
        "unidad_medida": unidad,
        "unidad_base": unidad_base,
        "factor_a_base": factor,
        "stock_minimo": minimo
    }


# =====================================
# LISTAR MATERIALES
# =====================================

@inventario_mp_bp.get("/materiales")
def listar_materiales():
    cursor = mysql.connection.cursor()

    try:
        cursor.execute("""
            SELECT
                id,
                id AS idmaterial,
                nombre,
                categoria,
                unidad_medida,
                unidad_medida AS unidad,
                unidad_medida AS abreviatura,
                unidad_base,
                factor_a_base,
                existencia,
                existencia AS stock_actual,
                stock_minimo,
                costo_unitario_promedio,
                estado,
                fecha_actualizacion
            FROM materiales
            ORDER BY nombre ASC
        """)

        return jsonify({
            "exito": True,
            "materiales": serializar(
                cursor.fetchall()
            )
        }), 200

    finally:
        cursor.close()


# =====================================
# LISTAR UNIDADES DISPONIBLES
# =====================================

@inventario_mp_bp.get("/unidades")
def listar_unidades():
    unidades = [
        {
            "idunidad": unidad,
            "nombre": unidad,
            "abreviatura": unidad,
            "unidad_base": base,
            "factor_a_base": factor
        }
        for unidad, (base, factor) in UNIDADES.items()
    ]

    return jsonify({
        "exito": True,
        "unidades": unidades
    }), 200


# =====================================
# REGISTRAR MATERIAL
# =====================================

@inventario_mp_bp.post("/materiales")
def crear_material():
    datos = request.get_json(silent=True) or {}

    try:
        material = obtener_datos_material(datos)
    except (ValueError, TypeError) as error:
        return respuesta_error(str(error), 400)

    cursor = mysql.connection.cursor()

    try:
        cursor.execute("""
            INSERT INTO materiales (
                nombre,
                categoria,
                unidad_medida,
                unidad_base,
                factor_a_base,
                existencia,
                stock_minimo,
                costo_unitario_promedio,
                estado
            )
            VALUES (
                %s, %s, %s, %s, %s,
                0, %s, 0, 'Agotado'
            )
        """, (
            material["nombre"],
            material["categoria"],
            material["unidad_medida"],
            material["unidad_base"],
            material["factor_a_base"],
            material["stock_minimo"]
        ))

        nuevo_id = cursor.lastrowid
        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Material registrado correctamente",
            "idmaterial": nuevo_id,
            "id": nuevo_id
        }), 201

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cursor.close()


# =====================================
# EDITAR MATERIAL
# =====================================

@inventario_mp_bp.put("/materiales/<int:idmaterial>")
def editar_material(idmaterial):
    datos = request.get_json(silent=True) or {}
    cursor = mysql.connection.cursor()

    try:
        cursor.execute("""
            SELECT *
            FROM materiales
            WHERE id = %s
        """, (idmaterial,))

        actual = cursor.fetchone()

        if not actual:
            return respuesta_error(
                "Material no encontrado", 404
            )

        nuevos_datos = {
            "nombre": datos.get(
                "nombre", actual["nombre"]
            ),
            "categoria": datos.get(
                "categoria", actual["categoria"]
            ),
            "unidad_medida": datos.get(
                "unidad_medida",
                actual["unidad_medida"]
            ),
            "stock_minimo": datos.get(
                "stock_minimo",
                actual["stock_minimo"]
            )
        }

        material = obtener_datos_material(nuevos_datos)

        # No permitir cambios de unidad cuando
        # ya existe inventario registrado.
        if (
            material["unidad_medida"] !=
            actual["unidad_medida"]
            and actual["existencia"] != 0
        ):
            return respuesta_error(
                "No se puede cambiar la unidad "
                "de un material con existencias",
                409
            )

        existencia = actual["existencia"]

        if existencia <= 0:
            estado = "Agotado"
        elif existencia <= material["stock_minimo"]:
            estado = "Bajo"
        else:
            estado = "Disponible"

        cursor.execute("""
            UPDATE materiales
            SET
                nombre = %s,
                categoria = %s,
                unidad_medida = %s,
                unidad_base = %s,
                factor_a_base = %s,
                stock_minimo = %s,
                estado = %s
            WHERE id = %s
        """, (
            material["nombre"],
            material["categoria"],
            material["unidad_medida"],
            material["unidad_base"],
            material["factor_a_base"],
            material["stock_minimo"],
            estado,
            idmaterial
        ))

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Material actualizado correctamente"
        }), 200

    except (ValueError, TypeError) as error:
        mysql.connection.rollback()
        return respuesta_error(str(error), 400)

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cursor.close()


# =====================================
# MOVIMIENTOS DE MATERIALES
# =====================================

@inventario_mp_bp.get("/movimientos")
def listar_movimientos():
    cursor = mysql.connection.cursor()

    try:
        cursor.execute("""
            SELECT
                mm.*,
                mm.id AS idmovimiento_material,
                mm.material_id AS idmaterial,
                mm.tipo_movimiento AS tipo,
                m.nombre AS material,
                m.unidad_base
            FROM movimientos_materiales mm
            JOIN materiales m
                ON m.id = mm.material_id
            ORDER BY mm.fecha DESC, mm.id DESC
            LIMIT 200
        """)

        return jsonify({
            "exito": True,
            "movimientos": serializar(
                cursor.fetchall()
            )
        }), 200

    finally:
        cursor.close()


# =====================================
# ALERTAS DE STOCK
# =====================================

@inventario_mp_bp.get("/alertas")
def alertas_stock():
    cursor = mysql.connection.cursor()

    try:
        cursor.execute("""
            SELECT
                id,
                id AS idmaterial,
                nombre,
                categoria,
                unidad_base,
                existencia AS stock_actual,
                stock_minimo,
                estado
            FROM materiales
            WHERE existencia <= stock_minimo
            ORDER BY existencia ASC
        """)

        return jsonify({
            "exito": True,
            "alertas": serializar(
                cursor.fetchall()
            )
        }), 200

    finally:
        cursor.close()


# =====================================
# LOTES
# =====================================

@inventario_mp_bp.get("/lotes")
def listar_lotes():
    # La BD actual no contiene una tabla
    # de lotes individuales de materia prima.
    # No inventamos lotes a partir de movimientos.
    return jsonify({
        "exito": True,
        "lotes": [],
        "mensaje": (
            "El esquema actual no registra lotes "
            "individuales de materias primas"
        )
    }), 200
