"""CRUD administrativo con nombres de tablas/columnas definidos exclusivamente en código.
No publicar sin autenticación y permisos.
"""
import logging
from flask import Blueprint, request
from database import mysql
from utils import ok, fail, body, db_error

# (primary key, columnas permitidas al escribir, columnas requeridas al crear)
TABLES = {
 'proveedores': ('idproveedor', ('nombre','contacto','telefono','correo','direccion','estatus'), ('nombre',)),
 'proveedor_materiales': ('idproveedor_material', ('idproveedor','idmaterial','precio_referencia','tiempo_entrega_dias'), ('idproveedor','idmaterial')),
 'cotizaciones': ('idcotizacion', ('idproveedor','fecha','vigencia','flete','estatus'), ('idproveedor',)),
 'cotizacion_detalles': ('iddetalle_cotizacion', ('idcotizacion','idmaterial','cantidad','precio_unitario'), ('idcotizacion','idmaterial','cantidad','precio_unitario')),
 'compras': ('idcompra', ('idproveedor','idcotizacion','fecha','flete','otros_costos','estatus'), ('idproveedor',)),
 'compra_detalles': ('iddetalle_compra', ('idcompra','idmaterial','cantidad','precio_unitario'), ('idcompra','idmaterial','cantidad','precio_unitario')),
 'recepciones_compra': ('idrecepcion', ('idcompra','fecha_recepcion','estatus','observaciones'), ('idcompra',)),
 'recepcion_detalles': ('iddetalle_recepcion', ('idrecepcion','iddetalle_compra','cantidad_recibida','cantidad_rechazada'), ('idrecepcion','iddetalle_compra')),
 'unidades_medida': ('idunidad', ('nombre','abreviatura','tipo'), ('nombre','abreviatura')),
 'materiales': ('idmaterial', ('nombre','categoria','idunidad','stock_minimo','activo'), ('nombre','idunidad')),
 'lotes_materiales': ('idlote_material', ('idmaterial','iddetalle_recepcion','codigo_lote','fecha_ingreso','fecha_caducidad','costo_unitario'), ('idmaterial','codigo_lote')),
 'productos': ('idproducto', ('sku','nombre','descripcion','estatus_venta'), ('sku','nombre')),
 'producto_variantes': ('idvariante', ('idproducto','sku_variante','aroma','presentacion','precio_venta','estatus'), ('idproducto','sku_variante')),
 'recetas': ('idreceta', ('idvariante','version','fecha_creacion','estatus','observaciones'), ('idvariante','version')),
 'receta_detalles': ('iddetalle_receta', ('idreceta','idmaterial','cantidad_por_unidad','merma_estimada_pct'), ('idreceta','idmaterial','cantidad_por_unidad')),
 'ordenes_produccion': ('idorden_produccion', ('idvariante','idreceta','cantidad_programada','fecha_inicio','fecha_fin','estatus'), ('idvariante','idreceta','cantidad_programada')),
 'lotes_produccion': ('idlote_produccion', ('idorden_produccion','codigo_lote','cantidad_fabricada','fecha_fabricacion','fecha_fin_curado','estatus'), ('idorden_produccion','codigo_lote')),
 'reservas_materiales': ('idreserva_material', ('idorden_produccion','idlote_material','cantidad_reservada','cantidad_consumida','estatus'), ('idorden_produccion','idlote_material','cantidad_reservada')),
 'etapas_produccion': ('idetapa', ('idlote_produccion','nombre_etapa','inicio','fin','observaciones'), ('idlote_produccion','nombre_etapa')),
 'inspecciones_calidad': ('idinspeccion', ('idlote_produccion','fecha','cantidad_aprobada','cantidad_rechazada','resultado','observaciones'), ('idlote_produccion',)),
 'defectos_calidad': ('iddefecto', ('idinspeccion','tipo_defecto','cantidad','descripcion'), ('idinspeccion','tipo_defecto','cantidad')),
 'empaquetados': ('idempaquetado', ('idlote_produccion','idinspeccion','fecha','cantidad_empaquetada','tiempo_minutos'), ('idlote_produccion','idinspeccion')),
 'empaquetado_materiales': ('iddetalle_empaque', ('idempaquetado','idlote_material','cantidad_consumida'), ('idempaquetado','idlote_material','cantidad_consumida')),
 'lotes_terminados': ('idlote_terminado', ('idlote_produccion','idvariante','codigo_lote','fecha_ingreso'), ('idlote_produccion','idvariante','codigo_lote')),
 'costos_produccion': ('idcosto_produccion', ('idlote_produccion','costo_materiales','costo_mano_obra','costos_indirectos','costo_total','costo_unitario'), ('idlote_produccion',)),
 'gastos': ('idgasto', ('categoria','concepto','fecha','monto','metodo_pago','observaciones'), ('categoria','concepto','fecha','monto')),
 'presupuestos': ('idpresupuesto', ('periodo_inicio','periodo_fin','categoria','monto_planeado'), ('periodo_inicio','periodo_fin','categoria','monto_planeado')),
 'historial_precios': ('idprecio', ('idvariante','precio_anterior','precio_nuevo','fecha_inicio'), ('idvariante','precio_nuevo')),
 'promociones': ('idpromocion', ('codigo','tipo_descuento','valor','fecha_inicio','fecha_fin','limite_usos','estatus'), ('codigo','tipo_descuento','valor')),
 'producto_imagenes': ('idimagen', ('idproducto','url_imagen','orden','es_principal'), ('idproducto','url_imagen')),
 'clientes': ('idcliente', ('nombre','apellidos','correo','telefono','fecha_registro','estatus'), ('nombre',)),
 'direcciones_clientes': ('iddireccion', ('idcliente','calle','numero','colonia','ciudad','estado','codigo_postal','referencias'), ('idcliente','calle','ciudad')),
 'carritos': ('idcarrito', ('idcliente','token_sesion','fecha_creacion','estatus'), ()),
 'carrito_detalles': ('iddetalle_carrito', ('idcarrito','idvariante','cantidad'), ('idcarrito','idvariante','cantidad')),
 'pedidos': ('idpedido', ('idcliente','iddireccion','fecha','subtotal','descuento','costo_envio','total','estatus','destinatario','direccion_envio'), ('idcliente',)),
 'pedido_detalles': ('iddetalle_pedido', ('idpedido','idvariante','cantidad','precio_unitario','descuento','subtotal'), ('idpedido','idvariante','cantidad')),
 'pagos': ('idpago', ('idpedido','proveedor_pago','referencia_externa','monto','fecha','estatus'), ('idpedido',)),
 'envios': ('idenvio', ('idpedido','paqueteria','numero_guia','costo_envio','fecha_envio','fecha_entrega','estatus'), ('idpedido',)),
 'seguimiento_envios': ('idseguimiento', ('idenvio','fecha','estado','descripcion'), ('idenvio','estado')),
 'resenas': ('idresena', ('idcliente','idproducto','idpedido','calificacion','comentario','fecha'), ('idcliente','idproducto','calificacion')),
 'movimientos_puntos': ('idmovimiento_puntos', ('idcliente','idpedido','puntos','tipo','fecha'), ('idcliente','puntos','tipo')),
 'inversiones': ('idinversion', ('concepto','monto','fecha','categoria'), ('concepto','monto','fecha')),
 'devoluciones': ('iddevolucion', ('idpedido','fecha','motivo','estatus'), ('idpedido','motivo')),
 'devolucion_detalles': ('iddetalle_devolucion', ('iddevolucion','iddetalle_pedido','cantidad','condicion'), ('iddevolucion','iddetalle_pedido','cantidad')),
}
# No generic writes to stock movements, payments, orders, reservations or financial ledgers.
READ_ONLY = {'lotes_materiales','reservas_materiales','lotes_terminados','costos_produccion','historial_precios','pedidos','pedido_detalles','pagos','envios','seguimiento_envios','movimientos_puntos','devoluciones','devolucion_detalles','recepciones_compra','recepcion_detalles','compra_detalles','compras','cotizacion_detalles','carrito_detalles','carritos','ordenes_produccion','lotes_produccion','inspecciones_calidad','defectos_calidad','empaquetados','empaquetado_materiales'}
# Guard critical relationships from destructive deletes.
NO_DELETE = {'proveedores','proveedor_materiales','materiales','productos','producto_variantes','recetas','receta_detalles','clientes','direcciones_clientes','promociones','producto_imagenes','presupuestos','gastos','inversiones'}

