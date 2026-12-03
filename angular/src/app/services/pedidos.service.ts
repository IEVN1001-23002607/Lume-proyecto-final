import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

@Injectable({ providedIn: 'root' })
export class PedidosService {
  private api = inject(Api);

  pedidos() {
    return this.api.get('pedidos/pedidos');
  }

  pagos() {
    return this.api.get('pedidos/pagos');
  }

  envios() {
    return this.api.get('pedidos/envios');
  }
}