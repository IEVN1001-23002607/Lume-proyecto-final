import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

@Injectable({ providedIn: 'root' })
export class ComprasService {
  private api = inject(Api);

  listar() {
    return this.api.get('compras/compras');
  }

  detalles() {
    return this.api.get('compras/compra_detalles');
  }

  recepciones() {
    return this.api.get('compras/recepciones_compra');
  }

  confirmarRecepcion(id: number, datos: unknown) {
    return this.api.post(
      `compras/${id}/confirmar-recepcion`,
      datos
    );
  }
}