
import os
from datetime import timedelta
from dotenv import load_dotenv


# ==========================================
# CARGAR VARIABLES DEL ARCHIVO .env
# ==========================================

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

load_dotenv(
    os.path.join(BASE_DIR, ".env")
)


class Config:

    # ==========================================
    # BASE DE DATOS MYSQL
    # ==========================================

    MYSQL_HOST = os.getenv(
        "DB_HOST",
        "localhost"
    )

    MYSQL_PORT = int(
        os.getenv("DB_PORT", "3306")
    )

    MYSQL_USER = os.getenv(
        "DB_USER",
        "root"
    )

    MYSQL_PASSWORD = os.getenv(
        "DB_PASSWORD",
        ""
    )

    MYSQL_DB = os.getenv(
        "DB_NAME",
        "lume"
    )

    MYSQL_CURSORCLASS = "DictCursor"

    # ==========================================
    # ANGULAR / CORS
    # ==========================================

    ANGULAR_ORIGINS = [
        origen.strip()
        for origen in os.getenv(
            "ANGULAR_ORIGINS",
            "http://localhost:4200,"
            "http://127.0.0.1:4200"
        ).split(",")
        if origen.strip()
    ]

    # ==========================================
    # CONFIGURACIÓN DE FLASK
    # ==========================================

    DEBUG = (
        os.getenv("FLASK_DEBUG", "0") == "1"
    )

    JSON_SORT_KEYS = False

    # ==========================================
    # CLAVE SECRETA
    # ==========================================

    SECRET_KEY = os.getenv(
        "FLASK_SECRET_KEY"
    )

    if not SECRET_KEY:
        raise RuntimeError(
            "ERROR: Falta FLASK_SECRET_KEY "
            "en el archivo flask/.env"
        )

    # ==========================================
    # CONFIGURACIÓN DE SESIONES
    # ==========================================

    SESSION_COOKIE_NAME = "lume_session"

    # Evita que JavaScript acceda a la cookie.
    SESSION_COOKIE_HTTPONLY = True

    # Protección frente a solicitudes entre sitios.
    SESSION_COOKIE_SAMESITE = "Lax"

    # Desarrollo local: HTTP.
    # Producción: HTTPS obligatorio.
    SESSION_COOKIE_SECURE = (
        os.getenv(
            "FLASK_ENVIRONMENT",
            "development"
        ).lower() == "production"
    )

    # Duración de la sesión: 2 horas.
    PERMANENT_SESSION_LIFETIME = timedelta(
        hours=2
    )

    # No renovar la cookie en cada petición.
    SESSION_REFRESH_EACH_REQUEST = False

    # ==========================================
    # SEGURIDAD ADICIONAL
    # ==========================================

    # Limitar el tamaño de las peticiones a 2 MB.
    MAX_CONTENT_LENGTH = 2 * 1024 * 1024

    # No revelar la estructura interna
    # de los errores HTTP en producción.
    PROPAGATE_EXCEPTIONS = None
