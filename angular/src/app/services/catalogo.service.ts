import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

@Injectable({ providedIn: 'root' })
export class CatalogoService {
  private api = inject(Api);

  promociones() {
    return this.api.get('catalogo/promociones');
  }

  imagenes() {
    return this.api.get('catalogo/producto_imagenes');
  }

  crearPromocion(datos: unknown) {
    return this.api.post('catalogo/promociones', datos);
  }
}