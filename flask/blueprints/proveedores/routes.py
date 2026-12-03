
from flask import Blueprint, jsonify, request

from database import mysql
from utils import respuesta_error, serializar


# ==========================================
# BLUEPRINT PROVEEDORES
# ==========================================

proveedores_bp = Blueprint(
    "proveedores",
    __name__,
    url_prefix="/api/proveedores"
)


# ==========================================
# FUNCIONES AUXILIARES
# ==========================================

def datos_proveedor(datos):
    """
    Normaliza los datos recibidos desde Angular.
    """

    return {
        "nombre": str(
            datos.get("nombre")
            or datos.get("nombre_proveedor")
            or ""
        ).strip(),

        "contacto": str(
            datos.get("contacto")
            or datos.get("persona_contacto")
            or ""
        ).strip(),

        "telefono": str(
            datos.get("telefono") or ""
        ).strip(),

        "correo": str(
            datos.get("correo") or ""
        ).strip(),

        "direccion": str(
            datos.get("direccion") or ""
        ).strip(),

        "materiales_suministra": str(
            datos.get("materiales_suministra") or ""
        ).strip(),

        "precio_referencia": str(
            datos.get("precio_referencia") or ""
        ).strip()
    }


def validar_proveedor(datos):
    """
    Valida los campos obligatorios.
    """

    if not datos["nombre"]:
        return "El nombre del proveedor es obligatorio"

    if not datos["telefono"]:
        return "El teléfono es obligatorio"

    if not datos["materiales_suministra"]:
        return "Los materiales suministrados son obligatorios"

    return None


def proveedor_existe(cursor, idproveedor):
    """
    Verifica si existe un proveedor.
    """

    cursor.execute(
        "SELECT id FROM proveedores WHERE id = %s",
        (idproveedor,)
    )

    return cursor.fetchone() is not None


def obtener_datos_actuales(cursor, idproveedor):
    """
    Obtiene los datos actuales para evitar
    perder información durante la edición.
    """

    cursor.execute("""
        SELECT
            id,
            nombre_proveedor,
            persona_contacto,
            telefono,
            correo,
            direccion,
            materiales_suministra,
            precio_referencia,
            estado
        FROM proveedores
        WHERE id = %s
    """, (idproveedor,))

    return cursor.fetchone()


# ==========================================
# 1. LISTAR PROVEEDORES
# ==========================================

@proveedores_bp.get("")
@proveedores_bp.get("/")
def listar_proveedores():

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""
            SELECT
                id AS idproveedor,
                id,
                nombre_proveedor AS nombre,
                nombre_proveedor,
                persona_contacto AS contacto,
                persona_contacto,
                telefono,
                correo,
                direccion,
                materiales_suministra,
                precio_referencia,
                estado AS estatus,
                estado,
                fecha_registro
            FROM proveedores
            ORDER BY id DESC
        """)

        proveedores = cursor.fetchall()

        return jsonify({
            "exito": True,
            "proveedores": serializar(proveedores)
        }), 200

    finally:
        cursor.close()


# ==========================================
# 2. OBTENER PROVEEDOR POR ID
# ==========================================

@proveedores_bp.get("/<int:idproveedor>")
def obtener_proveedor(idproveedor):

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""
            SELECT
                id AS idproveedor,
                id,
                nombre_proveedor AS nombre,
                nombre_proveedor,
                persona_contacto AS contacto,
                persona_contacto,
                telefono,
                correo,
                direccion,
                materiales_suministra,
                precio_referencia,
                estado AS estatus,
                estado,
                fecha_registro
            FROM proveedores
            WHERE id = %s
        """, (idproveedor,))

        proveedor = cursor.fetchone()

        if not proveedor:
            return respuesta_error(
                "Proveedor no encontrado",
                404
            )

        return jsonify({
            "exito": True,
            "proveedor": serializar(proveedor)
        }), 200

    finally:
        cursor.close()


# ==========================================
# 3. REGISTRAR PROVEEDOR
# ==========================================

