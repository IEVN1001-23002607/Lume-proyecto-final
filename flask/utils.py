
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from flask import jsonify


def respuesta_error(mensaje, codigo=400):
    return jsonify({
        "exito": False,
        "mensaje": mensaje
    }), codigo


def numero_decimal(valor, nombre, minimo=0):
    try:
        numero = Decimal(str(valor))
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError(f"{nombre} debe ser numérico")

    if not numero.is_finite() or numero < Decimal(str(minimo)):
        raise ValueError(
            f"{nombre} debe ser mayor o igual a {minimo}"
        )

    return numero


def entero_positivo(valor, nombre):
    if isinstance(valor, bool):
        raise ValueError(f"{nombre} debe ser entero positivo")

    try:
        numero = int(valor)
    except (TypeError, ValueError):
        raise ValueError(f"{nombre} debe ser entero positivo")

    if numero <= 0 or str(valor).strip() != str(numero):
        raise ValueError(f"{nombre} debe ser entero positivo")

    return numero


def serializar(valor):
    if isinstance(valor, Decimal):
        return str(valor)

    if isinstance(valor, (date, datetime)):
        return valor.isoformat()

    if isinstance(valor, dict):
        return {
            clave: serializar(dato)
            for clave, dato in valor.items()
        }

    if isinstance(valor, (list, tuple)):
        return [serializar(dato) for dato in valor]

    return valor
