import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

export interface Material {
  idmaterial: number;
  nombre: string;
  categoria: string;
  idunidad: number;
  stock_minimo: number;
  activo?: number;
}

export interface Unidad {
  idunidad: number;
  nombre: string;
  abreviatura: string;
  tipo?: string;
}

export interface LoteMaterial {
  idlote_material: number;
  idmaterial: number;
  codigo_lote: string;
  cantidad_disponible?: number;
  [clave: string]: unknown;
}

@Injectable({ providedIn: 'root' })
export class InventarioMpService {
  private api = inject(Api);

  materiales() {
    return this.api.get('inventario-mp/materiales');
  }

  unidades() {
    return this.api.get('inventario-mp/unidades_medida');
  }

  lotes() {
    return this.api.get('inventario-mp/lotes_materiales');
  }

  movimientos() {
    return this.api.get('inventario-mp/movimientos_materiales');
  }

  alertas() {
    return this.api.get('inventario-mp/alertas');
  }

  crearMaterial(datos: unknown) {
    return this.api.post('inventario-mp/materiales', datos);
  }

  editarMaterial(id: number, datos: unknown) {
    return this.api.put(
      `inventario-mp/materiales/${id}`,
      datos
    );
  }
}