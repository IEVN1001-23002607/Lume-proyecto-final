import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

@Injectable({ providedIn: 'root' })
export class InventarioPtService {
  private api = inject(Api);

  lotes() {
    return this.api.get('inventario-pt/lotes_terminados');
  }
}