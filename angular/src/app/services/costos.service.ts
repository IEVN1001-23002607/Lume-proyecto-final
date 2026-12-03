import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

@Injectable({ providedIn: 'root' })
export class CostosService {
  private api = inject(Api);

  gastos() {
    return this.api.get('costos/gastos');
  }

  presupuestos() {
    return this.api.get('costos/presupuestos');
  }

  crearGasto(datos: unknown) {
    return this.api.post('costos/gastos', datos);
  }
}