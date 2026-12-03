
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

// ======================================
// INTERFACES
// ======================================

interface RegistroInventario {
  [key: string]: any;
}

interface ConsultaInventario {
  label: string;
  path: string;
  key: string;
  columns: {
    key: string;
    label: string;
  }[];
}

@Component({
  selector: 'app-inventario-pt',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './inventario-pt.html'
})
export class InventarioPt implements OnInit {

  private readonly apiUrl = '/api';

  readonly titulo = 'Inventario terminado';

  readonly descripcion =
    'Consulta las velas terminadas disponibles para venta. ' +
    'Las entradas provienen de Calidad y empaquetado, ' +
    'mientras que las reservas y salidas se generan ' +
    'desde Ventas y pedidos. ' +
    'El inventario se actualiza automáticamente.';

  // ======================================
  // CONFIGURACIÓN DE CONSULTAS
  // ======================================

  readonly consultas: ConsultaInventario[] = [

    {
      label: 'Existencias',
      path: 'inventario-pt/existencias',
      key: 'existencias',
      columns: [
        {
          key: 'producto',
          label: 'Producto'
        },
        {
          key: 'presentacion',
          label: 'Presentación'
        },
        {
          key: 'cantidad_fisica',
          label: 'Existencia física'
        },
        {
          key: 'cantidad_reservada',
          label: 'Reservadas'
        },
        {
          key: 'disponible',
          label: 'Disponibles'
        },
        {
          key: 'fecha_actualizacion',
          label: 'Última actualización'
        }
      ]
    },

    {
      label: 'Reservas',
      path: 'inventario-pt/reservas',
      key: 'reservas',
      columns: [
        {
          key: 'producto',
          label: 'Producto'
        },
        {
          key: 'cantidad_fisica',
          label: 'Existencia física'
        },
        {
          key: 'cantidad_reservada',
          label: 'Cantidad reservada'
        },
        {
          key: 'fecha_actualizacion',
          label: 'Última actualización'
        }
      ]
    },

    {
      label: 'Movimientos',
      path: 'inventario-pt/movimientos',
      key: 'movimientos',
      columns: [
        {
          key: 'idmovimiento',
          label: 'ID'
        },
        {
          key: 'producto',
          label: 'Producto'
        },
        {
          key: 'tipo_movimiento',
          label: 'Tipo de movimiento'
        },
        {
          key: 'cantidad',
          label: 'Cantidad'
        },
        {
          key: 'cantidad_fisica_posterior',
          label: 'Existencia posterior'
        },
        {
          key: 'motivo',
          label: 'Motivo'
        },
        {
          key: 'fecha',
          label: 'Fecha'
        }
      ]
    }
  ];

  // ======================================
  // ESTADO DEL COMPONENTE
  // ======================================

  consultaActiva = 0;

  registros: RegistroInventario[] = [];

  cargando = false;

  error = '';

  busqueda = '';

  // ======================================
  // PAGINACIÓN
  // ======================================

  paginaActual = 1;

  registrosPorPagina = 5;

  readonly opcionesPaginacion = [5, 10, 20];

  constructor(
    private http: HttpClient
  ) {}

  ngOnInit(): void {
    this.cargarRegistros();
  }

  // ======================================
  // CONSULTA ACTUAL
  // ======================================

  get consultaSeleccionada(): ConsultaInventario {
    return this.consultas[this.consultaActiva];
  }

  // ======================================
  // CAMBIAR PESTAÑA
  // ======================================

  cambiarConsulta(indice: number): void {

    if (
      indice < 0 ||
      indice >= this.consultas.length
    ) {
      return;
    }

    this.consultaActiva = indice;

    this.busqueda = '';

    this.paginaActual = 1;

    this.cargarRegistros();
  }

  // ======================================
  // CARGAR REGISTROS DESDE FLASK
  // ======================================

  cargarRegistros(): void {

    this.cargando = true;

    this.error = '';

    const consulta = this.consultaSeleccionada;

    this.http.get<any>(
      `${this.apiUrl}/${consulta.path}`,
      { withCredentials: true }
    ).subscribe({

      next: (respuesta) => {

        if (respuesta?.exito === false) {
          this.error =
            respuesta.mensaje ||
            respuesta.error ||
            'No se pudieron cargar los registros.';

          this.registros = [];
          this.cargando = false;
          return;
        }

        const datos = respuesta?.[consulta.key];

        this.registros = Array.isArray(datos)
          ? datos
          : [];

        this.paginaActual = 1;

        this.cargando = false;
      },

      error: (err: HttpErrorResponse) => {

        this.registros = [];

        this.cargando = false;

        if (err.status === 0) {
          this.error =
            'No se pudo conectar con el servidor Flask.';
        } else if (err.status === 401) {
          this.error =
            'Tu sesión ha expirado. Inicia sesión nuevamente.';
        } else {
          this.error =
            err.error?.mensaje ||
            err.error?.error ||
            'Ocurrió un error al consultar el inventario.';
        }

      }

    });
  }

  // ======================================
  // BUSCAR REGISTROS
  // ======================================

  get registrosFiltrados(): RegistroInventario[] {

    const texto =
      this.busqueda.trim().toLowerCase();

    if (!texto) {
      return this.registros;
    }

    return this.registros.filter(registro => {

      return this.consultaSeleccionada.columns.some(
        columna => {

          const valor = registro[columna.key];

          return String(valor ?? '')
            .toLowerCase()
            .includes(texto);
        }
      );

    });
  }

  cambiarBusqueda(valor: string): void {

    this.busqueda = valor;

    this.paginaActual = 1;
  }

  // ======================================
  // PAGINACIÓN
  // ======================================

  get totalPaginas(): number {

    return Math.max(
      1,
      Math.ceil(
        this.registrosFiltrados.length /
        this.registrosPorPagina
      )
    );
  }

  get paginaVisible(): number {

    return Math.min(
      this.paginaActual,
      this.totalPaginas
    );
  }

  get registrosPaginados(): RegistroInventario[] {

    const inicio =
      (this.paginaVisible - 1) *
      this.registrosPorPagina;

    return this.registrosFiltrados.slice(
      inicio,
      inicio + this.registrosPorPagina
    );
  }

  get registroInicio(): number {

    if (this.registrosFiltrados.length === 0) {
      return 0;
    }

    return (
      (this.paginaVisible - 1) *
      this.registrosPorPagina
    ) + 1;
  }

  get registroFin(): number {

    return Math.min(
      this.paginaVisible *
      this.registrosPorPagina,
      this.registrosFiltrados.length
    );
  }

  cambiarLimite(valor: number): void {

    if (!this.opcionesPaginacion.includes(valor)) {
      return;
    }

    this.registrosPorPagina = valor;

    this.paginaActual = 1;
  }

  paginaAnterior(): void {

    this.paginaActual = Math.max(
      1,
      this.paginaVisible - 1
    );
  }

  paginaSiguiente(): void {

    this.paginaActual = Math.min(
      this.totalPaginas,
      this.paginaVisible + 1
    );
  }

  // ======================================
  // FORMATEAR VALORES
  // ======================================

  mostrarValor(valor: unknown): string {

    if (
      valor === null ||
      valor === undefined ||
      valor === ''
    ) {
      return '—';
    }

    return String(valor);
  }

}
