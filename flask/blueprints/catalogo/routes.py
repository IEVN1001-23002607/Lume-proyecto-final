
from flask import Blueprint, jsonify, session

from database import mysql
from utils import respuesta_error, serializar


catalogo_bp = Blueprint(
    "catalogo",
    __name__,
    url_prefix="/api/catalogo"
)


# ==========================================
# PRODUCTOS DISPONIBLES EN LA TIENDA
# ==========================================

@catalogo_bp.get("/productos")
def catalogo_productos():

    cur = mysql.connection.cursor()

    try:
        cur.execute("""
            SELECT
                p.*,
                p.id AS idproducto,
                p.id AS idvariante,
                p.nombre AS producto,

                i.cantidad_fisica AS stock_fisico,
                i.cantidad_reservada AS stock_reservado,

                (
                    i.cantidad_fisica -
                    i.cantidad_reservada
                ) AS stock_disponible

            FROM productos p

            INNER JOIN inventario_terminado i
                ON i.producto_id = p.id

            WHERE p.estado = 'Activo'
              AND p.precio_venta > 0
              AND (
                  i.cantidad_fisica -
                  i.cantidad_reservada
              ) > 0

            ORDER BY
                p.destacado DESC,
                p.nombre ASC
        """)

        return jsonify({
            "exito": True,
            "productos": serializar(cur.fetchall())
        }), 200

    finally:
        cur.close()


# ==========================================
# IMÁGENES DE PRODUCTOS
# ==========================================

@catalogo_bp.get("/productos/<int:idproducto>/imagenes")
def imagenes_producto(idproducto):

    cur = mysql.connection.cursor()

    try:
        cur.execute("""
            SELECT
                id,
                nombre,
                imagen_url
            FROM productos
            WHERE id = %s
              AND estado = 'Activo'
        """, (idproducto,))

        producto = cur.fetchone()

        if not producto:
            return respuesta_error(
                "Producto no encontrado",
                404
            )

        imagenes = []

        if producto["imagen_url"]:
            imagenes.append({
                "id": producto["id"],
                "idproducto": producto["id"],
                "imagen_url": producto["imagen_url"],
                "url": producto["imagen_url"],
                "es_principal": 1
            })

        return jsonify({
            "exito": True,
            "imagenes": imagenes
        }), 200

    finally:
        cur.close()


# ==========================================
# CONSULTAR CARRITO
# ==========================================

@catalogo_bp.get("/carritos/<int:idcarrito>")
def consultar_carrito(idcarrito):

    usuario_id = session.get("usuario_id")

    if not usuario_id:
        return respuesta_error(
            "Debes iniciar sesión",
            401
        )

    cur = mysql.connection.cursor()

    try:
        cur.execute("""
            SELECT ca.*
            FROM carritos ca
            JOIN clientes c
                ON c.id = ca.cliente_id
            WHERE ca.id = %s
              AND c.usuario_id = %s
        """, (idcarrito, usuario_id))

        carrito = cur.fetchone()

        if not carrito:
            return respuesta_error(
                "Carrito no encontrado",
                404
            )

        cur.execute("""
            SELECT
                d.*,
                d.id AS iddetalle,
                d.carrito_id AS idcarrito,
                d.producto_id AS idproducto,
                p.nombre AS producto,
                p.imagen_url,
                p.presentacion

            FROM carrito_detalles d

            JOIN productos p
                ON p.id = d.producto_id

            WHERE d.carrito_id = %s
            ORDER BY d.id
        """, (idcarrito,))

        return jsonify({
            "exito": True,
            "carrito": serializar(carrito),
            "detalles": serializar(cur.fetchall())
        }), 200

    finally:
        cur.close()


# ==========================================
# PROMOCIONES
# ==========================================

@catalogo_bp.get("/promociones")
def consultar_promociones():

    return jsonify({
        "exito": True,
        "promociones": [],
        "mensaje": "No hay promociones activas."
    }), 200