def attach_crud(bp, names):
    for table in names:
        assert table in TABLES,table
        pk, allowed, required = TABLES[table]
        def listing(t=table):
            page=max(1,request.args.get('page',1,type=int));limit=min(100,max(1,request.args.get('limit',25,type=int)))
            cur=mysql.connection.cursor()
            try:
                cur.execute(f'SELECT * FROM `{t}` ORDER BY `{TABLES[t][0]}` DESC LIMIT %s OFFSET %s',(limit,(page-1)*limit))
                return ok(registros=cur.fetchall(),pagina=page,limite=limit)
            except Exception as e: logging.exception('GET %s',t);return db_error(e)
            finally:cur.close()
        bp.add_url_rule('/'+table,endpoint='listar_'+table,view_func=listing,methods=['GET'])
        def one(registro_id,t=table):
            cur=mysql.connection.cursor()
            try:
                cur.execute(f'SELECT * FROM `{t}` WHERE `{TABLES[t][0]}`=%s',(registro_id,))
                item=cur.fetchone()
                return ok(registro=item) if item else fail('Registro no encontrado',404)
            except Exception as e: logging.exception('GET %s/%s',t,registro_id);return db_error(e)
            finally:cur.close()
        bp.add_url_rule('/'+table+'/<int:registro_id>',endpoint='obtener_'+table,view_func=one,methods=['GET'])
        if table in READ_ONLY:continue
        def create(t=table):
            try:
                data=body(); pk,allowed,required=TABLES[t]
                if any(data.get(k) is None or data.get(k)=='' for k in required):return fail('Faltan campos requeridos: '+', '.join(required))
                keys=[k for k in allowed if k in data]
                if not keys:return fail('No hay campos válidos para guardar')
                cur=mysql.connection.cursor()
                try:
                    cols=', '.join('`'+k+'`' for k in keys); marks=', '.join(['%s']*len(keys))
                    cur.execute(f'INSERT INTO `{t}` ({cols}) VALUES ({marks})',tuple(data[k] for k in keys))
                    rid=cur.lastrowid;mysql.connection.commit()
                    return ok(mensaje='Registro creado',id=rid),201
                except Exception as e: mysql.connection.rollback();logging.exception('POST %s',t);return db_error(e)
                finally:cur.close()
            except ValueError as e:return fail(str(e))
        bp.add_url_rule('/'+table,endpoint='crear_'+table,view_func=create,methods=['POST'])
        def update(registro_id,t=table):
            try:
                data=body();pk,allowed,_=TABLES[t];keys=[k for k in allowed if k in data]
                if not keys:return fail('No hay campos válidos para actualizar')
                cur=mysql.connection.cursor()
                try:
                    cur.execute(f'SELECT `{pk}` FROM `{t}` WHERE `{pk}`=%s FOR UPDATE',(registro_id,))
                    if not cur.fetchone():mysql.connection.rollback();return fail('Registro no encontrado',404)
                    setters=', '.join('`'+k+'`=%s' for k in keys)
                    cur.execute(f'UPDATE `{t}` SET {setters} WHERE `{pk}`=%s',tuple(data[k] for k in keys)+(registro_id,))
                    mysql.connection.commit();return ok(mensaje='Registro actualizado')
                except Exception as e:mysql.connection.rollback();logging.exception('PUT %s',t);return db_error(e)
                finally:cur.close()
            except ValueError as e:return fail(str(e))
        bp.add_url_rule('/'+table+'/<int:registro_id>',endpoint='actualizar_'+table,view_func=update,methods=['PUT','PATCH'])
        if table not in NO_DELETE:
            def delete(registro_id,t=table):
                pk=TABLES[t][0];cur=mysql.connection.cursor()
                try:
                    cur.execute(f'DELETE FROM `{t}` WHERE `{pk}`=%s',(registro_id,))
                    if not cur.rowcount:mysql.connection.rollback();return fail('Registro no encontrado',404)
                    mysql.connection.commit();return ok(mensaje='Registro eliminado')
                except Exception as e:mysql.connection.rollback();logging.exception('DELETE %s',t);return db_error(e)
                finally:cur.close()
            bp.add_url_rule('/'+table+'/<int:registro_id>',endpoint='eliminar_'+table,view_func=delete,methods=['DELETE'])
