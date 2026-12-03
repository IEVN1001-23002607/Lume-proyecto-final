
import {
  Component,
  OnInit,
  OnDestroy,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  Subject,
  interval,
  forkJoin,
  takeUntil,
  finalize
} from 'rxjs';

import { Api } from '../../services/api.service';

interface MetricasInicio {
  pedidos_pendientes: number;
  inventario_disponible: number;
  lotes_produccion: number;
  unidades_fabricadas: number;
  unidades_aprobadas: number;
}

interface AlertaInventario {
  id: number;
  nombre: string;
  existencia: number;
  stock_minimo: number;
  unidad: string;
  estado: string;
}

interface EstadoProduccion {
  estatus: string;
  total_lotes: number;
  unidades: number;
}

@Component({
  selector: 'app-inicio',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink
  ],
  templateUrl: './inicio.html'
})
export class Inicio implements OnInit, OnDestroy {

  private readonly api = inject(Api);

  private readonly destruir$ = new Subject<void>();

  cargando = false;
  error = '';

  ultimaActualizacion: Date | null = null;

  readonly fechaActual = new Date();

  metricas: MetricasInicio = {
    pedidos_pendientes: 0,
    inventario_disponible: 0,
    lotes_produccion: 0,
    unidades_fabricadas: 0,
    unidades_aprobadas: 0
  };

  alertas: AlertaInventario[] = [];

  produccion: EstadoProduccion[] = [];

  readonly accionesRapidas = [
    {
      titulo: 'Registrar compra',
      descripcion: 'Adquiere materiales para la fabricación.',
      ruta: '/compras',
      icono: 'compra',
      categoria: 'Abastecimiento'
    },
    {
      titulo: 'Fabricar velas',
      descripcion: 'Planifica y administra tus lotes.',
      ruta: '/produccion',
      icono: 'produccion',
      categoria: 'Fabricación'
    },
    {
      titulo: 'Revisar calidad',
      descripcion: 'Inspecciona y empaqueta tus productos.',
      ruta: '/calidad',
      icono: 'calidad',
      categoria: 'Fabricación'
    },
    {
      titulo: 'Gestionar pedidos',
      descripcion: 'Consulta y prepara las compras de clientes.',
      ruta: '/pedidos',
      icono: 'pedidos',
      categoria: 'Comercial'
    },
    {
      titulo: 'Registrar producto',
      descripcion: 'Administra productos y sus recetas.',
      ruta: '/productos-recetas',
      icono: 'producto',
      categoria: 'Fabricación'
    },
    {
      titulo: 'Consultar inventario',
      descripcion: 'Revisa las existencias de materiales.',
      ruta: '/inventario-mp',
      icono: 'inventario',
      categoria: 'Abastecimiento'
    }
  ];

  ngOnInit(): void {

    this.cargarDatos();

    interval(30000)
      .pipe(takeUntil(this.destruir$))
      .subscribe(() => this.cargarDatos());

  }

  private numero(valor: unknown): number {

    const resultado = Number(valor ?? 0);

    return Number.isFinite(resultado)
      ? resultado
      : 0;

  }

  cargarDatos(): void {

    if (this.cargando) return;

    this.cargando = true;
    this.error = '';

    forkJoin({
      panel: this.api.get('dashboard/panel'),
      produccion: this.api.get('dashboard/produccion')
    })
    .pipe(
      takeUntil(this.destruir$),
      finalize(() => {
        this.cargando = false;
      })
    )
    .subscribe({

      next: ({ panel, produccion }) => {

        if (
          !panel['exito'] ||
          !panel['metricas'] ||
          !produccion['exito']
        ) {

          this.error =
            'No fue posible consultar la información del negocio.';

          return;

        }

        const m = panel['metricas'];

        this.metricas = {
          pedidos_pendientes:
            this.numero(m.pedidos_pendientes),

          inventario_disponible:
            this.numero(m.inventario_disponible),

          lotes_produccion:
            this.numero(m.lotes_produccion),

          unidades_fabricadas:
            this.numero(m.unidades_fabricadas),

          unidades_aprobadas:
            this.numero(m.unidades_aprobadas)
        };

        this.alertas = this.api
          .obtenerLista<AlertaInventario>(
            panel,
            'alertas_inventario'
          )
          .map(material => ({
            ...material,
            existencia: this.numero(material.existencia),
            stock_minimo: this.numero(material.stock_minimo)
          }));

        this.produccion = this.api
          .obtenerLista<EstadoProduccion>(
            produccion,
            'produccion'
          )
          .map(etapa => ({
            ...etapa,
            total_lotes: this.numero(etapa.total_lotes),
            unidades: this.numero(etapa.unidades)
          }));

        this.ultimaActualizacion = new Date();

      },

      error: () => {

        this.error =
          'No se pudo actualizar la información. ' +
          'Intenta nuevamente en unos momentos.';

      }

    });

  }

  get saludo(): string {

    const hora = new Date().getHours();

    if (hora < 12) {
      return 'Buenos días';
    }

    if (hora < 19) {
      return 'Buenas tardes';
    }

    return 'Buenas noches';

  }

  get materialesAgotados(): number {

    return this.alertas.filter(
      material => material.existencia <= 0
    ).length;

  }

  get materialesStockBajo(): number {

    return this.alertas.filter(
      material =>
        material.existencia > 0 &&
        material.existencia <= material.stock_minimo
    ).length;

  }

  get totalAlertas(): number {

    return this.alertas.length;

  }

  get porcentajeAprobacion(): number {

    if (this.metricas.unidades_fabricadas <= 0) {
      return 0;
    }

    return (
      this.metricas.unidades_aprobadas /
      this.metricas.unidades_fabricadas
    ) * 100;

  }

  get indicadores() {

    return [
      {
        titulo: 'Pedidos pendientes',
        valor: this.metricas.pedidos_pendientes,
        descripcion: 'Pedidos por atender',
        ruta: '/pedidos',
        icono: 'pedidos'
      },
      {
        titulo: 'Lotes registrados',
        valor: this.metricas.lotes_produccion,
        descripcion: 'Consultar producción',
        ruta: '/produccion',
        icono: 'produccion'
      },
      {
        titulo: 'Alertas de materiales',
        valor: this.totalAlertas,
        descripcion: 'Existencias por revisar',
        ruta: '/inventario-mp',
        icono: 'alerta'
      },
      {
        titulo: 'Unidades disponibles',
        valor: this.metricas.inventario_disponible,
        descripcion: 'Productos listos para venta',
        ruta: '/inventario-pt',
        icono: 'inventario'
      }
    ];

  }

  ngOnDestroy(): void {

    this.destruir$.next();
    this.destruir$.complete();

  }

}
