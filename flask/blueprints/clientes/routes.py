
from flask import Blueprint, jsonify, request, session
from werkzeug.security import generate_password_hash
from MySQLdb import IntegrityError

from database import mysql
from utils import respuesta_error, serializar
from blueprints.auth.routes import csrf_valido

clientes_bp = Blueprint(
    "clientes",
    __name__,
    url_prefix="/api/clientes"
)


# ==========================================
# FUNCIONES AUXILIARES
# ==========================================

def consultar_cliente(cur, idcliente):
    cur.execute("""
        SELECT
            c.*,
            c.id AS idcliente,
            u.nombre_completo AS nombre,
            u.nombre_completo,
            u.correo,
            u.telefono,
            u.estado AS estado_usuario
        FROM clientes c
        JOIN usuarios u ON u.id = c.usuario_id
        WHERE c.id = %s
    """, (idcliente,))

    return cur.fetchone()


def obtener_acceso(cur):
    usuario_id = session.get("usuario_id")

    if not usuario_id:
        return None

    cur.execute("""
        SELECT
            u.id AS usuario_id,
            u.estado,
            r.nombre AS rol,
            c.id AS cliente_id
        FROM usuarios u
        JOIN roles r ON r.id = u.rol_id
        LEFT JOIN clientes c ON c.usuario_id = u.id
        WHERE u.id = %s
        LIMIT 1
    """, (usuario_id,))

    return cur.fetchone()



def es_administrador(acceso):

    if not acceso:

        return False

    return (
        acceso["estado"] == "Activo"
        and str(
            acceso["rol"] or ""
        ).strip().lower() == "administrador"
    )


def puede_consultar_cliente(acceso, idcliente):
    return bool(
        acceso
        and acceso["estado"] == "Activo"
        and (
            es_administrador(acceso)
            or (
                acceso["cliente_id"] is not None
                and acceso["cliente_id"] == idcliente
            )
        )
    )


# ==========================================
# CONSULTAR CLIENTES - ADMINISTRACIÓN
# ==========================================

@clientes_bp.get("")
def listar_clientes():
    cur = mysql.connection.cursor()

    try:
        acceso = obtener_acceso(cur)

        if not es_administrador(acceso):
            return respuesta_error(
                "No tienes permiso para consultar clientes",
                403
            )

        cur.execute("""
            SELECT
                c.*,
                c.id AS idcliente,
                u.nombre_completo AS nombre,
                u.nombre_completo,
                u.correo,
                u.telefono,
                u.estado AS estado_usuario
            FROM clientes c
            JOIN usuarios u ON u.id = c.usuario_id
            ORDER BY c.id DESC
        """)

        return jsonify({
            "exito": True,
            "clientes": serializar(cur.fetchall())
        }), 200

    finally:
        cur.close()


# ==========================================
# REGISTRAR CLIENTE
# ==========================================

