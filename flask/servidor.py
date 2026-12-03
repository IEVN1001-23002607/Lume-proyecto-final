
import os
from datetime import timedelta

from flask import Flask, jsonify
from flask_cors import CORS

from config import Config
from database import mysql



# ==========================================
# AUTENTICACIÓN
# ==========================================

from blueprints.auth.routes import auth_bp

# ==========================================
# LOS 12 BLUEPRINTS DE LUMÉ
# ==========================================

from blueprints.proveedores.routes import proveedores_bp
from blueprints.compras.routes import compras_bp
from blueprints.inventario_mp.routes import inventario_mp_bp
from blueprints.productos_recetas.routes import productos_recetas_bp
from blueprints.produccion.routes import produccion_bp
from blueprints.calidad.routes import calidad_bp
from blueprints.inventario_pt.routes import inventario_pt_bp
from blueprints.costos.routes import costos_bp
from blueprints.catalogo.routes import catalogo_bp
from blueprints.pedidos.routes import pedidos_bp
from blueprints.clientes.routes import clientes_bp
from blueprints.dashboard.routes import dashboard_bp


def create_app():

    app = Flask(__name__)

    # ==========================================
    # CONFIGURACIÓN
    # ==========================================

    app.config.from_object(Config)

    secret_key = os.environ.get("FLASK_SECRET_KEY")

    if not secret_key:
        raise RuntimeError(
            "Falta FLASK_SECRET_KEY en las variables "
            "de entorno. Configúrala antes de iniciar Flask."
        )

    app.config["SECRET_KEY"] = secret_key

    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

    # Desarrollo local con HTTP.
    # En producción con HTTPS debe ser True.
    app.config["SESSION_COOKIE_SECURE"] = False

    app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(
        hours=2
    )

    # ==========================================
    # MYSQL
    # ==========================================

    mysql.init_app(app)

    # ==========================================
    # CORS
    # ==========================================

    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": Config.ANGULAR_ORIGINS,
                "methods": [
                    "GET",
                    "POST",
                    "PUT",
                    "PATCH",
                    "DELETE",
                    "OPTIONS"
                ],
                "allow_headers": [
                    "Content-Type",
                    "Authorization",
                    "X-CSRF-Token"
                ],
                "supports_credentials": True
            }
        }
    )

    # ==========================================
    # RUTA PRINCIPAL
    # ==========================================

    @app.get("/")
    def inicio():
        return jsonify({
            "exito": True,
            "mensaje": "Bienvenido a LUMÉ",
            "sistema": "Gestión de Velas Artesanales"
        }), 200

    # ==========================================
    # VERIFICACIÓN DEL SERVIDOR
    # ==========================================

    @app.get("/api/health")
    def health():
        return jsonify({
            "exito": True,
            "mensaje": "Servidor Flask funcionando"
        }), 200

    # ==========================================
    # REGISTRAR BLUEPRINTS
    # ==========================================

    blueprints = [
    auth_bp,
    proveedores_bp,
    compras_bp,
    inventario_mp_bp,
    productos_recetas_bp,
    produccion_bp,
    calidad_bp,
    inventario_pt_bp,
    costos_bp,
    catalogo_bp,
    pedidos_bp,
    clientes_bp,
    dashboard_bp
]

    for blueprint in blueprints:
        app.register_blueprint(blueprint)

    # ==========================================
    # RUTAS NO ENCONTRADAS
    # ==========================================

    @app.errorhandler(404)
    def no_encontrado(error):
        return jsonify({
            "exito": False,
            "mensaje": "La ruta solicitada no existe"
        }), 404

    return app


app = create_app()


if __name__ == "__main__":
    app.run(
        host="127.0.0.1",
        port=5000,
        debug=Config.DEBUG
    )
