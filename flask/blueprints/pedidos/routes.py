

from flask import Blueprint, jsonify, request, session

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from uuid import uuid4

from functools import wraps

from hmac import compare_digest

from MySQLdb import IntegrityError



from database import mysql

from utils import respuesta_error, serializar





# ==================================================

# CONFIGURACIÓN

# ==================================================



pedidos_bp = Blueprint(

    "pedidos",

    __name__,

    url_prefix="/api/pedidos"

)



COSTO_ENVIO_ESTANDAR = Decimal("79.00")

METODO_PAGO_DEMO = "tarjeta_demo"



ESTADOS_PEDIDO = [

    "Pendiente de pago",

    "Pagado",

    "En preparación",

    "Enviado",

    "Entregado"

]



ESTADOS_FINALES = ("Entregado", "Cancelado")



DOS_DECIMALES = Decimal("0.01")





def dinero(valor):

    return Decimal(str(valor)).quantize(

        DOS_DECIMALES,

        rounding=ROUND_HALF_UP

    )





# ==================================================

# SEGURIDAD Y AUTENTICACIÓN

# ==================================================



def usuario_actual():

    return session.get("usuario_id")





def verificar_csrf():

    recibido = request.headers.get("X-CSRF-Token", "")

    esperado = session.get("csrf_token", "")



    if not recibido or not esperado:

        return False



    return compare_digest(str(recibido), str(esperado))





def obtener_identidad(cur):

    usuario_id = usuario_actual()



    if not usuario_id:

        return None



    cur.execute("""

        SELECT

            u.id,

            u.estado,

            u.rol_id,

            r.nombre AS rol,

            c.id AS cliente_id

        FROM usuarios u

        JOIN roles r ON r.id = u.rol_id

        LEFT JOIN clientes c ON c.usuario_id = u.id

        WHERE u.id = %s

        LIMIT 1

    """, (usuario_id,))



    return cur.fetchone()





def es_administrativo(identidad):



    return bool(

        identidad

        and identidad["estado"] == "Activo"

        and identidad["rol_id"] == 1

    )





def es_cliente(identidad):



    return bool(

        identidad

        and identidad["estado"] == "Activo"

        and identidad["rol_id"] == 4

        and identidad["cliente_id"] is not None

    )



def requerir_administrativo(funcion):



    @wraps(funcion)

    def decorador(*args, **kwargs):

        if not usuario_actual():

            return respuesta_error(

                "Debes iniciar sesión",

                401

            )



        cur = mysql.connection.cursor()



        try:

            identidad = obtener_identidad(cur)



            if not es_administrativo(identidad):

                return respuesta_error(

                    "No tienes permiso para esta operación",

                    403

                )

        finally:

            cur.close()



        return funcion(*args, **kwargs)



    return decorador





def obtener_pedido_autorizado(cur, idpedido):

    identidad = obtener_identidad(cur)



    if not identidad:

        return None, None, 401



    cur.execute("""

        SELECT *

        FROM pedidos

        WHERE id = %s

    """, (idpedido,))



    pedido = cur.fetchone()



    if not pedido:

        return identidad, None, 404



    autorizado = (

        es_administrativo(identidad)

        or (

            es_cliente(identidad)

            and pedido["cliente_id"] == identidad["cliente_id"]

        )

    )



    if not autorizado:

        return identidad, None, 403



    return identidad, pedido, 200





# ==================================================

# 1. LISTAR PEDIDOS - ADMINISTRACIÓN

# ==================================================



@pedidos_bp.get("")

@requerir_administrativo

def listar_pedidos():



    cur = mysql.connection.cursor()



    try:

        cur.execute("""

            SELECT

                p.*,

                p.id AS idpedido,

                u.nombre_completo AS cliente

            FROM pedidos p

            LEFT JOIN clientes c

                ON c.id = p.cliente_id

            LEFT JOIN usuarios u

                ON u.id = c.usuario_id

            ORDER BY p.id DESC

        """)



        pedidos = cur.fetchall()



        return jsonify({

            "exito": True,

            "pedidos": serializar(pedidos)

        }), 200



    finally:

        cur.close()





# ==================================================

# 2. CREAR PEDIDO DESDE EL CARRITO

# ==================================================



@pedidos_bp.post("")

