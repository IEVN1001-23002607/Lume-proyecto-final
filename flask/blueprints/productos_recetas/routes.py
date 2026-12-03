from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from flask import Blueprint, jsonify, request

from MySQLdb import IntegrityError

from database import mysql

from flask import request, jsonify, send_from_directory, session, current_app

from pathlib import Path

from uuid import uuid4

from io import BytesIO

from hmac import compare_digest

from PIL import Image, ImageOps, UnidentifiedImageError

from utils import respuesta_error, serializar

productos_recetas_bp = Blueprint(

    "productos_recetas",

    __name__,

    url_prefix="/api/productos-recetas"

)

# =========================================================

# CONFIGURACIÓN DE UNIDADES

# =========================================================

UNIDADES = {"g", "kg", "ml", "L", "pza"}

FACTORES = {

    "g": Decimal("1"),

    "kg": Decimal("1000"),

    "ml": Decimal("1"),

    "L": Decimal("1000"),

    "pza": Decimal("1")

}

COMPATIBLES = {

    "g": {"g", "kg"},

    "ml": {"ml", "L"},

    "pza": {"pza"}

}

# =========================================================

# FUNCIONES AUXILIARES

# =========================================================

def positivo_entero(valor, nombre):

    try:

        numero = int(valor)

        if (

            isinstance(valor, bool)

            or str(valor).strip() != str(numero)

            or numero <= 0

        ):

            raise ValueError()

        return numero

    except (TypeError, ValueError):

        raise ValueError(

            f"{nombre} debe ser un entero mayor que cero"

        )

def decimal_valido(valor, nombre, permitir_cero=False):

    try:

        numero = Decimal(str(valor))

    except (InvalidOperation, TypeError, ValueError):

        raise ValueError(f"{nombre} no es válido")

    if (

        not numero.is_finite()

        or numero < 0

        or (numero == 0 and not permitir_cero)

    ):

        condicion = (

            "mayor o igual a cero"

            if permitir_cero

            else "mayor que cero"

        )

        raise ValueError(

            f"{nombre} debe ser {condicion}"

        )

    return numero

def validar_precision(numero, decimales, maximo, nombre):

    try:

        unidad = Decimal("1").scaleb(-decimales)

        if (

            numero > Decimal(maximo)

            or numero != numero.quantize(unidad)

        ):

            raise ValueError(

                f"{nombre} está fuera de rango "

                f"o supera {decimales} decimales"

            )

    except InvalidOperation:

        raise ValueError(

            f"{nombre} está fuera de rango"

        )

def ingredientes_validados(datos):

    if not isinstance(datos, list) or not datos:

        raise ValueError(

            "Debes agregar al menos un ingrediente"

        )

    resultado = []

    materiales_usados = set()

    for item in datos:

        if not isinstance(item, dict):

            raise ValueError(

                "Los datos de un ingrediente son inválidos"

            )

        material_id = positivo_entero(

            item.get("material_id"),

            "Material"

        )

        cantidad = decimal_valido(

            item.get("cantidad_por_vela"),

            "Cantidad por vela"

        )

        validar_precision(

            cantidad,

            3,

            "9999999.999",

            "Cantidad por vela"

        )

        unidad = str(

            item.get("unidad") or ""

        ).strip()

        if unidad not in UNIDADES:

            raise ValueError(

                f"Unidad inválida para el material {material_id}"

            )

        if material_id in materiales_usados:

            raise ValueError(

                "No puedes agregar dos veces "

                "el mismo material a una receta"

            )

        materiales_usados.add(material_id)

        resultado.append((

            material_id,

            cantidad,

            unidad

        ))

    return resultado

def verificar_materiales_y_costo(cursor, ingredientes):

    costo_total = Decimal("0")

    for material_id, cantidad, unidad in ingredientes:

        cursor.execute("""

            SELECT

                id,

                nombre,

                unidad_base,

                costo_unitario_promedio

            FROM materiales

            WHERE id = %s

        """, (material_id,))

        material = cursor.fetchone()

        if not material:

            raise ValueError(

                f"El material con ID {material_id} no existe"

            )

        unidad_base = material["unidad_base"]

        if unidad not in COMPATIBLES.get(

            unidad_base, set()

        ):

            raise ValueError(

                f"La unidad '{unidad}' no es compatible "

                f"con el material '{material['nombre']}'"

            )

        cantidad_base = cantidad * FACTORES[unidad]

        costo_unitario = Decimal(str(

            material["costo_unitario_promedio"] or 0

        ))

        costo_total += cantidad_base * costo_unitario

    return costo_total.quantize(

        Decimal("0.0001"),

        rounding=ROUND_HALF_UP

    )

