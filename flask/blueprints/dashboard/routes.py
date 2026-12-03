from flask import Blueprint, jsonify
from database import mysql
from utils import serializar


dashboard_bp = Blueprint(
    "dashboard",
    __name__,
    url_prefix="/api/dashboard"
)


# ==========================================
# FUNCIONES AUXILIARES
# ==========================================

def consultar_uno(cursor, sql, parametros=()):
    cursor.execute(sql, parametros)
    return cursor.fetchone()


def consultar_lista(cursor, sql, parametros=()):
    cursor.execute(sql, parametros)
    return cursor.fetchall()


def numero(valor):
    return float(valor or 0)


def entero(valor):
    return int(valor or 0)


# ==========================================
# 1. RESUMEN GENERAL
# ==========================================

@dashboard_bp.get("/resumen")
def resumen():

    cursor = mysql.connection.cursor()

    try:

        consultas = {

            "proveedores": """
                SELECT COUNT(*) AS total
                FROM proveedores
                WHERE estado = 'Activo'
            """,

            "clientes": """
                SELECT COUNT(*) AS total
                FROM clientes
            """,

            "productos": """
                SELECT COUNT(*) AS total
                FROM productos
                WHERE estado = 'Activo'
            """,

            "pedidos": """
                SELECT COUNT(*) AS total
                FROM pedidos
            """,

            "ventas": """
                SELECT COALESCE(SUM(total), 0) AS total
                FROM pedidos
                WHERE estado_pago = 'Pagado'
                  AND estado_pedido <> 'Cancelado'
            """,

            "gastos": """
                SELECT COALESCE(SUM(monto), 0) AS total
                FROM gastos_operativos
            """,

            "inversiones": """
                SELECT COALESCE(SUM(monto), 0) AS total
                FROM inversiones_capital
            """

        }

        resultado = {}

        for nombre, consulta in consultas.items():

            fila = consultar_uno(cursor, consulta)

            resultado[nombre] = numero(fila["total"])

        return jsonify({
            "exito": True,
            "resumen": resultado
        }), 200

    finally:

        cursor.close()


# ==========================================
# 2. VENTAS MENSUALES
# ==========================================

@dashboard_bp.get("/ventas-mensuales")
def ventas_mensuales():

    cursor = mysql.connection.cursor()

    try:

        filas = consultar_lista(cursor, """

            SELECT
                DATE_FORMAT(
                    fecha_creacion, '%%Y-%%m'
                ) AS mes,

                COUNT(*) AS pedidos,

                COALESCE(SUM(total), 0) AS ingresos

            FROM pedidos

            WHERE estado_pago = 'Pagado'
              AND estado_pedido <> 'Cancelado'

            GROUP BY
                DATE_FORMAT(
                    fecha_creacion, '%%Y-%%m'
                )

            ORDER BY mes DESC

            LIMIT 12

        """)

        return jsonify({
            "exito": True,
            "ventas_mensuales": serializar(filas)
        }), 200

    finally:

        cursor.close()


# ==========================================
# 3. RESUMEN DE PRODUCCIÓN
# ==========================================

@dashboard_bp.get("/produccion")
def resumen_produccion():

    cursor = mysql.connection.cursor()

    try:

        filas = consultar_lista(cursor, """

            SELECT
                etapa AS estatus,

                COUNT(*) AS total_lotes,

                COALESCE(
                    SUM(cantidad_fabricada), 0
                ) AS unidades

            FROM ordenes_produccion

            GROUP BY etapa

            ORDER BY etapa

        """)

        return jsonify({
            "exito": True,
            "produccion": serializar(filas)
        }), 200

    finally:

        cursor.close()


# ==========================================
# 4. DASHBOARD EJECUTIVO
# ==========================================

