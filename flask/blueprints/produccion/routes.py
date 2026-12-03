
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from uuid import uuid4
from flask import Blueprint, jsonify, request
from database import mysql
from utils import respuesta_error, serializar
produccion_bp = Blueprint(
    "produccion",
    __name__,
    url_prefix="/api/produccion"
)
TRES_DECIMALES = Decimal("0.001")
DOS_DECIMALES = Decimal("0.01")
ETAPA_PLANEADA = "Planeada"
ETAPA_PROCESO = "En proceso"
ETAPA_CURADO = "En curado"
ETAPA_CALIDAD = "Pendiente de calidad"
# ==========================================
# VALIDACIONES
# ==========================================
def entero_positivo(valor, nombre):
    try:
        if isinstance(valor, bool):
            raise ValueError()
        numero = int(valor)
        if numero <= 0 or str(valor).strip() != str(numero):
            raise ValueError()
        return numero
    except (ValueError, TypeError):
        raise ValueError(
            f"{nombre} debe ser un número entero positivo"
        )
def decimal_positivo(valor, nombre):
    try:
        numero = Decimal(str(valor))
        if not numero.is_finite() or numero <= 0:
            raise ValueError()
        return numero
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError(
            f"{nombre} debe ser mayor que cero"
        )
def a_base(cantidad, unidad, base):
    conversiones = {
        ("g", "g"): Decimal("1"),
        ("kg", "g"): Decimal("1000"),
        ("ml", "ml"): Decimal("1"),
        ("L", "ml"): Decimal("1000"),
        ("pza", "pza"): Decimal("1")
    }
    factor = conversiones.get((unidad, base))
    if factor is None:
        raise ValueError(
            f"La unidad {unidad} no es compatible con {base}"
        )
    resultado = cantidad * factor
    if resultado != resultado.quantize(TRES_DECIMALES):
        raise ValueError(
            "La cantidad supera los tres decimales permitidos"
        )
    return resultado
def fecha_valida(valor, nombre):
    try:
        return date.fromisoformat(str(valor))
    except (ValueError, TypeError):
        raise ValueError(
            f"{nombre} debe tener formato AAAA-MM-DD"
        )
# ==========================================
# 1. CONSULTAR ORDENES
# ==========================================
@produccion_bp.get("/ordenes")
def listar_ordenes():
    cur = mysql.connection.cursor()
    try:
        cur.execute("""
            SELECT
                o.*,
                o.id AS idorden,
                o.id AS idorden_produccion,
                o.numero_lote AS codigo_lote,
                o.cantidad_planificada AS cantidad_programada,
                o.etapa AS estatus,
                p.nombre AS producto,
                r.version AS version_receta
            FROM ordenes_produccion o
            INNER JOIN productos p
                ON p.id = o.producto_id
            INNER JOIN recetas r
                ON r.id = o.receta_id
            ORDER BY o.id DESC
        """)
        ordenes = cur.fetchall()
        return jsonify({
            "exito": True,
            "ordenes": serializar(ordenes)
        }), 200
    finally:
        cur.close()
# ==========================================
# 2. CONSULTAR LOTES
# ==========================================
@produccion_bp.get("/lotes")
def listar_lotes():
    cur = mysql.connection.cursor()
    try:
        cur.execute("""
            SELECT
                o.*,
                o.id AS idlote,
                o.id AS idlote_produccion,
                o.id AS idorden_produccion,
                o.numero_lote AS codigo_lote,
                o.etapa AS estatus,
                p.nombre AS producto,
                r.version AS version_receta
            FROM ordenes_produccion o
            INNER JOIN productos p
                ON p.id = o.producto_id
            INNER JOIN recetas r
                ON r.id = o.receta_id
            ORDER BY o.id DESC
        """)
        lotes = cur.fetchall()
        return jsonify({
            "exito": True,
            "lotes": serializar(lotes)
        }), 200
    finally:
        cur.close()