def recalcular_costo(cursor, receta_id):

    cursor.execute("""

        SELECT

            material_id,

            cantidad_por_vela,

            unidad

        FROM receta_detalles

        WHERE receta_id = %s

    """, (receta_id,))

    ingredientes = [

        (

            fila["material_id"],

            Decimal(str(fila["cantidad_por_vela"])),

            fila["unidad"]

        )

        for fila in cursor.fetchall()

    ]

    return verificar_materiales_y_costo(

        cursor,

        ingredientes

    )

# =========================================================

# 1. CONSULTAR PRODUCTOS

# GET /api/productos-recetas/productos

# =========================================================

@productos_recetas_bp.get("/productos")

def listar_productos():

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""

            SELECT

                p.*,

                p.id AS idproducto

            FROM productos p

            ORDER BY p.id DESC

        """)

        productos = cursor.fetchall()

        return jsonify({

            "exito": True,

            "productos": serializar(productos)

        }), 200

    finally:

        cursor.close()

# =========================================================

# 2. REGISTRAR PRODUCTO

# POST /api/productos-recetas/productos

# =========================================================

@productos_recetas_bp.post("/productos")

def crear_producto():

    try:
        datos, imagen = datos_producto()
    except ValueError as error:
        return respuesta_error(str(error), 400)
    ruta_imagen = None

    nombre = str(

        datos.get("nombre") or ""

    ).strip()

    aroma = str(

        datos.get("aroma") or ""

    ).strip()

    presentacion = str(

        datos.get("presentacion") or ""

    ).strip()

    descripcion = str(

        datos.get("descripcion") or ""

    ).strip()

    if not all([

        nombre,

        aroma,

        presentacion,

        descripcion

    ]):

        return respuesta_error(

            "Nombre, aroma, presentación y descripción "

            "son campos obligatorios",

            400

        )

    try:

        precio = decimal_valido(

            datos.get("precio_venta"),

            "Precio de venta",

            permitir_cero=True

        )

        validar_precision(

            precio,

            2,

            "99999999.99",

            "Precio de venta"

        )

    except ValueError as error:

        return respuesta_error(str(error), 400)

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""

            INSERT INTO productos (

                nombre,

                aroma,

                presentacion,

                descripcion,

                imagen_url,

                precio_venta,

                tiempo_quemado,

                destacado,

                estado

            )

            VALUES (

                %s, %s, %s, %s, %s,

                %s, %s, %s, 'Borrador'

            )

        """, (

            nombre,

            aroma,

            presentacion,

            descripcion,

            datos.get("imagen_url") or None,

            str(precio),

            datos.get("tiempo_quemado") or None,

            0

        ))

        producto_id = cursor.lastrowid

        if imagen:
            ruta_imagen = carpeta_imagenes() / imagen[0]
            ruta_imagen.write_bytes(imagen[1])
        mysql.connection.commit()

        return jsonify({

            "exito": True,

            "mensaje": "Producto registrado correctamente",

            "id": producto_id,

            "idproducto": producto_id

        }), 201

    except Exception:
        if ruta_imagen:
            ruta_imagen.unlink(missing_ok=True)

        mysql.connection.rollback()

        raise

    finally:

        cursor.close()

# =========================================================

# 3. PUBLICAR PRODUCTO

# PATCH /api/productos-recetas/productos/{id}/activar

# =========================================================

@productos_recetas_bp.patch(

    "/productos/<int:idproducto>/activar"

)