@clientes_bp.post("")
def crear_cliente():
    datos = request.get_json(silent=True) or {}

    if not isinstance(datos, dict):
        return respuesta_error(
            "Los datos enviados no son válidos",
            400
        )

    nombre = str(datos.get("nombre") or "").strip()
    apellidos = str(datos.get("apellidos") or "").strip()
    correo = str(datos.get("correo") or "").strip().lower()
    telefono = str(datos.get("telefono") or "").strip()
    password = str(datos.get("password") or "")

    ciudad = str(datos.get("ciudad") or "").strip()
    estado = str(
        datos.get("estado_provincia") or ""
    ).strip()
    codigo_postal = str(
        datos.get("codigo_postal") or ""
    ).strip()
    direccion = str(
        datos.get("direccion_predeterminada") or ""
    ).strip()
    aroma = str(
        datos.get("aroma_favorito") or ""
    ).strip()

    if not nombre:
        return respuesta_error(
            "El nombre es obligatorio", 400
        )

    if not apellidos:
        return respuesta_error(
            "Los apellidos son obligatorios", 400
        )

    nombre_completo = f"{nombre} {apellidos}"

    if len(nombre_completo) > 150:
        return respuesta_error(
            "El nombre completo es demasiado largo",
            400
        )

    if (
        not correo
        or "@" not in correo
        or len(correo) > 150
    ):
        return respuesta_error(
            "Ingresa un correo electrónico válido",
            400
        )

    if len(telefono) > 30:
        return respuesta_error(
            "El teléfono es demasiado largo", 400
        )

    if len(password) < 8:
        return respuesta_error(
            "La contraseña debe tener al menos 8 caracteres",
            400
        )

    cur = mysql.connection.cursor()

    try:
        # Obtener el rol Cliente
        cur.execute("""
            SELECT id
            FROM roles
            WHERE LOWER(TRIM(nombre)) = 'cliente'
            LIMIT 1
        """)

        rol = cur.fetchone()

        if not rol:
            return respuesta_error(
                "No existe el rol Cliente", 400
            )

        rol_id = rol["id"]

        # Comprobar correo duplicado
        cur.execute("""
            SELECT id
            FROM usuarios
            WHERE correo = %s
        """, (correo,))

        if cur.fetchone():
            return respuesta_error(
                "Ya existe un usuario con este correo",
                409
            )

        # Crear usuario
        cur.execute("""
            INSERT INTO usuarios (
                rol_id,
                nombre_completo,
                correo,
                telefono,
                password_hash,
                estado
            )
            VALUES (%s, %s, %s, %s, %s, %s)
        """, (
            rol_id,
            nombre_completo,
            correo,
            telefono or None,
            generate_password_hash(password),
            "Activo"
        ))

        usuario_id = cur.lastrowid

        # Crear perfil de cliente
        cur.execute("""
            INSERT INTO clientes (
                usuario_id,
                apellidos,
                ciudad,
                estado_provincia,
                codigo_postal,
                direccion_predeterminada,
                aroma_favorito
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            usuario_id,
            apellidos,
            ciudad or None,
            estado or None,
            codigo_postal or None,
            direccion or None,
            aroma or None
        ))

        idcliente = cur.lastrowid

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Cliente registrado correctamente",
            "idcliente": idcliente,
            "usuario_id": usuario_id
        }), 201

    except IntegrityError:
        mysql.connection.rollback()

        return respuesta_error(
            "No se pudo registrar el cliente. "
            "Verifica que el correo no esté duplicado.",
            409
        )

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cur.close()


# ==========================================
# MIS PEDIDOS - CLIENTE AUTENTICADO
# ==========================================

@clientes_bp.get("/mis-pedidos")
def mis_pedidos():
    usuario_id = session.get("usuario_id")

    if not usuario_id:
        return respuesta_error(
            "Debes iniciar sesión para ver tus pedidos",
            401
        )

    cur = mysql.connection.cursor()

    try:
        cur.execute("""
            SELECT c.id
            FROM clientes c
            JOIN usuarios u ON u.id = c.usuario_id
            JOIN roles r ON r.id = u.rol_id
            WHERE u.id = %s
              AND u.estado = 'Activo'
              AND LOWER(TRIM(r.nombre)) = 'cliente'
            LIMIT 1
        """, (usuario_id,))

        cliente = cur.fetchone()

        if not cliente:
            return respuesta_error(
                "No se encontró una cuenta de cliente activa",
                403
            )

        cur.execute("""
            SELECT
                p.*,
                p.id AS idpedido
            FROM pedidos p
            WHERE p.cliente_id = %s
            ORDER BY p.fecha_creacion DESC, p.id DESC
        """, (cliente["id"],))

        pedidos = cur.fetchall()

        for pedido in pedidos:
            cur.execute("""
                SELECT
                    d.*,
                    d.id AS iddetalle,
                    pr.nombre AS producto,
                    pr.presentacion,
                    pr.imagen_url
                FROM pedido_detalles d
                JOIN productos pr
                    ON pr.id = d.producto_id
                WHERE d.pedido_id = %s
                ORDER BY d.id
            """, (pedido["id"],))

            pedido["detalles"] = cur.fetchall()

        return jsonify({
            "exito": True,
            "pedidos": serializar(pedidos)
        }), 200

    finally:
        cur.close()


# ==========================================
# OBTENER CLIENTE POR ID
# ==========================================

@clientes_bp.get("/<int:idcliente>")
def obtener_cliente(idcliente):
    cur = mysql.connection.cursor()

    try:
        acceso = obtener_acceso(cur)

        if not puede_consultar_cliente(acceso, idcliente):
            return respuesta_error(
                "No tienes permiso para consultar este cliente",
                403
            )

        cliente = consultar_cliente(cur, idcliente)

        if not cliente:
            return respuesta_error(
                "Cliente no encontrado", 404
            )

        return jsonify({
            "exito": True,
            "cliente": serializar(cliente)
        }), 200

    finally:
        cur.close()


# ==========================================
# DIRECCIONES DEL CLIENTE
# ==========================================

@clientes_bp.get("/<int:idcliente>/direcciones")
def direcciones_cliente(idcliente):
    cur = mysql.connection.cursor()

    try:
        acceso = obtener_acceso(cur)

        if not puede_consultar_cliente(acceso, idcliente):
            return respuesta_error(
                "No tienes permiso para consultar estas direcciones",
                403
            )

        cliente = consultar_cliente(cur, idcliente)

        if not cliente:
            return respuesta_error(
                "Cliente no encontrado", 404
            )

        direcciones = []

        if cliente["direccion_predeterminada"]:
            direcciones.append({
                "idcliente": idcliente,
                "direccion": cliente[
                    "direccion_predeterminada"
                ],
                "ciudad": cliente["ciudad"],
                "estado_provincia": cliente[
                    "estado_provincia"
                ],
                "codigo_postal": cliente[
                    "codigo_postal"
                ],
                "predeterminada": True
            })

        return jsonify({
            "exito": True,
            "direcciones": serializar(direcciones)
        }), 200

    finally:
        cur.close()


# ==========================================
# PEDIDOS DEL CLIENTE POR ID
# ==========================================

@clientes_bp.get("/<int:idcliente>/pedidos")
def pedidos_cliente(idcliente):
    cur = mysql.connection.cursor()

    try:
        acceso = obtener_acceso(cur)

        if not puede_consultar_cliente(acceso, idcliente):
            return respuesta_error(
                "No tienes permiso para consultar estos pedidos",
                403
            )

        cliente = consultar_cliente(cur, idcliente)

        if not cliente:
            return respuesta_error(
                "Cliente no encontrado", 404
            )

        cur.execute("""
            SELECT
                p.*,
                p.id AS idpedido
            FROM pedidos p
            WHERE p.cliente_id = %s
            ORDER BY p.fecha_creacion DESC
        """, (idcliente,))

        return jsonify({
            "exito": True,
            "pedidos": serializar(cur.fetchall())
        }), 200

    finally:
        cur.close()


# ==========================================
# PUNTOS DE FIDELIZACIÓN
# ==========================================

@clientes_bp.get("/<int:idcliente>/puntos")
def puntos_cliente(idcliente):
    cur = mysql.connection.cursor()

    try:
        acceso = obtener_acceso(cur)

        if not puede_consultar_cliente(acceso, idcliente):
            return respuesta_error(
                "No tienes permiso para consultar estos puntos",
                403
            )

        cliente = consultar_cliente(cur, idcliente)

        if not cliente:
            return respuesta_error(
                "Cliente no encontrado", 404
            )

        return jsonify({
            "exito": True,
            "puntos": {
                "saldo_puntos": 0
            },
            "mensaje": (
                "El sistema actual no tiene "
                "un registro de puntos de fidelización."
            )
        }), 200

    finally:
        cur.close()



# ==========================================
# EDITAR CLIENTE
# PUT /api/clientes/<idcliente>
# ==========================================

@clientes_bp.route("/<int:idcliente>", methods=["PUT"])
def actualizar_cliente(idcliente):
    datos = request.get_json(silent=True)

    if not isinstance(datos, dict):
        return respuesta_error(
            "Envía un objeto JSON válido", 400
        )

    nombre = str(datos.get("nombre") or "").strip()
    apellidos = str(datos.get("apellidos") or "").strip()
    correo = str(datos.get("correo") or "").strip().lower()
    telefono = str(datos.get("telefono") or "").strip()
    ciudad = str(datos.get("ciudad") or "").strip()
    estado = str(
        datos.get("estado_provincia") or ""
    ).strip()
    codigo_postal = str(
        datos.get("codigo_postal") or ""
    ).strip()
    direccion = str(
        datos.get("direccion_predeterminada") or ""
    ).strip()
    aroma = str(
        datos.get("aroma_favorito") or ""
    ).strip()

    nombre_completo = f"{nombre} {apellidos}".strip()

    if not nombre or not apellidos:
        return respuesta_error(
            "Nombre y apellidos son obligatorios", 400
        )

    if len(nombre_completo) > 150:
        return respuesta_error(
            "El nombre completo no puede superar 150 caracteres",
            400
        )

    if (
        not correo
        or "@" not in correo
        or len(correo) > 150
    ):
        return respuesta_error(
            "Ingresa un correo electrónico válido", 400
        )

    if len(telefono) > 30:
        return respuesta_error(
            "El teléfono es demasiado largo", 400
        )

    cur = mysql.connection.cursor()

    try:
        acceso = obtener_acceso(cur)

        if not es_administrador(acceso):
            return respuesta_error(
                "No tienes permiso para editar clientes", 403
            )

        cur.execute("""
            SELECT
                c.id,
                c.usuario_id
            FROM clientes c
            WHERE c.id = %s
            LIMIT 1
        """, (idcliente,))

        cliente = cur.fetchone()

        if not cliente:
            return respuesta_error(
                "Cliente no encontrado", 404
            )

        usuario_id = cliente["usuario_id"]

        # Verificar que el correo no pertenezca
        # a otro usuario.
        cur.execute("""
            SELECT id
            FROM usuarios
            WHERE correo = %s
              AND id <> %s
            LIMIT 1
        """, (correo, usuario_id))

        if cur.fetchone():
            return respuesta_error(
                "El correo electrónico ya está registrado "
                "por otro usuario",
                409
            )

        # Actualizar los datos de acceso/contacto.
        cur.execute("""
            UPDATE usuarios
            SET nombre_completo = %s,
                correo = %s,
                telefono = %s
            WHERE id = %s
        """, (
            nombre_completo,
            correo,
            telefono or None,
            usuario_id
        ))

        # Actualizar el perfil del cliente.
        cur.execute("""
            UPDATE clientes
            SET apellidos = %s,
                ciudad = %s,
                estado_provincia = %s,
                codigo_postal = %s,
                direccion_predeterminada = %s,
                aroma_favorito = %s
            WHERE id = %s
        """, (
            apellidos,
            ciudad or None,
            estado or None,
            codigo_postal or None,
            direccion or None,
            aroma or None,
            idcliente
        ))

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": "Cliente actualizado correctamente",
            "idcliente": idcliente
        }), 200

    except IntegrityError:
        mysql.connection.rollback()
        return respuesta_error(
            "No se pudo actualizar el cliente. "
            "Comprueba que el correo no esté duplicado.",
            409
        )

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cur.close()


# ==========================================
# ELIMINAR CLIENTE
# DELETE /api/clientes/<idcliente>
# ==========================================
# Por seguridad, se desactiva la cuenta
# en lugar de borrar sus pedidos e historial.

@clientes_bp.route("/<int:idcliente>", methods=["DELETE"])
def eliminar_cliente(idcliente):
    cur = mysql.connection.cursor()

    try:
        acceso = obtener_acceso(cur)

        if not es_administrador(acceso):
            return respuesta_error(
                "No tienes permiso para eliminar clientes", 403
            )

        cur.execute("""
            SELECT
                c.id,
                c.usuario_id,
                u.estado
            FROM clientes c
            JOIN usuarios u ON u.id = c.usuario_id
            WHERE c.id = %s
            LIMIT 1
        """, (idcliente,))

        cliente = cur.fetchone()

        if not cliente:
            return respuesta_error(
                "Cliente no encontrado", 404
            )

        if cliente["estado"] != "Activo":
            return respuesta_error(
                "Este cliente ya está desactivado", 409
            )

        # Conservar historial de pedidos y compras.
        # Solo desactivar el acceso del usuario.
        cur.execute("""
            UPDATE usuarios
            SET estado = 'Inactivo'
            WHERE id = %s
        """, (cliente["usuario_id"],))

        mysql.connection.commit()

        return jsonify({
            "exito": True,
            "mensaje": (
                "Cliente desactivado correctamente. "
                "Se conserva su historial de compras."
            ),
            "idcliente": idcliente
        }), 200

    except Exception:
        mysql.connection.rollback()
        raise

    finally:
        cur.close()
