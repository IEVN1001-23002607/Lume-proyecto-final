
from flask import Blueprint, jsonify
from database import mysql
from utils import serializar

inventario_pt_bp = Blueprint(
    "inventario_pt",
    __name__,
    url_prefix="/api/inventario-pt"
)


@inventario_pt_bp.get("/existencias")
def consultar_existencias():
    cur = mysql.connection.cursor()
    try:
        cur.execute("""
            SELECT
                i.id,
                i.id AS idinventario,
                i.producto_id,
                p.nombre AS producto,
                p.presentacion,
                i.cantidad_fisica,
                i.cantidad_reservada,
                i.cantidad_fisica AS stock_fisico,
                (i.cantidad_fisica -
                 i.cantidad_reservada) AS disponible,
                i.fecha_actualizacion
            FROM inventario_terminado i
            JOIN productos p ON p.id = i.producto_id
            ORDER BY p.nombre
        """)
        return jsonify({
            "exito": True,
            "existencias": serializar(cur.fetchall())
        })
    finally:
        cur.close()


@inventario_pt_bp.get("/movimientos")
def consultar_movimientos():
    cur = mysql.connection.cursor()
    try:
        cur.execute("""
            SELECT
                m.*,
                m.id AS idmovimiento,
                p.nombre AS producto
            FROM movimientos_inventario_terminado m
            JOIN productos p ON p.id = m.producto_id
            ORDER BY m.id DESC
            LIMIT 200
        """)
        return jsonify({
            "exito": True,
            "movimientos": serializar(cur.fetchall())
        })
    finally:
        cur.close()


@inventario_pt_bp.get("/reservas")
def consultar_reservas():
    cur = mysql.connection.cursor()
    try:
        cur.execute("""
            SELECT
                i.id,
                i.id AS idreserva,
                i.producto_id,
                p.nombre AS producto,
                i.cantidad_reservada AS cantidad,
                i.cantidad_reservada,
                i.cantidad_fisica,
                i.fecha_actualizacion
            FROM inventario_terminado i
            JOIN productos p ON p.id = i.producto_id
            WHERE i.cantidad_reservada > 0
            ORDER BY p.nombre
        """)
        return jsonify({
            "exito": True,
            "reservas": serializar(cur.fetchall())
        })
    finally:
        cur.close()