def publicar_producto(idproducto):

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""

            SELECT

                id,

                nombre,

                estado

            FROM productos

            WHERE id = %s

            FOR UPDATE

        """, (idproducto,))

        producto = cursor.fetchone()

        if not producto:

            mysql.connection.rollback()

            return respuesta_error(

                "El producto seleccionado no existe",

                404

            )

        cursor.execute("""

            SELECT r.id

            FROM recetas r

            WHERE r.producto_id = %s

              AND r.activa = 1

              AND EXISTS (

                  SELECT 1

                  FROM receta_detalles rd

                  WHERE rd.receta_id = r.id

              )

            LIMIT 1

        """, (idproducto,))

        if not cursor.fetchone():

            mysql.connection.rollback()

            return respuesta_error(

                "Para publicar este producto necesitas "

                "una receta activa con ingredientes",

                409

            )

        cursor.execute("""

            UPDATE productos

            SET estado = 'Activo'

            WHERE id = %s

        """, (idproducto,))

        mysql.connection.commit()

        return jsonify({

            "exito": True,

            "mensaje": "Producto publicado correctamente",

            "idproducto": idproducto,

            "estado": "Activo"

        }), 200

    except Exception:

        mysql.connection.rollback()

        raise

    finally:

        cursor.close()

# =========================================================

# 4. CONSULTAR RECETAS

# GET /api/productos-recetas/recetas

# =========================================================

@productos_recetas_bp.get("/recetas")

def listar_recetas():

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""

            SELECT

                r.*,

                r.id AS idreceta,

                r.producto_id AS idproducto,

                p.nombre AS producto,

                p.aroma,

                p.presentacion,

                CONCAT(

                    p.nombre,

                    ' - Versión ',

                    r.version,

                    ' (ID ',

                    r.id,

                    ')'

                ) AS nombre_receta,

                (

                    SELECT COUNT(*)

                    FROM receta_detalles rd

                    WHERE rd.receta_id = r.id

                ) AS total_ingredientes

            FROM recetas r

            INNER JOIN productos p

                ON p.id = r.producto_id

            ORDER BY r.id DESC

        """)

        recetas = cursor.fetchall()

        return jsonify({

            "exito": True,

            "recetas": serializar(recetas)

        }), 200

    finally:

        cursor.close()

# =========================================================

# 5. CONSULTAR DETALLE DE UNA RECETA

# GET /api/productos-recetas/recetas/{id}

# =========================================================

@productos_recetas_bp.get(

    "/recetas/<int:idreceta>"

)

def detalle_receta(idreceta):

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""

            SELECT

                r.*,

                r.id AS idreceta,

                r.producto_id AS idproducto,

                p.nombre AS producto

            FROM recetas r

            INNER JOIN productos p

                ON p.id = r.producto_id

            WHERE r.id = %s

        """, (idreceta,))

        receta = cursor.fetchone()

        if not receta:

            return respuesta_error(

                "Receta no encontrada",

                404

            )

        cursor.execute("""

            SELECT

                rd.*,

                rd.id AS iddetalle,

                rd.material_id AS idmaterial,

                rd.cantidad_por_vela AS cantidad_por_unidad,

                m.nombre AS material,

                m.categoria,

                m.unidad_base,

                m.costo_unitario_promedio AS costo_unitario

            FROM receta_detalles rd

            INNER JOIN materiales m

                ON m.id = rd.material_id

            WHERE rd.receta_id = %s

            ORDER BY rd.id

        """, (idreceta,))

        ingredientes = cursor.fetchall()

        total = Decimal("0")

        completo = bool(ingredientes)

        for i in ingredientes:

            unidad = i["unidad"]

            costo = i["costo_unitario"]

            if unidad not in COMPATIBLES.get(i["unidad_base"], set()) or costo is None:

                i["subtotal"] = None

                completo = False

                continue

            cantidad = Decimal(str(i["cantidad_por_vela"])) * FACTORES[unidad]

            i["subtotal"] = (cantidad * Decimal(str(costo))).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)

            total += i["subtotal"]

        receta["costo_materiales_estimado"] = total if completo else None

        receta["total_ingredientes"] = len(ingredientes)

        return jsonify({

            "exito": True,

            "receta": serializar(receta),

            "ingredientes": serializar(ingredientes)

        }), 200

    finally:

        cursor.close()

# =========================================================

# 6. CREAR RECETA CON INGREDIENTES

# POST /api/productos-recetas/recetas

# =========================================================

@productos_recetas_bp.post("/recetas")

def crear_receta():

    datos = request.get_json(silent=True) or {}

    try:

        producto_id = positivo_entero(

            datos.get("producto_id"),

            "Producto"

        )

        version = positivo_entero(

            datos.get("version"),

            "Versión"

        )

        ingredientes = ingredientes_validados(

            datos.get("ingredientes")

        )

    except ValueError as error:

        return respuesta_error(str(error), 400)

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""

            SELECT id

            FROM productos

            WHERE id = %s

            FOR UPDATE

        """, (producto_id,))

        if not cursor.fetchone():

            mysql.connection.rollback()

            return respuesta_error(

                "El producto seleccionado no existe",

                404

            )

        cursor.execute("""

            SELECT id

            FROM recetas

            WHERE producto_id = %s

              AND version = %s

        """, (producto_id, version))

        if cursor.fetchone():

            mysql.connection.rollback()

            return respuesta_error(

                "Ya existe esa versión de receta "

                "para el producto seleccionado",

                409

            )

        try:

            costo = verificar_materiales_y_costo(

                cursor,

                ingredientes

            )

            validar_precision(

                costo,

                4,

                "999999.9999",

                "Costo estimado"

            )

        except ValueError as error:

            mysql.connection.rollback()

            return respuesta_error(str(error), 400)

        cursor.execute("""

            INSERT INTO recetas (

                producto_id,

                version,

                descripcion,

                costo_materiales_estimado,

                activa

            )

            VALUES (%s, %s, %s, %s, 0)

        """, (

            producto_id,

            version,

            datos.get("descripcion") or None,

            str(costo)

        ))

        receta_id = cursor.lastrowid

        for material_id, cantidad, unidad in ingredientes:

            cursor.execute("""

                INSERT INTO receta_detalles (

                    receta_id,

                    material_id,

                    cantidad_por_vela,

                    unidad

                )

                VALUES (%s, %s, %s, %s)

            """, (

                receta_id,

                material_id,

                str(cantidad),

                unidad

            ))

        mysql.connection.commit()

        return jsonify({

            "exito": True,

            "mensaje": (

                "Receta creada correctamente. "

                "Ahora puedes activarla."

            ),

            "id": receta_id,

            "idreceta": receta_id,

            "costo_materiales_estimado": str(costo),

            "activa": 0

        }), 201

    except IntegrityError:

        mysql.connection.rollback()

        return respuesta_error(

            "Conflicto al guardar la receta. "

            "Revisa la versión y los materiales.",

            409

        )

    except Exception:

        mysql.connection.rollback()

        raise

    finally:

        cursor.close()

