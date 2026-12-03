import secrets
from functools import wraps

from flask import (
    Blueprint,
    jsonify,
    request,
    session
)

from werkzeug.security import check_password_hash

from database import mysql


auth_bp = Blueprint(
    "auth",
    __name__,
    url_prefix="/api/auth"
)


ROL_ADMINISTRADOR = 1
ROL_CLIENTE = 4

ROLES_VALIDOS = (
    ROL_ADMINISTRADOR,
    ROL_CLIENTE
)


def respuesta_auth(mensaje, codigo):

    return jsonify({
        "exito": False,
        "mensaje": mensaje
    }), codigo


def csrf_valido():

    esperado = session.get("csrf_token")
    recibido = request.headers.get("X-CSRF-Token")

    return bool(
        esperado
        and recibido
        and secrets.compare_digest(
            esperado,
            recibido
        )
    )


def requiere_roles(*roles_permitidos):

    def decorador(funcion):

        @wraps(funcion)
        def protegida(*args, **kwargs):

            usuario_id = session.get("usuario_id")

            if not usuario_id:

                return respuesta_auth(
                    "Debes iniciar sesión",
                    401
                )

            cur = mysql.connection.cursor()

            try:

                cur.execute("""
                    SELECT rol_id, estado
                    FROM usuarios
                    WHERE id = %s
                """, (usuario_id,))

                usuario = cur.fetchone()

                if (
                    not usuario
                    or usuario["estado"] != "Activo"
                ):

                    session.clear()

                    return respuesta_auth(
                        "Sesión no válida",
                        401
                    )

                if (
                    usuario["rol_id"] not in ROLES_VALIDOS
                    or usuario["rol_id"] not in roles_permitidos
                ):

                    return respuesta_auth(
                        "No tienes permiso para acceder",
                        403
                    )

            finally:

                cur.close()

            if request.method in (
                "POST", "PUT", "PATCH", "DELETE"
            ):

                if not csrf_valido():

                    return respuesta_auth(
                        "Token de seguridad inválido",
                        403
                    )

            return funcion(*args, **kwargs)

        return protegida

    return decorador


# ==========================================
# TOKEN CSRF
# ==========================================

@auth_bp.get("/csrf")
def obtener_csrf():

    token = session.get("csrf_token")

    if not token:

        token = secrets.token_urlsafe(32)

        session["csrf_token"] = token

    respuesta = jsonify({
        "exito": True,
        "csrf_token": token
    })

    respuesta.headers["Cache-Control"] = "no-store"

    return respuesta, 200


# ==========================================
# LOGIN ÚNICO
# ==========================================

@auth_bp.post("/login")
def iniciar_sesion():

    if not csrf_valido():

        return respuesta_auth(
            "Solicitud de seguridad no válida",
            403
        )

    datos = request.get_json(silent=True)

    if not isinstance(datos, dict):

        return respuesta_auth(
            "Datos inválidos",
            400
        )

    correo = str(
        datos.get("correo") or ""
    ).strip().lower()

    password = str(
        datos.get("password") or ""
    )

    if not correo or not password:

        return respuesta_auth(
            "Ingresa tu correo y contraseña",
            400
        )

    cur = mysql.connection.cursor()

    try:

        cur.execute("""
            SELECT
                u.id,
                u.nombre_completo,
                u.correo,
                u.password_hash,
                u.estado,
                u.rol_id,
                r.nombre AS rol
            FROM usuarios u
            JOIN roles r
                ON r.id = u.rol_id
            WHERE u.correo = %s
            LIMIT 1
        """, (correo,))

        usuario = cur.fetchone()

        if (
            not usuario
            or not usuario["password_hash"]
            or not check_password_hash(
                usuario["password_hash"],
                password
            )
        ):

            return respuesta_auth(
                "Correo o contraseña incorrectos",
                401
            )

        if usuario["estado"] != "Activo":

            return respuesta_auth(
                "Esta cuenta está inactiva",
                403
            )

        if usuario["rol_id"] not in ROLES_VALIDOS:

            return respuesta_auth(
                "Esta cuenta no tiene un rol permitido",
                403
            )

        if usuario["rol_id"] == ROL_CLIENTE:

            cur.execute("""
                SELECT id
                FROM clientes
                WHERE usuario_id = %s
                LIMIT 1
            """, (usuario["id"],))

            if not cur.fetchone():

                return respuesta_auth(
                    "No existe un perfil de cliente asociado",
                    403
                )

        cur.execute("""
            UPDATE usuarios
            SET ultimo_acceso = NOW()
            WHERE id = %s
        """, (usuario["id"],))

        mysql.connection.commit()

        session.clear()

        session["usuario_id"] = usuario["id"]
        session["rol_id"] = usuario["rol_id"]

        session["csrf_token"] = (
            secrets.token_urlsafe(32)
        )

        session.permanent = True

        respuesta = jsonify({
            "exito": True,
            "mensaje": "Inicio de sesión correcto",
            "usuario": {
                "id": usuario["id"],
                "nombre": usuario["nombre_completo"],
                "correo": usuario["correo"],
                "rol_id": usuario["rol_id"],
                "rol": usuario["rol"]
            }
        })

        respuesta.headers["Cache-Control"] = "no-store"

        return respuesta, 200

    except Exception:

        mysql.connection.rollback()

        raise

    finally:

        cur.close()


# ==========================================
# CONSULTAR SESIÓN
# ==========================================

@auth_bp.get("/sesion")
def consultar_sesion():

    usuario_id = session.get("usuario_id")

    if not usuario_id:

        return respuesta_auth(
            "Debes iniciar sesión",
            401
        )

    cur = mysql.connection.cursor()

    try:

        cur.execute("""
            SELECT
                u.id,
                u.nombre_completo,
                u.correo,
                u.rol_id,
                u.estado,
                r.nombre AS rol
            FROM usuarios u
            JOIN roles r
                ON r.id = u.rol_id
            WHERE u.id = %s
        """, (usuario_id,))

        usuario = cur.fetchone()

        if (
            not usuario
            or usuario["estado"] != "Activo"
            or usuario["rol_id"] not in ROLES_VALIDOS
        ):

            session.clear()

            return respuesta_auth(
                "Sesión no válida",
                401
            )

        if usuario["rol_id"] == ROL_CLIENTE:

            cur.execute("""
                SELECT id
                FROM clientes
                WHERE usuario_id = %s
                LIMIT 1
            """, (usuario_id,))

            if not cur.fetchone():

                session.clear()

                return respuesta_auth(
                    "Perfil de cliente no válido",
                    401
                )

        respuesta = jsonify({
            "exito": True,
            "usuario": {
                "id": usuario["id"],
                "nombre": usuario["nombre_completo"],
                "correo": usuario["correo"],
                "rol_id": usuario["rol_id"],
                "rol": usuario["rol"]
            }
        })

        respuesta.headers["Cache-Control"] = "no-store"

        return respuesta, 200

    finally:

        cur.close()


# ==========================================
# CERRAR SESIÓN
# ==========================================

@auth_bp.post("/logout")
def cerrar_sesion():

    if not session.get("usuario_id"):

        return respuesta_auth(
            "Debes iniciar sesión",
            401
        )

    if not csrf_valido():

        return respuesta_auth(
            "Solicitud de seguridad no válida",
            403
        )

    session.clear()

    respuesta = jsonify({
        "exito": True,
        "mensaje": "Sesión cerrada correctamente"
    })

    respuesta.headers["Cache-Control"] = "no-store"

    return respuesta, 200