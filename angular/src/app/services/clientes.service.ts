import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

@Injectable({ providedIn: 'root' })
export class ClientesService {
  private api = inject(Api);

  clientes() {
    return this.api.get('clientes/clientes');
  }

  direcciones() {
    return this.api.get('clientes/direcciones_clientes');
  }

  resenas() {
    return this.api.get('clientes/resenas');
  }

  crear(datos: unknown) {
    return this.api.post('clientes/clientes', datos);
  }
}