# =========================================================

# 7. AGREGAR INGREDIENTES A RECETA EXISTENTE

# POST /api/productos-recetas/recetas/{id}/ingredientes

# =========================================================

@productos_recetas_bp.post(

    "/recetas/<int:idreceta>/ingredientes"

)

def agregar_ingredientes(idreceta):

    datos = request.get_json(silent=True) or {}

    try:

        ingredientes = ingredientes_validados(

            datos.get("ingredientes")

        )

    except ValueError as error:

        return respuesta_error(str(error), 400)

    cursor = mysql.connection.cursor()

    try:

        cursor.execute("""

            SELECT

                id,

                producto_id,

                version

            FROM recetas

            WHERE id = %s

            FOR UPDATE

        """, (idreceta,))

        receta = cursor.fetchone()

        if not receta:

            mysql.connection.rollback()

            return respuesta_error(

                "La receta seleccionada no existe",

                404

            )

        # No modificar una receta que ya se utilizó

        # en producción con consumos registrados.

        cursor.execute("""

            SELECT 1

            FROM ordenes_produccion o

            INNER JOIN produccion_consumos pc

                ON pc.orden_id = o.id

            WHERE o.receta_id = %s

            LIMIT 1

        """, (idreceta,))

        if cursor.fetchone():

            mysql.connection.rollback()

            return respuesta_error(

                "Esta receta ya se utilizó en producción. "

                "Debes crear una nueva versión.",

                409

            )

        cursor.execute("""

            SELECT material_id

            FROM receta_detalles

            WHERE receta_id = %s

        """, (idreceta,))

        materiales_existentes = {

            int(fila["material_id"])

            for fila in cursor.fetchall()

        }

        for material_id, _, _ in ingredientes:

            if material_id in materiales_existentes:

                mysql.connection.rollback()

                return respuesta_error(

                    f"El material {material_id} "

                    "ya está registrado en esta receta",

                    409

                )

        try:

            verificar_materiales_y_costo(

                cursor,

                ingredientes

            )

        except ValueError as error:

            mysql.connection.rollback()

            return respuesta_error(str(error), 400)

        for material_id, cantidad, unidad in ingredientes:

            cursor.execute("""

                INSERT INTO receta_detalles (

                    receta_id,

                    material_id,

                    cantidad_por_vela,

                    unidad

                )

                VALUES (%s, %s, %s, %s)

            """, (

                idreceta,

                material_id,

                str(cantidad),

                unidad

            ))

        try:

            costo_actualizado = recalcular_costo(

                cursor,

                idreceta

            )

            validar_precision(

                costo_actualizado,

                4,

                "999999.9999",

                "Costo estimado"

            )

        except ValueError as error:

            mysql.connection.rollback()

            return respuesta_error(str(error), 400)

        cursor.execute("""

            UPDATE recetas

            SET costo_materiales_estimado = %s

            WHERE id = %s

        """, (

            str(costo_actualizado),

            idreceta

        ))

        mysql.connection.commit()

        return jsonify({

            "exito": True,

            "mensaje": (

                "Ingredientes agregados correctamente "

                "a la receta existente"

            ),

            "idreceta": idreceta,

            "ingredientes_agregados": len(ingredientes),

            "costo_materiales_estimado": str(

                costo_actualizado

            )

        }), 201

    except IntegrityError:

        mysql.connection.rollback()

        return respuesta_error(

            "Conflicto al agregar los ingredientes",

            409

        )

    except Exception:

        mysql.connection.rollback()

        raise

    finally:

        cursor.close()

