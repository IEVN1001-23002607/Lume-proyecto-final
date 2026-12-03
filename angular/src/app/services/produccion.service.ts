import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

export interface OrdenProduccion {
  idorden_produccion: number;
  idvariante: number;
  idreceta: number;
  cantidad_programada: number;
  estatus: string;
}

export interface LoteProduccion {
  idlote_produccion: number;
  idorden_produccion: number;
  codigo_lote: string;
  estatus?: string;
}

export interface EtapaProduccion {
  idetapa: number;
  idlote_produccion: number;
  nombre_etapa: string;
  inicio?: string;
  fin?: string;
}

@Injectable({ providedIn: 'root' })
export class ProduccionService {
  private api = inject(Api);

  ordenes() {
    return this.api.get(
      'produccion/ordenes_produccion_produccion'
    );
  }

  lotes() {
    return this.api.get('produccion/lotes_produccion');
  }

  etapas() {
    return this.api.get('produccion/etapas_produccion');
  }

  crearOrden(datos: unknown) {
    return this.api.post(
      'produccion/ordenes_produccion_produccion',
      datos
    );
  }

  crearEtapa(datos: unknown) {
    return this.api.post(
      'produccion/etapas_produccion',
      datos
    );
  }

  finalizarEtapa(id: number, datos: unknown = {}) {
    return this.api.patch(
      `produccion/etapas_produccion/${id}`,
      datos
    );
  }
}