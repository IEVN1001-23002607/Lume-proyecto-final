import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

@Injectable({ providedIn: 'root' })
export class ProveedoresService {
  private api = inject(Api);

  listar() {
    return this.api.get('proveedores/proveedores');
  }

  crear(datos: unknown) {
    return this.api.post('proveedores/proveedores', datos);
  }

  editar(id: number, datos: unknown) {
    return this.api.put(`proveedores/proveedores/${id}`, datos);
  }

  materiales() {
    return this.api.get('proveedores/proveedor_materiales');
  }

  cotizaciones() {
    return this.api.get('proveedores/cotizaciones');
  }
}