# =========================================================

# 8. ACTIVAR RECETA

# PATCH /api/productos-recetas/recetas/{id}/vigente

# =========================================================

@productos_recetas_bp.patch(

    "/recetas/<int:idreceta>/vigente"

)

def activar_receta(idreceta):

    cursor = mysql.connection.cursor()

    try:

        # Buscar receta

        cursor.execute("""

            SELECT

                id,

                producto_id,

                version,

                activa

            FROM recetas

            WHERE id = %s

        """, (idreceta,))

        receta = cursor.fetchone()

        if not receta:

            return respuesta_error(

                "La receta seleccionada no existe",

                404

            )

        producto_id = receta["producto_id"]

        # Bloquear el producto para evitar

        # activaciones simultáneas.

        cursor.execute("""

            SELECT

                id,

                nombre

            FROM productos

            WHERE id = %s

            FOR UPDATE

        """, (producto_id,))

        producto = cursor.fetchone()

        if not producto:

            mysql.connection.rollback()

            return respuesta_error(

                "El producto asociado no existe",

                404

            )

        # Verificar ingredientes

        cursor.execute("""

            SELECT COUNT(*) AS total

            FROM receta_detalles

            WHERE receta_id = %s

        """, (idreceta,))

        resultado = cursor.fetchone()

        total_ingredientes = resultado["total"]

        if total_ingredientes == 0:

            mysql.connection.rollback()

            return respuesta_error(

                "No puedes activar esta receta porque "

                "todavía no tiene ingredientes. "

                "Agrégalos primero en el módulo 4.",

                409

            )

        # Desactivar otras versiones

        cursor.execute("""

            UPDATE recetas

            SET activa = 0

            WHERE producto_id = %s

              AND id <> %s

        """, (producto_id, idreceta))

        # Activar receta seleccionada

        cursor.execute("""

            UPDATE recetas

            SET activa = 1

            WHERE id = %s

        """, (idreceta,))

        mysql.connection.commit()

        return jsonify({

            "exito": True,

            "mensaje": (

                f"Receta activada correctamente: "

                f"{producto['nombre']} - "

                f"Versión {receta['version']}"

            ),

            "idreceta": idreceta,

            "producto_id": producto_id,

            "activa": 1

        }), 200

    except Exception:

        mysql.connection.rollback()

        raise

    finally:

        cursor.close()

# =========================================================

# 9. COMPATIBILIDAD CON RUTAS ANTERIORES

# =========================================================

@productos_recetas_bp.get("/variantes")

def variantes_compatibilidad():

    return jsonify({

        "exito": True,

        "variantes": [],

        "mensaje": (

            "Las presentaciones se registran "

            "directamente como productos"

        )

    }), 200

@productos_recetas_bp.post("/variantes")

def crear_variante_compatibilidad():

    return respuesta_error(

        "Para registrar otra presentación, "

        "crea un producto nuevo",

        409

    )

