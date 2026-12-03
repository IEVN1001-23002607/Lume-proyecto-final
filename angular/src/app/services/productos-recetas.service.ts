import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

export interface Producto {
  idproducto: number;
  sku: string;
  nombre: string;
  descripcion?: string;
  estatus_venta?: string;
}

export interface Variante {
  idvariante: number;
  idproducto: number;
  sku_variante: string;
  aroma?: string;
  presentacion?: string;
  precio_venta?: number;
}

export interface Receta {
  idreceta: number;
  idvariante?: number;
  nombre?: string;
  [clave: string]: unknown;
}

@Injectable({ providedIn: 'root' })
export class ProductosRecetasService {
  private api = inject(Api);

  productos() {
    return this.api.get('productos-recetas/productos');
  }

  variantes() {
    return this.api.get('productos-recetas/producto_variantes');
  }

  recetas() {
    return this.api.get('productos-recetas/recetas');
  }

  crearProducto(datos: unknown) {
    return this.api.post(
      'productos-recetas/productos',
      datos
    );
  }

  crearVariante(datos: unknown) {
    return this.api.post(
      'productos-recetas/producto_variantes',
      datos
    );
  }

  obtenerReceta(id: number) {
    return this.api.get(
      `productos-recetas/recetas/${id}`
    );
  }
}