@proveedores_bp.post("")
@proveedores_bp.post("/")
def agregar_proveedor():

    entrada = request.get_json(silent=True)

    if not isinstance(entrada, dict):
        return respuesta_error(
            "Debes enviar datos válidos",
            400
        )

    datos = datos_proveedor(entrada)

    error = validar_proveedor(datos)

    if error:
        return respuesta_error(error, 400)

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""
            INSERT INTO proveedores (
                nombre_proveedor,
                persona_contacto,
                telefono,
                correo,
                direccion,
                materiales_suministra,
                precio_referencia,
                estado
            )
            VALUES (
                %s, %s, %s, %s,
                %s, %s, %s, %s
            )
        """, (
            datos["nombre"],
            datos["contacto"] or None,
            datos["telefono"],
            datos["correo"] or None,
            datos["direccion"] or None,
            datos["materiales_suministra"],
            datos["precio_referencia"] or None,
            "Activo"
        ))

        id_nuevo = cursor.lastrowid

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Proveedor registrado correctamente",
            "idproveedor": id_nuevo,
            "id": id_nuevo
        }), 201

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cursor.close()


# ==========================================
# 4. EDITAR PROVEEDOR
# ==========================================

@proveedores_bp.put("/<int:idproveedor>")
def editar_proveedor(idproveedor):

    entrada = request.get_json(silent=True)

    if not isinstance(entrada, dict):
        return respuesta_error(
            "Debes enviar datos válidos",
            400
        )

    cursor = mysql.connection.cursor()

    try:

        # Consultar datos actuales del proveedor
        actual = obtener_datos_actuales(
            cursor,
            idproveedor
        )

        if not actual:
            return respuesta_error(
                "Proveedor no encontrado",
                404
            )

        # Conservar los datos actuales cuando
        # Angular no envía determinados campos.
        #
        # Esto evita que se borren los materiales
        # al editar únicamente nombre, teléfono,
        # contacto, correo o dirección.

        datos_completos = {
            "nombre": entrada.get(
                "nombre",
                actual["nombre_proveedor"]
            ),

            "contacto": entrada.get(
                "contacto",
                actual["persona_contacto"]
            ),

            "telefono": entrada.get(
                "telefono",
                actual["telefono"]
            ),

            "correo": entrada.get(
                "correo",
                actual["correo"]
            ),

            "direccion": entrada.get(
                "direccion",
                actual["direccion"]
            ),

            "materiales_suministra": entrada.get(
                "materiales_suministra",
                actual["materiales_suministra"]
            ),

            "precio_referencia": entrada.get(
                "precio_referencia",
                actual["precio_referencia"]
            )
        }

        datos = datos_proveedor(
            datos_completos
        )

        # Validar datos
        error = validar_proveedor(datos)

        if error:
            return respuesta_error(error, 400)

        # Permitir actualizar el estado
        estatus = entrada.get(
            "estatus",
            actual["estado"]
        )

        if estatus not in ("Activo", "Inactivo"):
            return respuesta_error(
                "El estado debe ser Activo o Inactivo",
                400
            )

        # Actualizar proveedor
        cursor.execute("""
            UPDATE proveedores
            SET
                nombre_proveedor = %s,
                persona_contacto = %s,
                telefono = %s,
                correo = %s,
                direccion = %s,
                materiales_suministra = %s,
                precio_referencia = %s,
                estado = %s
            WHERE id = %s
        """, (
            datos["nombre"],
            datos["contacto"] or None,
            datos["telefono"],
            datos["correo"] or None,
            datos["direccion"] or None,
            datos["materiales_suministra"],
            datos["precio_referencia"] or None,
            estatus,
            idproveedor
        ))

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Proveedor actualizado correctamente",
            "idproveedor": idproveedor
        }), 200

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cursor.close()


# ==========================================
# 5. DESACTIVAR PROVEEDOR
# ==========================================

@proveedores_bp.delete("/<int:idproveedor>")
def desactivar_proveedor(idproveedor):

    return cambiar_estatus(
        idproveedor,
        "Inactivo"
    )


# ==========================================
# 6. REACTIVAR PROVEEDOR
# ==========================================

@proveedores_bp.patch(
    "/<int:idproveedor>/activar"
)
def activar_proveedor(idproveedor):

    return cambiar_estatus(
        idproveedor,
        "Activo"
    )


# ==========================================
# 7. CAMBIAR ESTADO
# ==========================================

def cambiar_estatus(idproveedor, estatus):

    cursor = mysql.connection.cursor()

    try:

        if not proveedor_existe(
            cursor,
            idproveedor
        ):
            return respuesta_error(
                "Proveedor no encontrado",
                404
            )

        cursor.execute("""
            UPDATE proveedores
            SET estado = %s
            WHERE id = %s
        """, (
            estatus,
            idproveedor
        ))

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje":
                f"Proveedor {estatus.lower()} correctamente",
            "idproveedor": idproveedor,
            "estatus": estatus
        }), 200

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cursor.close()


# ==========================================
# 8. CONSULTAR MATERIALES DEL PROVEEDOR
# ==========================================

@proveedores_bp.get(
    "/<int:idproveedor>/materiales"
)
def materiales_proveedor(idproveedor):

    cursor = mysql.connection.cursor()

    try:

        if not proveedor_existe(
            cursor,
            idproveedor
        ):
            return respuesta_error(
                "Proveedor no encontrado",
                404
            )

        cursor.execute("""
            SELECT
                materiales_suministra,
                precio_referencia
            FROM proveedores
            WHERE id = %s
        """, (idproveedor,))

        proveedor = cursor.fetchone()

        return jsonify({
            "exito": True,
            "materiales":
                proveedor["materiales_suministra"]
                if proveedor else "",
            "precio_referencia":
                serializar(
                    proveedor["precio_referencia"]
                ) if proveedor else None
        }), 200

    finally:
        cursor.close()


# ==========================================
# 9. ACTUALIZAR MATERIALES DEL PROVEEDOR
# ==========================================

@proveedores_bp.post(
    "/<int:idproveedor>/materiales"
)
def asociar_material(idproveedor):

    entrada = request.get_json(silent=True)

    if not isinstance(entrada, dict):
        return respuesta_error(
            "Debes enviar datos válidos",
            400
        )

    materiales = str(
        entrada.get("materiales_suministra")
        or ""
    ).strip()

    if not materiales:
        return respuesta_error(
            "Debes indicar los materiales suministrados",
            400
        )

    cursor = mysql.connection.cursor()

    try:

        if not proveedor_existe(
            cursor,
            idproveedor
        ):
            return respuesta_error(
                "Proveedor no encontrado",
                404
            )

        # Si no se envía un nuevo precio,
        # se conserva el precio actual.

        if "precio_referencia" in entrada:

            cursor.execute("""
                UPDATE proveedores
                SET
                    materiales_suministra = %s,
                    precio_referencia = %s
                WHERE id = %s
            """, (
                materiales,
                entrada.get("precio_referencia") or None,
                idproveedor
            ))

        else:

            cursor.execute("""
                UPDATE proveedores
                SET materiales_suministra = %s
                WHERE id = %s
            """, (
                materiales,
                idproveedor
            ))

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Materiales actualizados correctamente"
        }), 200

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cursor.close()


# ==========================================
# 10. CONSULTAR COTIZACIONES
# ==========================================

@proveedores_bp.get("/cotizaciones")
def listar_cotizaciones():

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""
            SELECT
                id AS idproveedor,
                nombre_proveedor AS proveedor,
                materiales_suministra,
                precio_referencia,
                estado
            FROM proveedores
            WHERE estado = 'Activo'
            ORDER BY nombre_proveedor ASC
        """)

        cotizaciones = cursor.fetchall()

        return jsonify({
            "exito": True,
            "cotizaciones": serializar(cotizaciones)
        }), 200

    finally:
        cursor.close()
