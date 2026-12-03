
import {
  Component,
  OnInit,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';

import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

interface DetallePedido {
  iddetalle: number;
  producto_id: number;
  producto: string;
  presentacion: string;
  imagen_url?: string | null;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

interface Pedido {
  id: number;
  idpedido: number;
  numero_pedido: string;
  subtotal: number;
  descuento: number;
  costo_envio: number;
  total: number;
  estado_pago: string;
  estado_pedido: string;
  fecha_creacion: string;
  detalles: DetallePedido[];
}

interface RespuestaMisPedidos {
  exito: boolean;
  pedidos: Pedido[];
  mensaje?: string;
}

@Component({
  selector: 'app-cliente-pedidos',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink
  ],
  templateUrl: './cliente-pedidos.html'
})
export class ClientePedidos implements OnInit {

  private http = inject(HttpClient);
  private router = inject(Router);

  pedidos: Pedido[] = [];

  cargando = false;
  error = '';

  ngOnInit(): void {
    this.cargarPedidos();
  }

  cargarPedidos(): void {

    this.cargando = true;
    this.error = '';

    this.http.get<RespuestaMisPedidos>(
      '/api/clientes/mis-pedidos'
    ).subscribe({

      next: respuesta => {

        this.cargando = false;

        if (!respuesta.exito) {
          this.error =
            respuesta.mensaje ||
            'No se pudieron consultar tus pedidos.';
          return;
        }

        this.pedidos = respuesta.pedidos ?? [];
      },

      error: (error: HttpErrorResponse) => {

        this.cargando = false;

        if (error.status === 401) {
          this.router.navigateByUrl('/cliente/login');
          return;
        }

        this.error =
          error.error?.mensaje ||
          'No se pudo cargar el historial de pedidos.';
      }

    });
  }

  cantidadArticulos(pedido: Pedido): number {
    return pedido.detalles.reduce(
      (total, detalle) => total + detalle.cantidad,
      0
    );
  }

  estadoColor(estado: string): string {

    switch (estado) {

      case 'Entregado':
        return 'bg-green-50 text-green-700';

      case 'Enviado':
        return 'bg-blue-50 text-blue-700';

      case 'En preparación':
        return 'bg-amber-50 text-amber-700';

      case 'Cancelado':
        return 'bg-red-50 text-red-700';

      default:
        return 'bg-[#EDE3D3] text-[#6B5D4D]';
    }
  }
}