# ==========================================
# 3. CREAR ORDEN DE PRODUCCION
# ==========================================
@produccion_bp.post("/ordenes")
def crear_orden():
    datos = request.get_json(silent=True) or {}
    try:
        producto_id = entero_positivo(
            datos.get("producto_id"),
            "Producto"
        )
        receta_id = entero_positivo(
            datos.get("receta_id"),
            "Receta"
        )
        cantidad = entero_positivo(
            datos.get("cantidad_planificada"),
            "Cantidad planificada"
        )
        responsable_id = entero_positivo(
            datos.get("responsable_id"),
            "Responsable"
        )
    except ValueError as error:
        return respuesta_error(str(error), 400)
    conexion = mysql.connection
    cur = conexion.cursor()
    try:
        # Comprobar producto
        cur.execute("""
            SELECT id, nombre
            FROM productos
            WHERE id = %s
        """, (producto_id,))
        producto = cur.fetchone()
        if not producto:
            return respuesta_error(
                "El producto seleccionado no existe",
                404
            )
        # Comprobar receta activa
        cur.execute("""
            SELECT id, producto_id, activa
            FROM recetas
            WHERE id = %s
              AND producto_id = %s
              AND activa = 1
        """, (receta_id, producto_id))
        receta = cur.fetchone()
        if not receta:
            return respuesta_error(
                "Selecciona una receta activa "
                "que corresponda al producto",
                409
            )
        # La receta debe tener ingredientes
        cur.execute("""
            SELECT COUNT(*) AS total
            FROM receta_detalles
            WHERE receta_id = %s
        """, (receta_id,))
        resultado = cur.fetchone()
        if resultado["total"] == 0:
            return respuesta_error(
                "No puedes crear la orden porque "
                "la receta no tiene ingredientes",
                409
            )
        # Comprobar responsable
        cur.execute("""
            SELECT id
            FROM usuarios
            WHERE id = %s
        """, (responsable_id,))
        if not cur.fetchone():
            return respuesta_error(
                "El responsable seleccionado no existe",
                404
            )
        numero_lote = (
            f"LUME-{date.today():%Y%m%d}-"
            f"{uuid4().hex[:8].upper()}"
        )
        cur.execute("""
            INSERT INTO ordenes_produccion (
                numero_lote,
                producto_id,
                receta_id,
                cantidad_planificada,
                responsable_id,
                etapa,
                observaciones
            )
            VALUES (
                %s, %s, %s, %s,
                %s, 'Planeada', %s
            )
        """, (
            numero_lote,
            producto_id,
            receta_id,
            cantidad,
            responsable_id,
            datos.get("observaciones") or None
        ))
        idorden = cur.lastrowid
        conexion.commit()
        return jsonify({
            "exito": True,
            "mensaje": "Orden de producción creada correctamente",
            "idorden": idorden,
            "idorden_produccion": idorden,
            "numero_lote": numero_lote,
            "etapa": ETAPA_PLANEADA
        }), 201
    except Exception:
        conexion.rollback()
        raise
    finally:
        cur.close()