@productos_recetas_bp.patch(

    "/variantes/<int:idvariante>/activar"

)

def activar_variante_compatibilidad(idvariante):

    return respuesta_error(

        "Las variantes no se administran por separado. "

        "Debes publicar el producto correspondiente.",

        409

    )

# EDITAR PRODUCTO

@productos_recetas_bp.patch('/productos/<int:idproducto>')

def editar_producto(idproducto):

    try:
        datos, imagen = datos_producto()
    except ValueError as error:
        return respuesta_error(str(error), 400)
    ruta_imagen = None

    permitidos = {

        'nombre', 'aroma', 'categoria_aroma',

        'presentacion', 'descripcion', 'imagen_url',

        'precio_venta', 'tiempo_quemado',

        'destacado', 'estado'

    }

    cambios = {k: v for k, v in datos.items() if k in permitidos}

    if not cambios:

        return respuesta_error('No hay campos para actualizar', 400)

    try:

        for campo in ('nombre', 'aroma', 'presentacion', 'descripcion'):

            if campo in cambios and not str(cambios[campo] or '').strip():

                raise ValueError(f'{campo} es obligatorio')

        if 'precio_venta' in cambios:

            precio = decimal_valido(

                cambios['precio_venta'], 'Precio', permitir_cero=True

            )

            if precio > Decimal('99999999.99') or precio != precio.quantize(Decimal('0.01')):

                raise ValueError('Precio inválido: máximo dos decimales')

            cambios['precio_venta'] = str(precio)

        if 'destacado' in cambios:

            if cambios['destacado'] not in (0, 1, True, False, '0', '1'):

                raise ValueError('Destacado debe ser 0 o 1')

            cambios['destacado'] = int(cambios['destacado'])

        if 'estado' in cambios and cambios['estado'] not in (

            'Borrador', 'Activo', 'Inactivo'

        ):

            raise ValueError('Estado no válido')

    except ValueError as exc:

        return respuesta_error(str(exc), 400)

    conexion = mysql.connection

    cur = conexion.cursor()

    try:

        cur.execute(

            'SELECT id FROM productos WHERE id=%s FOR UPDATE',

            (idproducto,)

        )

        if not cur.fetchone():

            conexion.rollback()

            return respuesta_error('Producto no encontrado', 404)

        columnas = ', '.join(f'`{k}`=%s' for k in cambios)

        valores = list(cambios.values()) + [idproducto]

        cur.execute(

            f'UPDATE productos SET {columnas} WHERE id=%s',

            valores

        )

        if imagen:
            ruta_imagen = carpeta_imagenes() / imagen[0]
            ruta_imagen.write_bytes(imagen[1])
        conexion.commit()

        return jsonify(

            exito=True,

            mensaje='Producto actualizado correctamente'

        )

    except Exception:
        if ruta_imagen:
            ruta_imagen.unlink(missing_ok=True)

        conexion.rollback()

        raise

    finally:

        cur.close()

# ELIMINAR PRODUCTO

@productos_recetas_bp.delete('/productos/<int:idproducto>')

def eliminar_producto(idproducto):

    conexion = mysql.connection

    cur = conexion.cursor()

    try:

        cur.execute(

            'SELECT id FROM productos WHERE id=%s FOR UPDATE',

            (idproducto,)

        )

        if not cur.fetchone():

            conexion.rollback()

            return respuesta_error('Producto no encontrado', 404)

        # La base de datos protege las referencias mediante

        # claves foráneas. No eliminamos registros históricos.

        cur.execute('DELETE FROM productos WHERE id=%s', (idproducto,))

        conexion.commit()

        return jsonify(

            exito=True,

            mensaje='Producto eliminado correctamente'

        )

    except IntegrityError:

        conexion.rollback()

        return respuesta_error(

            'El producto tiene recetas, inventario, pedidos '

            'u otros registros relacionados. '

            'Elimina primero los registros de prueba que '

            'corresponda o desactiva el producto.',

            409

        )

    except Exception:

        conexion.rollback()

        raise

    finally:

        cur.close()

# EDITAR RECETA SIN HISTORIAL DE PRODUCCIÓN

@productos_recetas_bp.patch('/recetas/<int:idreceta>')

