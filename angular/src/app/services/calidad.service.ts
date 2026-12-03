import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

@Injectable({ providedIn: 'root' })
export class CalidadService {
  private api = inject(Api);

  inspecciones() {
    return this.api.get('calidad/inspecciones_calidad');
  }

  defectos() {
    return this.api.get('calidad/defectos_calidad');
  }

  empaques() {
    return this.api.get('calidad/empaques');
  }
}