# ==========================================
# 4. INICIAR FABRICACION
# ==========================================
@produccion_bp.post("/ordenes/<int:idorden>/iniciar")
def iniciar_fabricacion(idorden):
    conexion = mysql.connection
    cur = conexion.cursor()
    try:
        # Bloquear la orden durante la operación
        cur.execute("""
            SELECT *
            FROM ordenes_produccion
            WHERE id = %s
            FOR UPDATE
        """, (idorden,))
        orden = cur.fetchone()
        if not orden:
            conexion.rollback()
            return respuesta_error(
                "La orden de producción no existe",
                404
            )
        if orden["etapa"] != ETAPA_PLANEADA:
            conexion.rollback()
            return respuesta_error(
                "Solo puedes iniciar órdenes planeadas. "
                f"Etapa actual: {orden['etapa']}",
                409
            )
        # Validar la receta asignada a la orden
        cur.execute("""
            SELECT id
            FROM recetas
            WHERE id = %s
              AND producto_id = %s
        """, (
            orden["receta_id"],
            orden["producto_id"]
        ))
        if not cur.fetchone():
            conexion.rollback()
            return respuesta_error(
                "La receta asignada no corresponde "
                "al producto de la orden",
                409
            )
        # Evitar consumir materiales dos veces
        cur.execute("""
            SELECT COUNT(*) AS total
            FROM produccion_consumos
            WHERE orden_id = %s
        """, (idorden,))
        if cur.fetchone()["total"] > 0:
            conexion.rollback()
            return respuesta_error(
                "Esta orden ya tiene consumos registrados. "
                "No se pueden descontar materiales otra vez",
                409
            )
        # Consultar ingredientes
        cur.execute("""
            SELECT
                rd.material_id,
                rd.cantidad_por_vela,
                rd.unidad,
                m.nombre
            FROM receta_detalles rd
            INNER JOIN materiales m
                ON m.id = rd.material_id
            WHERE rd.receta_id = %s
            ORDER BY rd.material_id
        """, (orden["receta_id"],))
        ingredientes = cur.fetchall()
        if not ingredientes:
            conexion.rollback()
            return respuesta_error(
                "La receta no tiene ingredientes registrados",
                409
            )
        consumos = []
        materiales_faltantes = []
        requerimientos = {}
        costo_total = Decimal("0")
        # Validar todos los materiales antes de descontar
        for ingrediente in ingredientes:
            material_id = ingrediente["material_id"]
            cur.execute("""
                SELECT
                    id,
                    nombre,
                    existencia,
                    unidad_base,
                    costo_unitario_promedio
                FROM materiales
                WHERE id = %s
                FOR UPDATE
            """, (material_id,))
            material = cur.fetchone()
            if not material:
                conexion.rollback()
                return respuesta_error(
                    f"El material {material_id} no existe",
                    404
                )
            cantidad_por_vela = decimal_positivo(
                ingrediente["cantidad_por_vela"],
                "Cantidad por vela"
            )
            cantidad_base = a_base(
                cantidad_por_vela,
                ingrediente["unidad"],
                material["unidad_base"]
            )
            requerida = (
                cantidad_base *
                Decimal(str(orden["cantidad_planificada"]))
            )
            if requerida != requerida.quantize(TRES_DECIMALES):
                raise ValueError(
                    "La cantidad requerida supera "
                    "la precisión permitida"
                )
            if material_id not in requerimientos:
                requerimientos[material_id] = {
                    "material": material, "requerida": Decimal("0")
                }
            requerimientos[material_id]["requerida"] += requerida

        for material_id, datos in requerimientos.items():
            material = datos["material"]
            requerida = datos["requerida"]
            existencia = Decimal(str(material["existencia"]))
            if existencia < requerida:
                materiales_faltantes.append({
                    "material_id": material_id,
                    "nombre": material["nombre"],
                    "disponible": str(existencia),
                    "requerido": str(requerida),
                    "faltante": str(requerida - existencia),
                    "unidad": material["unidad_base"]
                })
                continue
            costo_unitario = Decimal(
                str(material["costo_unitario_promedio"] or 0)
            )
            subtotal = (
                requerida * costo_unitario
            ).quantize(
                DOS_DECIMALES,
                rounding=ROUND_HALF_UP
            )
            consumos.append({
                "material_id": material_id,
                "requerida": requerida,
                "anterior": existencia,
                "posterior": existencia - requerida,
                "unidad": material["unidad_base"],
                "costo_unitario": costo_unitario,
                "subtotal": subtotal
            })
            costo_total += subtotal
        if materiales_faltantes:
            conexion.rollback()
            return jsonify({
                "exito": False,
                "codigo": "STOCK_INSUFICIENTE",
                "mensaje": "No hay suficientes materiales para iniciar la fabricación.",
                "materiales_faltantes": materiales_faltantes,
                "total_materiales_faltantes": len(materiales_faltantes)
            }), 409

        # Descontar materiales
        for item in consumos:
            cur.execute("""
                UPDATE materiales
                SET existencia = %s,
                    estado = CASE
                        WHEN %s <= 0 THEN 'Agotado'
                        WHEN %s <= stock_minimo THEN 'Bajo'
                        ELSE 'Disponible'
                    END
                WHERE id = %s
            """, (
                str(item["posterior"]),
                str(item["posterior"]),
                str(item["posterior"]),
                item["material_id"]
            ))
            # Registrar movimiento de inventario
            cur.execute("""
                INSERT INTO movimientos_materiales (
                    material_id,
                    tipo_movimiento,
                    cantidad,
                    existencia_anterior,
                    existencia_posterior,
                    referencia_id,
                    motivo,
                    usuario_id
                )
                VALUES (
                    %s, 'Consumo por producción',
                    %s, %s, %s, %s, %s, %s
                )
            """, (
                item["material_id"],
                str(item["requerida"]),
                str(item["anterior"]),
                str(item["posterior"]),
                idorden,
                "Consumo para orden de producción",
                orden["responsable_id"]
            ))
            # Registrar costo histórico del consumo
            cur.execute("""
                INSERT INTO produccion_consumos (
                    orden_id,
                    material_id,
                    cantidad_requerida,
                    cantidad_consumida,
                    unidad,
                    costo_unitario_historico,
                    subtotal_costo
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s)
            """, (
                idorden,
                item["material_id"],
                str(item["requerida"]),
                str(item["requerida"]),
                item["unidad"],
                str(item["costo_unitario"]),
                str(item["subtotal"])
            ))
        # Actualizar etapa
        cur.execute("""
            UPDATE ordenes_produccion
            SET etapa = %s,
                fecha_inicio = NOW()
            WHERE id = %s
        """, (
            ETAPA_PROCESO,
            idorden
        ))
        conexion.commit()
        return jsonify({
            "exito": True,
            "mensaje": (
                "Fabricación iniciada correctamente. "
                "Los materiales fueron descontados"
            ),
            "idorden": idorden,
            "numero_lote": orden["numero_lote"],
            "etapa": ETAPA_PROCESO,
            "costo_materiales": str(costo_total)
        }), 200
    except ValueError as error:
        conexion.rollback()
        return respuesta_error(str(error), 400)
    except Exception:
        conexion.rollback()
        raise
    finally:
        cur.close()