def editar_receta(idreceta):

    datos = request.get_json(silent=True) or {}

    descripcion = datos.get('descripcion')

    if descripcion is None:

        return respuesta_error('Falta la descripción', 400)

    conexion = mysql.connection

    cur = conexion.cursor()

    try:

        cur.execute(

            'SELECT id FROM recetas WHERE id=%s FOR UPDATE',

            (idreceta,)

        )

        if not cur.fetchone():

            conexion.rollback()

            return respuesta_error('Receta no encontrada', 404)

        cur.execute(

            'SELECT id FROM ordenes_produccion '

            'WHERE receta_id=%s LIMIT 1',

            (idreceta,)

        )

        if cur.fetchone():

            conexion.rollback()

            return respuesta_error(

                'La receta ya se utilizó en producción. '

                'Crea una nueva versión para modificarla.',

                409

            )

        cur.execute(

            'UPDATE recetas SET descripcion=%s WHERE id=%s',

            (str(descripcion).strip(), idreceta)

        )

        conexion.commit()

        return jsonify(

            exito=True,

            mensaje='Receta actualizada correctamente'

        )

    except Exception:

        conexion.rollback()

        raise

    finally:

        cur.close()

# ELIMINAR RECETA SIN HISTORIAL DE PRODUCCIÓN

@productos_recetas_bp.delete('/recetas/<int:idreceta>')

def eliminar_receta(idreceta):

    conexion = mysql.connection

    cur = conexion.cursor()

    try:

        cur.execute(

            'SELECT id FROM recetas WHERE id=%s FOR UPDATE',

            (idreceta,)

        )

        if not cur.fetchone():

            conexion.rollback()

            return respuesta_error('Receta no encontrada', 404)

        cur.execute(

            'SELECT id FROM ordenes_produccion '

            'WHERE receta_id=%s LIMIT 1',

            (idreceta,)

        )

        if cur.fetchone():

            conexion.rollback()

            return respuesta_error(

                'No puedes eliminar una receta utilizada '

                'en producción. Conserva su historial.',

                409

            )

        cur.execute(

            'DELETE FROM receta_detalles WHERE receta_id=%s',

            (idreceta,)

        )

        cur.execute(

            'DELETE FROM recetas WHERE id=%s',

            (idreceta,)

        )

        conexion.commit()

        return jsonify(

            exito=True,

            mensaje='Receta eliminada correctamente'

        )

    except IntegrityError:

        conexion.rollback()

        return respuesta_error(

            'La receta tiene registros relacionados '

            'y no puede eliminarse.',

            409

        )

    except Exception:

        conexion.rollback()

        raise

    finally:

        cur.close()


# Almacenamiento de fotografías de productos
import json
from flask import url_for


def carpeta_imagenes():
    carpeta = Path(current_app.instance_path) / 'uploads' / 'productos'
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta


@productos_recetas_bp.get('/imagenes/<nombre>')
def servir_imagen_producto(nombre):
    return send_from_directory(carpeta_imagenes(), nombre)


def datos_producto():
    if request.mimetype != 'multipart/form-data':
        return request.get_json(silent=True) or {}, None
    try:
        datos = json.loads(request.form.get('datos', '{}'))
    except ValueError:
        raise ValueError('Datos del producto inválidos')
    if not isinstance(datos, dict):
        raise ValueError('Datos del producto inválidos')
    archivo = request.files.get('imagen')
    if not archivo or not archivo.filename:
        return datos, None
    contenido = archivo.stream.read(5 * 1024 * 1024 + 1)
    if len(contenido) > 5 * 1024 * 1024:
        raise ValueError('La imagen supera 5 MB')
    try:
        with Image.open(BytesIO(contenido)) as imagen:
            if imagen.format not in ('JPEG', 'PNG', 'WEBP') or imagen.width * imagen.height > 20000000:
                raise ValueError('Formato o dimensiones de imagen no permitidos')
            imagen = ImageOps.exif_transpose(imagen)
            imagen.thumbnail((1600, 1600))
            salida = BytesIO()
            imagen.convert('RGB').save(salida, format='JPEG', quality=90)
    except (OSError, Image.DecompressionBombError):
        raise ValueError('La imagen no es válida')
    nombre = uuid4().hex + '.jpg'
    datos['imagen_url'] = url_for('productos_recetas.servir_imagen_producto', nombre=nombre, _external=True)
    return datos, (nombre, salida.getvalue())