@dashboard_bp.get("/panel")
def panel():

    cursor = mysql.connection.cursor()

    try:

        # ==================================
        # VENTAS CONFIRMADAS
        # ==================================

        ventas = consultar_uno(cursor, """

            SELECT
                COUNT(*) AS pedidos_pagados,

                COALESCE(SUM(total), 0) AS total

            FROM pedidos

            WHERE estado_pago = 'Pagado'
              AND estado_pedido <> 'Cancelado'

        """)


        # ==================================
        # UNIDADES VENDIDAS
        # ==================================

        unidades = consultar_uno(cursor, """

            SELECT

                COALESCE(
                    SUM(d.cantidad), 0
                ) AS total

            FROM pedido_detalles d

            INNER JOIN pedidos p
                ON p.id = d.pedido_id

            WHERE p.estado_pago = 'Pagado'
              AND p.estado_pedido <> 'Cancelado'

        """)


        # ==================================
        # COSTO ESTIMADO DE LO VENDIDO
        # ==================================

        costos = consultar_uno(cursor, """

            SELECT

                COALESCE(

                    SUM(

                        d.cantidad * (

                            COALESCE(cp.costo_materiales, 0)

                            + COALESCE(cp.costo_empaque, 0)

                            + COALESCE(cp.mano_obra, 0)

                            + COALESCE(cp.gastos_indirectos, 0)

                        )

                    ), 0

                ) AS total

            FROM pedido_detalles d

            INNER JOIN pedidos p
                ON p.id = d.pedido_id

            LEFT JOIN costos_produccion cp

                ON cp.id = (

                    SELECT MAX(cp2.id)

                    FROM costos_produccion cp2

                    WHERE cp2.producto_id = d.producto_id

                )

            WHERE p.estado_pago = 'Pagado'
              AND p.estado_pedido <> 'Cancelado'

        """)


        # ==================================
        # GASTOS OPERATIVOS
        # ==================================

        gastos = consultar_uno(cursor, """

            SELECT

                COALESCE(SUM(monto), 0) AS total

            FROM gastos_operativos

        """)


        # ==================================
        # PEDIDOS PENDIENTES
        # ==================================

        pendientes = consultar_uno(cursor, """

            SELECT COUNT(*) AS total

            FROM pedidos

            WHERE estado_pedido IN (

                'Pendiente de pago',

                'Pagado',

                'En preparación'

            )

        """)


        # ==================================
        # INVENTARIO TERMINADO GENERAL
        # ==================================

        inventario = consultar_uno(cursor, """

            SELECT

                COALESCE(
                    SUM(cantidad_fisica), 0
                ) AS fisico,

                COALESCE(
                    SUM(cantidad_reservada), 0
                ) AS reservado,

                COALESCE(

                    SUM(

                        cantidad_fisica
                        - cantidad_reservada

                    ), 0

                ) AS disponible

            FROM inventario_terminado

        """)


        # ==================================
        # NUEVO: INVENTARIO POR PRODUCTO
        # ==================================

        existencias_productos = consultar_lista(cursor, """

            SELECT

                p.id,

                p.nombre,

                p.aroma,

                COALESCE(

                    SUM(i.cantidad_fisica), 0

                ) AS stock_fisico,

                COALESCE(

                    SUM(i.cantidad_reservada), 0

                ) AS stock_reservado,

                COALESCE(

                    SUM(

                        i.cantidad_fisica
                        - i.cantidad_reservada

                    ), 0

                ) AS stock_disponible

            FROM inventario_terminado i

            INNER JOIN productos p
                ON p.id = i.producto_id

            GROUP BY

                p.id,
                p.nombre,
                p.aroma

            ORDER BY

                stock_disponible DESC,

                p.nombre ASC

        """)


        # ==================================
        # PRODUCTOS MÁS VENDIDOS
        # ==================================

        productos = consultar_lista(cursor, """

            SELECT

                pr.id,

                pr.nombre,

                pr.aroma,

                COALESCE(

                    SUM(d.cantidad), 0

                ) AS unidades,

                COALESCE(

                    SUM(d.subtotal), 0

                ) AS ingresos_brutos

            FROM pedido_detalles d

            INNER JOIN pedidos p
                ON p.id = d.pedido_id

            INNER JOIN productos pr
                ON pr.id = d.producto_id

            WHERE p.estado_pago = 'Pagado'
              AND p.estado_pedido <> 'Cancelado'

            GROUP BY

                pr.id,
                pr.nombre,
                pr.aroma

            ORDER BY

                unidades DESC,

                pr.nombre ASC

            LIMIT 8

        """)


        # ==================================
        # VENTAS MENSUALES
        # ==================================

        meses = consultar_lista(cursor, """

            SELECT

                DATE_FORMAT(

                    fecha_creacion, '%%Y-%%m'

                ) AS mes,

                COUNT(*) AS pedidos,

                COALESCE(

                    SUM(total), 0

                ) AS ingresos

            FROM pedidos

            WHERE estado_pago = 'Pagado'
              AND estado_pedido <> 'Cancelado'

            GROUP BY

                DATE_FORMAT(

                    fecha_creacion, '%%Y-%%m'

                )

            ORDER BY mes DESC

            LIMIT 12

        """)


        # ==================================
        # ALERTAS DE MATERIAS PRIMAS
        # ==================================

        alertas = consultar_lista(cursor, """

            SELECT

                id,

                nombre,

                existencia,

                stock_minimo,

                unidad_base,

                unidad_medida,

                factor_a_base,

                CASE

                    WHEN existencia <= 0

                        THEN 'Agotado'

                    WHEN existencia <= stock_minimo

                        THEN 'Bajo'

                    ELSE 'Suficiente'

                END AS estado_stock

            FROM materiales

            WHERE existencia <= stock_minimo

            ORDER BY

                CASE

                    WHEN existencia <= 0 THEN 0

                    ELSE 1

                END,

                existencia ASC

            LIMIT 10

        """)


        # ==================================
        # PRODUCCIÓN Y CALIDAD
        # ==================================

        produccion = consultar_uno(cursor, """

            SELECT

                COUNT(*) AS total_lotes,

                COALESCE(

                    SUM(cantidad_fabricada), 0

                ) AS unidades_fabricadas,

                COALESCE(

                    SUM(cantidad_aprobada), 0

                ) AS unidades_aprobadas

            FROM ordenes_produccion

        """)


        # ==================================
        # CALCULAR MÉTRICAS FINANCIERAS
        # ==================================

        ventas_totales = numero(
            ventas["total"]
        )

        costo_produccion = numero(
            costos["total"]
        )

        gastos_operativos = numero(
            gastos["total"]
        )

        utilidad = (

            ventas_totales

            - costo_produccion

            - gastos_operativos

        )


        # ==================================
        # PROCESAR PRODUCTOS MÁS VENDIDOS
        # ==================================

        lista_productos = []

        for producto in productos:

            lista_productos.append({

                "id": producto["id"],

                "nombre": producto["nombre"],

                "aroma": producto["aroma"] or "",

                "unidades": entero(
                    producto["unidades"]
                ),

                "ingresos_brutos": numero(
                    producto["ingresos_brutos"]
                )

            })


        # ==================================
        # NUEVO: PROCESAR EXISTENCIAS
        # ==================================

        lista_existencias = []

        for producto in existencias_productos:

            lista_existencias.append({

                "id": producto["id"],

                "nombre": producto["nombre"],

                "aroma": producto["aroma"] or "",

                "stock_fisico": entero(
                    producto["stock_fisico"]
                ),

                "stock_reservado": entero(
                    producto["stock_reservado"]
                ),

                "stock_disponible": entero(
                    producto["stock_disponible"]
                )

            })


        # ==================================
        # PROCESAR VENTAS MENSUALES
        # ==================================

        lista_meses = []

        for mes in reversed(meses):

            lista_meses.append({

                "mes": mes["mes"],

                "pedidos": entero(
                    mes["pedidos"]
                ),

                "ingresos": numero(
                    mes["ingresos"]
                )

            })


        # ==================================
        # PROCESAR ALERTAS
        # ==================================

        lista_alertas = []

        for material in alertas:

            factor = numero(
                material["factor_a_base"]
            )

            if factor <= 0:

                factor = 1

            existencia_visible = (

                numero(material["existencia"])
                / factor

            )

            minimo_visible = (

                numero(material["stock_minimo"])
                / factor

            )

            lista_alertas.append({

                "id": material["id"],

                "nombre": material["nombre"],

                "existencia": round(
                    existencia_visible, 3
                ),

                "stock_minimo": round(
                    minimo_visible, 3
                ),

                "unidad": material["unidad_medida"],

                "estado": material["estado_stock"]

            })


        # ==================================
        # RESPUESTA FINAL DE LA API
        # ==================================

        return jsonify({

            "exito": True,

            "metricas": {

                "ventas_totales": round(
                    ventas_totales, 2
                ),

                "pedidos_pagados": entero(
                    ventas["pedidos_pagados"]
                ),

                "unidades_vendidas": entero(
                    unidades["total"]
                ),

                "costo_produccion": round(
                    costo_produccion, 2
                ),

                "gastos_operativos": round(
                    gastos_operativos, 2
                ),

                "utilidad_estimada": round(
                    utilidad, 2
                ),

                "pedidos_pendientes": entero(
                    pendientes["total"]
                ),

                "inventario_fisico": entero(
                    inventario["fisico"]
                ),

                "inventario_reservado": entero(
                    inventario["reservado"]
                ),

                "inventario_disponible": entero(
                    inventario["disponible"]
                ),

                "lotes_produccion": entero(
                    produccion["total_lotes"]
                ),

                "unidades_fabricadas": entero(
                    produccion["unidades_fabricadas"]
                ),

                "unidades_aprobadas": entero(
                    produccion["unidades_aprobadas"]
                )

            },

            "productos_mas_vendidos": lista_productos,

            "ventas_mensuales": lista_meses,

            "alertas_inventario": lista_alertas,

            "existencias_productos": lista_existencias

        }), 200

    finally:

        cursor.close()