# ==========================================
# 5. FINALIZAR CURADO Y ENVIAR A CALIDAD
# ==========================================
@produccion_bp.patch("/lotes/<int:idlote>/a-calidad")
def finalizar_curado(idlote):
    datos = request.get_json(silent=True) or {}
    try:
        cantidad = entero_positivo(
            datos.get("cantidad_fabricada"),
            "Cantidad fabricada"
        )
        fecha_fin = fecha_valida(
            datos.get("fecha_fin_curado"),
            "Fecha de fin de curado"
        )
    except ValueError as error:
        return respuesta_error(str(error), 400)
    if fecha_fin > date.today():
        return respuesta_error(
            "El curado todavía no termina. "
            f"Fecha indicada: {fecha_fin.isoformat()}",
            409
        )
    conexion = mysql.connection
    cur = conexion.cursor()
    try:
        cur.execute("""
            SELECT *
            FROM ordenes_produccion
            WHERE id = %s
            FOR UPDATE
        """, (idlote,))
        orden = cur.fetchone()
        if not orden:
            conexion.rollback()
            return respuesta_error(
                "El lote no existe",
                404
            )
        if orden["etapa"] not in (
            ETAPA_PROCESO,
            ETAPA_CURADO
        ):
            conexion.rollback()
            return respuesta_error(
                "El lote no puede enviarse a Calidad. "
                f"Etapa actual: {orden['etapa']}",
                409
            )
        if cantidad > orden["cantidad_planificada"]:
            conexion.rollback()
            return respuesta_error(
                "La cantidad fabricada no puede "
                "superar la cantidad planificada",
                409
            )
        # No permitir reducir una cantidad ya registrada
        cantidad_anterior = (
            orden["cantidad_fabricada"] or 0
        )
        if cantidad < cantidad_anterior:
            conexion.rollback()
            return respuesta_error(
                "La cantidad fabricada no puede ser "
                "menor que la registrada anteriormente",
                409
            )
        # Respetar la fecha de curado ya registrada
        fecha_programada = orden["fecha_fin_curado"]
        if fecha_programada:
            if isinstance(fecha_programada, str):
                fecha_programada = date.fromisoformat(
                    fecha_programada
                )
            if fecha_programada > date.today():
                conexion.rollback()
                return respuesta_error(
                    "El lote todavía está en curado. "
                    "Su fecha programada de finalización es "
                    f"{fecha_programada.isoformat()}",
                    409
                )
            if fecha_fin < fecha_programada:
                conexion.rollback()
                return respuesta_error(
                    "La fecha de finalización no puede "
                    "ser anterior a la fecha programada "
                    "de curado",
                    409
                )
        # Evitar retroceder etapas si ya hay inspección
        cur.execute("""
            SELECT COUNT(*) AS total
            FROM inspecciones_calidad
            WHERE orden_id = %s
        """, (idlote,))
        if cur.fetchone()["total"] > 0:
            conexion.rollback()
            return respuesta_error(
                "El lote ya tiene una inspección "
                "de calidad registrada",
                409
            )
        cur.execute("""
            UPDATE ordenes_produccion
            SET cantidad_fabricada = %s,
                fecha_fin_curado = %s,
                etapa = %s
            WHERE id = %s
        """, (
            cantidad,
            fecha_fin.isoformat(),
            ETAPA_CALIDAD,
            idlote
        ))
        conexion.commit()
        return jsonify({
            "exito": True,
            "mensaje": (
                "Curado finalizado. "
                "El lote fue enviado a Calidad"
            ),
            "idlote": idlote,
            "numero_lote": orden["numero_lote"],
            "cantidad_fabricada": cantidad,
            "etapa": ETAPA_CALIDAD
        }), 200
    except Exception:
        conexion.rollback()
        raise
    finally:
        cur.close()