def crear_pedido():



    # ----------------------------------------------

    # AUTENTICACIÓN

    # ----------------------------------------------



    if not usuario_actual():

        return respuesta_error(

            "Debes iniciar sesión como cliente para comprar",

            401

        )



    if not verificar_csrf():

        return respuesta_error(

            "Token de seguridad inválido",

            403

        )



    datos = request.get_json(silent=True)



    if not isinstance(datos, dict):

        return respuesta_error(

            "Datos del pedido inválidos",

            400

        )



    entrega = datos.get("cliente")

    items = datos.get("items")

    metodo_pago = datos.get("metodo_pago")



    if metodo_pago != METODO_PAGO_DEMO:

        return respuesta_error(

            "Selecciona el pago con tarjeta de demostración",

            400

        )



    if not isinstance(entrega, dict):

        return respuesta_error(

            "Faltan los datos de entrega",

            400

        )



    if not isinstance(items, list) or not items:

        return respuesta_error(

            "Tu carrito está vacío",

            400

        )



    if len(items) > 100:

        return respuesta_error(

            "Demasiados productos en el carrito",

            400

        )



    # ----------------------------------------------

    # DATOS DE ENTREGA

    # ----------------------------------------------



    nombre = str(entrega.get("nombre") or "").strip()

    correo = str(entrega.get("correo") or "").strip().lower()

    telefono = str(entrega.get("telefono") or "").strip()

    calle = str(entrega.get("calle") or "").strip()

    numero = str(entrega.get("numero") or "").strip()

    colonia = str(entrega.get("colonia") or "").strip()

    ciudad = str(entrega.get("ciudad") or "").strip()

    estado = str(entrega.get("estado") or "").strip()

    codigo_postal = str(

        entrega.get("codigo_postal") or ""

    ).strip()



    if not all((

        nombre,

        correo,

        telefono,

        calle,

        ciudad,

        estado,

        codigo_postal

    )):

        return respuesta_error(

            "Completa los datos obligatorios de entrega",

            400

        )



    if (

        len(nombre) > 150

        or len(correo) > 150

        or len(telefono) > 30

        or len(ciudad) > 100

        or len(estado) > 100

        or len(codigo_postal) > 10

        or len(calle) > 255

        or len(numero) > 30

        or len(colonia) > 100

        or "@" not in correo

    ):

        return respuesta_error(

            "Revisa los datos de entrega",

            400

        )



    direccion = ", ".join(

        parte for parte in (calle, numero, colonia)

        if parte

    )



    # ----------------------------------------------

    # VALIDAR CANTIDADES

    # ----------------------------------------------



    cantidades = {}



    for item in items:



        if not isinstance(item, dict):

            return respuesta_error(

                "Producto inválido",

                400

            )



        producto_id = item.get("producto_id")

        cantidad = item.get("cantidad")



        if (

            type(producto_id) is not int

            or type(cantidad) is not int

            or producto_id <= 0

            or cantidad <= 0

            or cantidad > 1000

        ):

            return respuesta_error(

                "Producto o cantidad inválida",

                400

            )



        cantidades[producto_id] = (

            cantidades.get(producto_id, 0) + cantidad

        )



        if cantidades[producto_id] > 1000:

            return respuesta_error(

                "Cantidad solicitada demasiado alta",

                400

            )



    # ----------------------------------------------

    # TRANSACCIÓN EN MYSQL

    # ----------------------------------------------



    cur = mysql.connection.cursor()



    try:

        identidad = obtener_identidad(cur)



        if not es_cliente(identidad):

            mysql.connection.rollback()



            return respuesta_error(

                "Debes utilizar una cuenta de cliente activa",

                403

            )



        cliente_id = identidad["cliente_id"]

        usuario_id = identidad["id"]



        detalles = []

        subtotal = Decimal("0.00")



        # ------------------------------------------

        # CONSULTAR PRECIOS E INVENTARIO

        # ------------------------------------------



        for producto_id in sorted(cantidades):



            cantidad = cantidades[producto_id]



            cur.execute("""

                SELECT

                    id,

                    nombre,

                    precio_venta,

                    estado

                FROM productos

                WHERE id = %s

            """, (producto_id,))



            producto = cur.fetchone()



            if not producto:

                mysql.connection.rollback()



                return respuesta_error(

                    "Uno de los productos no existe",

                    404

                )



            if producto["estado"] != "Activo":

                mysql.connection.rollback()



                return respuesta_error(

                    f"{producto['nombre']} no está disponible",

                    409

                )



            cur.execute("""

                SELECT

                    id,

                    cantidad_fisica,

                    cantidad_reservada

                FROM inventario_terminado

                WHERE producto_id = %s

                FOR UPDATE

            """, (producto_id,))



            inventario = cur.fetchone()



            if not inventario:

                mysql.connection.rollback()



                return respuesta_error(

                    f"No hay inventario para {producto['nombre']}",

                    409

                )



            fisica = int(inventario["cantidad_fisica"])

            reservada = int(inventario["cantidad_reservada"])

            disponible = fisica - reservada



            if disponible < cantidad:

                mysql.connection.rollback()



                return respuesta_error(

                    f"Existencias insuficientes de "

                    f"{producto['nombre']}. "

                    f"Disponibles: {disponible}",

                    409

                )



            try:

                precio = dinero(producto["precio_venta"])

            except (InvalidOperation, TypeError, ValueError):

                mysql.connection.rollback()



                return respuesta_error(

                    "Precio de producto inválido",

                    500

                )



            if not precio.is_finite() or precio <= 0:

                mysql.connection.rollback()



                return respuesta_error(

                    "Precio de producto inválido",

                    500

                )



            importe = dinero(precio * cantidad)

            subtotal += importe



            detalles.append({

                "producto_id": producto_id,

                "cantidad": cantidad,

                "precio": precio,

                "subtotal": importe,

                "inventario_id": inventario["id"],

                "fisica": fisica,

                "reservada": reservada

            })



        # ------------------------------------------

        # CALCULAR TOTAL

        # ------------------------------------------



        subtotal = dinero(subtotal)

        descuento = Decimal("0.00")

        costo_envio = COSTO_ENVIO_ESTANDAR



        total = dinero(

            subtotal - descuento + costo_envio

        )



        if total > Decimal("99999999.99"):

            mysql.connection.rollback()



            return respuesta_error(

                "El importe supera el máximo permitido",

                400

            )



        numero_pedido = (

            "LUM-" + uuid4().hex[:20].upper()

        )



        # ------------------------------------------

        # REGISTRAR PEDIDO

        # ------------------------------------------



        cur.execute("""

            INSERT INTO pedidos (

                numero_pedido,

                cliente_id,

                subtotal,

                descuento,

                costo_envio,

                total,

                estado_pago,

                estado_pedido,

                nombre_destinatario,

                correo_destinatario,

                telefono_destinatario,

                direccion_envio,

                ciudad_envio,

                estado_envio,

                codigo_postal

            )

            VALUES (

                %s, %s, %s, %s, %s,

                %s, %s, %s, %s, %s,

                %s, %s, %s, %s, %s

            )

        """, (

            numero_pedido,

            cliente_id,

            subtotal,

            descuento,

            costo_envio,

            total,

            "Pagado",

            "Pagado",

            nombre,

            correo,

            telefono,

            direccion,

            ciudad,

            estado,

            codigo_postal

        ))



        idpedido = cur.lastrowid



        # ------------------------------------------

        # DETALLES Y RESERVAS DE INVENTARIO

        # ------------------------------------------



        for detalle in detalles:



            producto_id = detalle["producto_id"]

            cantidad = detalle["cantidad"]



            cur.execute("""

                INSERT INTO pedido_detalles (

                    pedido_id,

                    producto_id,

                    cantidad,

                    precio_unitario,

                    subtotal

                )

                VALUES (%s, %s, %s, %s, %s)

            """, (

                idpedido,

                producto_id,

                cantidad,

                detalle["precio"],

                detalle["subtotal"]

            ))



            nueva_reserva = detalle["reservada"] + cantidad



            cur.execute("""

                UPDATE inventario_terminado

                SET

                    cantidad_reservada = %s,

                    fecha_actualizacion = NOW()

                WHERE id = %s

            """, (

                nueva_reserva,

                detalle["inventario_id"]

            ))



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

                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)

            """, (

                producto_id,

                "Reserva por pedido",

                cantidad,

                detalle["fisica"],

                nueva_reserva,

                idpedido,

                "Reserva de inventario por pedido",

                usuario_id

            ))



        # ------------------------------------------

        # REGISTRAR PAGO SIMULADO

        # ------------------------------------------



        referencia_demo = (

            "TXN-DEMO-" + uuid4().hex[:24].upper()

        )



        cur.execute("""

            INSERT INTO pagos (

                pedido_id,

                monto,

                metodo,

                transaccion_referencia,

                estado

            )

            VALUES (%s, %s, %s, %s, %s)

        """, (

            idpedido,

            total,

            "Tarjeta (Sandbox)",

            referencia_demo,

            "Aprobado"

        ))



        # ------------------------------------------

        # CONFIRMAR TODA LA COMPRA

        # ------------------------------------------



        mysql.connection.commit()



        return jsonify({

            "exito": True,

            "mensaje": (

                "¡Compra de demostración confirmada! "

                "Tu pedido se registró correctamente."

            ),

            "idpedido": idpedido,

            "folio": numero_pedido,

            "subtotal": float(subtotal),

            "descuento": float(descuento),

            "costo_envio": float(costo_envio),

            "total": float(total),

            "estado_pago": "Pagado",

            "estado_pedido": "Pagado",

            "pago_simulado": True,

            "metodo_pago": METODO_PAGO_DEMO

        }), 201



    except IntegrityError:

        mysql.connection.rollback()



        return respuesta_error(

            "No se pudo registrar el pedido. "

            "Verifica los datos y el inventario.",

            409

        )



    except Exception:

        mysql.connection.rollback()

        raise



    finally:

        cur.close()





# ==================================================

# 3. CONSULTAR PEDIDO Y DETALLES

# ==================================================



@pedidos_bp.get("/<int:idpedido>")

def obtener_pedido(idpedido):



    cur = mysql.connection.cursor()



    try:

        identidad, pedido, codigo = obtener_pedido_autorizado(

            cur, idpedido

        )



        if codigo != 200:

            return respuesta_error(

                "No puedes consultar este pedido"

                if codigo == 403

                else "Pedido no encontrado"

                if codigo == 404

                else "Debes iniciar sesión",

                codigo

            )



        cur.execute("""

            SELECT

                d.*,

                d.id AS iddetalle,

                pr.nombre AS producto,

                pr.presentacion,
            pr.imagen_url

            FROM pedido_detalles d

            LEFT JOIN productos pr ON pr.id = d.producto_id

            WHERE d.pedido_id = %s

            ORDER BY d.id

        """, (idpedido,))



        detalles = cur.fetchall()

        pagos = []

        envios = []



        if es_administrativo(identidad):



            cur.execute("""

                SELECT *

                FROM pagos

                WHERE pedido_id = %s

                ORDER BY id DESC

            """, (idpedido,))



            pagos = cur.fetchall()



            cur.execute("""

                SELECT *

                FROM envios

                WHERE pedido_id = %s

                ORDER BY id DESC

            """, (idpedido,))



            envios = cur.fetchall()



        return jsonify({

            "exito": True,

            "pedido": serializar(pedido),

            "detalles": serializar(detalles),

            "pagos": serializar(pagos),

            "envios": serializar(envios)

        }), 200



    finally:

        cur.close()





# ==================================================

# 4. SEGUIMIENTO DEL PEDIDO

# ==================================================



@pedidos_bp.get("/<int:idpedido>/seguimiento")

def consultar_seguimiento(idpedido):



    cur = mysql.connection.cursor()



    try:

        identidad, pedido, codigo = obtener_pedido_autorizado(

            cur, idpedido

        )



        if codigo != 200:

            return respuesta_error(

                "No puedes consultar este seguimiento"

                if codigo == 403

                else "Pedido no encontrado"

                if codigo == 404

                else "Debes iniciar sesión",

                codigo

            )



        cur.execute("""

            SELECT

                e.*,

                e.id AS idseguimiento,

                e.estado AS estatus,

                e.fecha_envio AS fecha

            FROM envios e

            WHERE e.pedido_id = %s

            ORDER BY e.id DESC

        """, (idpedido,))



        seguimiento = cur.fetchall()



        return jsonify({

            "exito": True,

            "seguimiento": serializar(seguimiento)

        }), 200



    finally:

        cur.close()





# ==================================================

# 5. DEVOLUCIONES

# ==================================================



@pedidos_bp.get("/devoluciones")

@requerir_administrativo

def listar_devoluciones():



    return jsonify({

        "exito": True,

        "devoluciones": [],

        "mensaje": (

            "No existe un registro independiente "

            "de devoluciones en la base actual."

        )

    }), 200





# ==================================================

# 6. ACTUALIZAR ESTADO DEL PEDIDO

# ==================================================



@pedidos_bp.patch("/<int:idpedido>/estado")

@requerir_administrativo

def actualizar_estado_pedido(idpedido):



    if not verificar_csrf():

        return respuesta_error(

            "Token de seguridad inválido",

            403

        )



    datos = request.get_json(silent=True)



    if not isinstance(datos, dict):

        return respuesta_error(

            "Datos enviados inválidos",

            400

        )



    nuevo_estado = datos.get("estado_pedido")



    confirmar_pago = (

        datos.get("confirmar_pago_simulado") is True

    )



    estados_validos = (

        "Pagado",

        "En preparación",

        "Enviado",

        "Entregado",

        "Cancelado"

    )



    if nuevo_estado not in estados_validos:

        return respuesta_error(

            "Estado de pedido inválido",

            400

        )



    cur = mysql.connection.cursor()



    try:

        identidad = obtener_identidad(cur)



        if not es_administrativo(identidad):

            mysql.connection.rollback()



            return respuesta_error(

                "No tienes permiso para modificar pedidos",

                403

            )



        # ------------------------------------------

        # BLOQUEAR PEDIDO

        # ------------------------------------------



        cur.execute("""

            SELECT

                id,

                numero_pedido,

                estado_pedido,

                estado_pago,

                total

            FROM pedidos

            WHERE id = %s

            FOR UPDATE

        """, (idpedido,))



        pedido = cur.fetchone()



        if not pedido:

            mysql.connection.rollback()



            return respuesta_error(

                "Pedido no encontrado",

                404

            )



        estado_anterior = pedido["estado_pedido"]

        pago_anterior = pedido["estado_pago"]



        if estado_anterior == nuevo_estado:

            mysql.connection.rollback()



            return respuesta_error(

                "El pedido ya tiene ese estado",

                409

            )



        if estado_anterior in ESTADOS_FINALES:

            mysql.connection.rollback()



            return respuesta_error(

                "No se puede modificar un pedido finalizado",

                409

            )



        if estado_anterior not in ESTADOS_PEDIDO:

            mysql.connection.rollback()



            return respuesta_error(

                "El pedido tiene un estado no reconocido",

                409

            )



        # ------------------------------------------

        # VALIDAR TRANSICIÓN

        # ------------------------------------------



        if nuevo_estado != "Cancelado":



            indice_actual = ESTADOS_PEDIDO.index(

                estado_anterior

            )



            indice_nuevo = ESTADOS_PEDIDO.index(

                nuevo_estado

            )



            if indice_nuevo <= indice_actual:

                mysql.connection.rollback()



                return respuesta_error(

                    "No se permite retroceder el estado",

                    409

                )



        # ------------------------------------------

        # VALIDAR PAGO

        # ------------------------------------------



        if (

            pago_anterior in ("Fallido", "Reembolsado")

            and nuevo_estado != "Cancelado"

        ):

            mysql.connection.rollback()



            return respuesta_error(

                "Un pago fallido o reembolsado "

                "no permite continuar",

                409

            )



        if (

            nuevo_estado == "Cancelado"

            and estado_anterior == "Enviado"

        ):

            mysql.connection.rollback()



            return respuesta_error(

                "Un pedido enviado requiere una devolución",

                409

            )



        if (

            nuevo_estado == "Cancelado"

            and pago_anterior == "Pagado"

        ):

            mysql.connection.rollback()



            return respuesta_error(

                "Primero debes gestionar el reembolso",

                409

            )



        requiere_pago = nuevo_estado in (

            "Pagado",

            "En preparación",

            "Enviado",

            "Entregado"

        )



        nuevo_estado_pago = pago_anterior

        registrar_pago = False



        if requiere_pago and pago_anterior != "Pagado":



            if not confirmar_pago:

                mysql.connection.rollback()



                return respuesta_error(

                    "Debes confirmar el pago simulado",

                    409

                )



            nuevo_estado_pago = "Pagado"

            registrar_pago = True



        # ------------------------------------------

        # INVENTARIO

        # ------------------------------------------



        descontar_inventario = (

            nuevo_estado in ("Enviado", "Entregado")

            and estado_anterior not in ("Enviado", "Entregado")

        )



        liberar_reserva = (

            nuevo_estado == "Cancelado"

            and estado_anterior != "Enviado"

        )



        if descontar_inventario or liberar_reserva:



            cur.execute("""

                SELECT

                    producto_id,

                    SUM(cantidad) AS cantidad

                FROM pedido_detalles

                WHERE pedido_id = %s

                GROUP BY producto_id

                ORDER BY producto_id

            """, (idpedido,))



            detalles = cur.fetchall()



            if not detalles:

                mysql.connection.rollback()



                return respuesta_error(

                    "El pedido no tiene productos",

                    409

                )



            inventarios = []



            for detalle in detalles:



                producto_id = detalle["producto_id"]

                cantidad = int(detalle["cantidad"])



                if cantidad <= 0:

                    mysql.connection.rollback()



                    return respuesta_error(

                        "Cantidad inválida en el pedido",

                        409

                    )



                cur.execute("""

                    SELECT

                        id,

                        cantidad_fisica,

                        cantidad_reservada

                    FROM inventario_terminado

                    WHERE producto_id = %s

                    FOR UPDATE

                """, (producto_id,))



                inventario = cur.fetchone()



                if not inventario:

                    mysql.connection.rollback()



                    return respuesta_error(

                        f"No existe inventario del producto {producto_id}",

                        409

                    )



                fisica = int(inventario["cantidad_fisica"])

                reservada = int(

                    inventario["cantidad_reservada"]

                )



                if reservada < cantidad:

                    mysql.connection.rollback()



                    return respuesta_error(

                        f"No hay suficientes unidades "

                        f"reservadas del producto {producto_id}",

                        409

                    )



                if descontar_inventario and fisica < cantidad:

                    mysql.connection.rollback()



                    return respuesta_error(

                        f"No hay inventario físico suficiente "

                        f"del producto {producto_id}",

                        409

                    )



                inventarios.append({

                    "producto_id": producto_id,

                    "cantidad": cantidad,

                    "inventario_id": inventario["id"],

                    "fisica": fisica,

                    "reservada": reservada

                })



            # --------------------------------------

            # APLICAR MOVIMIENTOS

            # --------------------------------------



            for item in inventarios:



                cantidad = item["cantidad"]

                nueva_reservada = item["reservada"] - cantidad



                if descontar_inventario:

                    nueva_fisica = item["fisica"] - cantidad

                    tipo_movimiento = "Salida por despacho"

                else:

                    nueva_fisica = item["fisica"]

                    tipo_movimiento = "Liberación de reserva"



                cur.execute("""

                    UPDATE inventario_terminado

                    SET

                        cantidad_fisica = %s,

                        cantidad_reservada = %s,

                        fecha_actualizacion = NOW()

                    WHERE id = %s

                """, (

                    nueva_fisica,

                    nueva_reservada,

                    item["inventario_id"]

                ))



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

                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)

                """, (

                    item["producto_id"],

                    tipo_movimiento,

                    cantidad,

                    nueva_fisica,

                    nueva_reservada,

                    idpedido,

                    "Movimiento del pedido "

                    + str(pedido["numero_pedido"]),

                    identidad["id"]

                ))



        # ------------------------------------------

        # REGISTRAR PAGO MANUAL SIMULADO

        # ------------------------------------------



        if registrar_pago:



            referencia_demo = (

                "TXN-DEMO-ADMIN-"

                + uuid4().hex[:20].upper()

            )



            cur.execute("""

                INSERT INTO pagos (

                    pedido_id,

                    monto,

                    metodo,

                    transaccion_referencia,

                    estado

                )

                VALUES (%s, %s, %s, %s, %s)

            """, (

                idpedido,

                dinero(pedido["total"]),

                "Tarjeta (Sandbox)",

                referencia_demo,

                "Aprobado"

            ))



        # ------------------------------------------

        # ACTUALIZAR PEDIDO

        # ------------------------------------------



        cur.execute("""

            UPDATE pedidos

            SET

                estado_pedido = %s,

                estado_pago = %s,

                fecha_actualizacion = NOW()

            WHERE id = %s

        """, (

            nuevo_estado,

            nuevo_estado_pago,

            idpedido

        ))



        mysql.connection.commit()



        return jsonify({

            "exito": True,

            "mensaje": "Pedido actualizado correctamente.",

            "idpedido": idpedido,

            "numero_pedido": pedido["numero_pedido"],

            "estado_anterior": estado_anterior,

            "estado_pedido": nuevo_estado,

            "estado_pago": nuevo_estado_pago,

            "salida_inventario": descontar_inventario,

            "reserva_liberada": liberar_reserva

        }), 200



    except Exception:

        mysql.connection.rollback()

        raise



    finally:

        cur.close()
