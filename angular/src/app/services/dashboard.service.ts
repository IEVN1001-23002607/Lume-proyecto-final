import { Injectable, inject } from '@angular/core';
import { Api } from './api.service';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private api = inject(Api);

  resumen() {
    return this.api.get('dashboard/resumen');
  }
}