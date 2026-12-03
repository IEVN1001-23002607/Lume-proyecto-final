import {
  Component,
  OnInit,
  OnDestroy,
  AfterViewInit,
  ViewChild,
  ElementRef,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';

import {
  Subject,
  interval,
  takeUntil,
  finalize
} from 'rxjs';

import {
  Chart,
  registerables,
  ChartConfiguration,
  ChartType
} from 'chart.js';

import { Api } from '../../services/api.service';

Chart.register(...registerables);

// ======================================
// INTERFACES
// ======================================

interface MetricasDashboard {
  ventas_totales: number;
  pedidos_pagados: number;
  unidades_vendidas: number;
  costo_produccion: number;
  gastos_operativos: number;
  utilidad_estimada: number;
  pedidos_pendientes: number;
  inventario_fisico: number;
  inventario_reservado: number;
  inventario_disponible: number;
  lotes_produccion: number;
  unidades_fabricadas: number;
  unidades_aprobadas: number;
}

interface ProductoVendido {
  id: number;
  nombre: string;
  aroma: string;
  unidades: number;
  ingresos_brutos: number;
}

interface VentaMensual {
  mes: string;
  pedidos: number;
  ingresos: number;
}

interface AlertaInventario {
  id: number;
  nombre: string;
  existencia: number;
  stock_minimo: number;
  unidad: string;
  estado: string;
}

interface ExistenciaProducto {
  id: number;
  nombre: string;
  aroma: string;
  stock_fisico: number;
  stock_reservado: number;
  stock_disponible: number;
}

interface RespuestaDashboard {
  exito: boolean;
  mensaje?: string;
  metricas: MetricasDashboard;
  productos_mas_vendidos: ProductoVendido[];
  ventas_mensuales: VentaMensual[];
  alertas_inventario: AlertaInventario[];
  existencias_productos?: ExistenciaProducto[];
}

// ======================================
// COMPONENTE DASHBOARD
// ======================================

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.html'
})
export class Dashboard
  implements OnInit, AfterViewInit, OnDestroy {

  private readonly api = inject(Api);

  private readonly destruir$ = new Subject<void>();

  private vistaPreparada = false;

  // ======================================
  // REFERENCIAS DE LAS GRÁFICAS
  // ======================================

  @ViewChild('graficaVentas')
  graficaVentas!: ElementRef<HTMLCanvasElement>;

  @ViewChild('graficaProductos')
  graficaProductos!: ElementRef<HTMLCanvasElement>;

  @ViewChild('graficaFinanzas')
  graficaFinanzas!: ElementRef<HTMLCanvasElement>;

  @ViewChild('graficaInventario')
  graficaInventario!: ElementRef<HTMLCanvasElement>;

  @ViewChild('graficaExistencias')
  graficaExistencias!: ElementRef<HTMLCanvasElement>;

  @ViewChild('graficaProduccion')
  graficaProduccion!: ElementRef<HTMLCanvasElement>;

  // Almacenamiento de las gráficas creadas.
  private graficas: Record<string, Chart> = {};

  // ======================================
  // PALETA DE COLORES LUMÉ
  // ======================================

  readonly colores = {
    cafe: '#3B2A1E',
    cafeMedio: '#806D5E',
    terracota: '#DDA583',
    terracotaOscuro: '#B08469',
    arena: '#CBBDA6',
    beige: '#EDE3D3',
    marfil: '#F9F8F3',
    verde: '#879474',
    verdeOscuro: '#64734E',
    rojo: '#B96D60',
    dorado: '#C6A36B',
    gris: '#A99C90'
  };

  // ======================================
  // ESTADO GENERAL
  // ======================================

  cargando = false;

  error = '';

  actualizado = false;

  ultimaActualizacion: Date | null = null;

  readonly intervaloActualizacion = 10000;

  readonly metaUnidades = 100;

  readonly stockBajo = 5;

  // ======================================
  // MÉTRICAS GENERALES
  // ======================================

  metricas: MetricasDashboard = {
    ventas_totales: 0,
    pedidos_pagados: 0,
    unidades_vendidas: 0,
    costo_produccion: 0,
    gastos_operativos: 0,
    utilidad_estimada: 0,
    pedidos_pendientes: 0,
    inventario_fisico: 0,
    inventario_reservado: 0,
    inventario_disponible: 0,
    lotes_produccion: 0,
    unidades_fabricadas: 0,
    unidades_aprobadas: 0
  };

  productos: ProductoVendido[] = [];

  ventasMensuales: VentaMensual[] = [];

  alertas: AlertaInventario[] = [];

  existenciasProductos: ExistenciaProducto[] = [];

  // ======================================
  // INICIALIZACIÓN DEL COMPONENTE
  // ======================================

  ngOnInit(): void {

    this.cargar();

    interval(this.intervaloActualizacion)
      .pipe(takeUntil(this.destruir$))
      .subscribe(() => {

        this.cargar();

      });

  }

  ngAfterViewInit(): void {

    this.vistaPreparada = true;

    if (this.ultimaActualizacion) {

      this.actualizarGraficas();

    }

  }

  // ======================================
  // CONVERSIÓN DE VALORES NUMÉRICOS
  // ======================================

  private numero(valor: unknown): number {

    const resultado = Number(valor ?? 0);

    return Number.isFinite(resultado)
      ? resultado
      : 0;

  }

  // ======================================
  // CONEXIÓN CON LA API DE FLASK
  // ======================================

  cargar(): void {

    if (this.cargando) {
      return;
    }

    this.cargando = true;

    this.error = '';

    this.api.get('dashboard/panel')
      .pipe(

        takeUntil(this.destruir$),

        finalize(() => {

          this.cargando = false;

        })

      )
      .subscribe({

        next: respuesta => {

          const datos =
            respuesta as unknown as RespuestaDashboard;

          if (!datos.exito || !datos.metricas) {

            this.actualizado = false;

            this.error =
              datos.mensaje ||
              'No se pudieron obtener las métricas.';

            return;

          }

          // ======================================
          // CARGAR MÉTRICAS
          // ======================================

          const m = datos.metricas;

          this.metricas = {

            ventas_totales:
              this.numero(m.ventas_totales),

            pedidos_pagados:
              this.numero(m.pedidos_pagados),

            unidades_vendidas:
              this.numero(m.unidades_vendidas),

            costo_produccion:
              this.numero(m.costo_produccion),

            gastos_operativos:
              this.numero(m.gastos_operativos),

            utilidad_estimada:
              this.numero(m.utilidad_estimada),

            pedidos_pendientes:
              this.numero(m.pedidos_pendientes),

            inventario_fisico:
              this.numero(m.inventario_fisico),

            inventario_reservado:
              this.numero(m.inventario_reservado),

            inventario_disponible:
              this.numero(m.inventario_disponible),

            lotes_produccion:
              this.numero(m.lotes_produccion),

            unidades_fabricadas:
              this.numero(m.unidades_fabricadas),

            unidades_aprobadas:
              this.numero(m.unidades_aprobadas)

          };

          // ======================================
          // PRODUCTOS MÁS VENDIDOS
          // ======================================

          this.productos = (

            datos.productos_mas_vendidos ?? []

          ).map(producto => ({

            ...producto,

            unidades:
              this.numero(producto.unidades),

            ingresos_brutos:
              this.numero(producto.ingresos_brutos)

          })).sort(

            (a, b) => b.unidades - a.unidades

          );

          // ======================================
          // VENTAS MENSUALES
          // ======================================

          this.ventasMensuales = (

            datos.ventas_mensuales ?? []

          ).map(venta => ({

            ...venta,

            pedidos:
              this.numero(venta.pedidos),

            ingresos:
              this.numero(venta.ingresos)

          }));

          // ======================================
          // ALERTAS DE MATERIAS PRIMAS
          // ======================================

          this.alertas = (

            datos.alertas_inventario ?? []

          ).map(alerta => ({

            ...alerta,

            existencia:
              this.numero(alerta.existencia),

            stock_minimo:
              this.numero(alerta.stock_minimo)

          }));

          // ======================================
          // EXISTENCIAS DE PRODUCTOS
          // ======================================

          this.existenciasProductos = (

            datos.existencias_productos ?? []

          ).map(producto => ({

            ...producto,

            stock_fisico:
              this.numero(producto.stock_fisico),

            stock_reservado:
              this.numero(producto.stock_reservado),

            stock_disponible:
              this.numero(producto.stock_disponible)

          })).sort(

            (a, b) =>
              b.stock_disponible - a.stock_disponible

          );

          // ======================================
          // ACTUALIZACIÓN DEL DASHBOARD
          // ======================================

          this.ultimaActualizacion = new Date();

          this.actualizado = true;

          if (this.vistaPreparada) {

            this.actualizarGraficas();

          }

        },

        error: error => {

          this.error = this.api.obtenerError(error);

          this.actualizado = false;

          console.error(
            'Error al cargar el dashboard:',
            error
          );

        }

      });

  }

  // ======================================
  // INDICADORES FINANCIEROS
  // ======================================

  get margenEstimado(): number {

    if (this.metricas.ventas_totales <= 0) {
      return 0;
    }

    return (

      this.metricas.utilidad_estimada /
      this.metricas.ventas_totales

    ) * 100;

  }

  get ticketPromedio(): number {

    if (this.metricas.pedidos_pagados <= 0) {
      return 0;
    }

    return (

      this.metricas.ventas_totales /
      this.metricas.pedidos_pagados

    );

  }

  get costoTotal(): number {

    return (

      this.metricas.costo_produccion +
      this.metricas.gastos_operativos

    );

  }

  get unidadesPorPedido(): number {

    if (this.metricas.pedidos_pagados <= 0) {
      return 0;
    }

    return (

      this.metricas.unidades_vendidas /
      this.metricas.pedidos_pagados

    );

  }

  // ======================================
  // INDICADORES COMERCIALES
  // ======================================

  get productoLider(): ProductoVendido | null {

    return this.productos.find(

      producto => producto.unidades > 0

    ) ?? null;

  }

  get mejorMes(): VentaMensual | null {

    if (!this.ventasMensuales.length) {
      return null;
    }

    const mejor = [...this.ventasMensuales]
      .sort((a, b) => b.ingresos - a.ingresos)[0];

    return mejor.ingresos > 0
      ? mejor
      : null;

  }

  get totalProductosVendidos(): number {

    return this.productos.reduce(

      (total, producto) =>
        total + producto.unidades,

      0

    );

  }

  porcentajeProducto(unidades: number): number {

    const total = this.metricas.unidades_vendidas;

    if (total <= 0) {
      return 0;
    }

    return (unidades / total) * 100;

  }

  // ======================================
  // INDICADORES DE INVENTARIO
  // ======================================

  get porcentajeReservado(): number {

    if (this.metricas.inventario_fisico <= 0) {
      return 0;
    }

    return (

      this.metricas.inventario_reservado /
      this.metricas.inventario_fisico

    ) * 100;

  }

  get porcentajeDisponible(): number {

    if (this.metricas.inventario_fisico <= 0) {
      return 0;
    }

    return (

      this.metricas.inventario_disponible /
      this.metricas.inventario_fisico

    ) * 100;

  }

  get productosAgotados(): number {

    return this.existenciasProductos.filter(

      producto => producto.stock_disponible <= 0

    ).length;

  }

  get productosStockBajo(): number {

    return this.existenciasProductos.filter(

      producto =>

        producto.stock_disponible > 0 &&

        producto.stock_disponible <= this.stockBajo

    ).length;

  }

  // ======================================
  // INDICADORES DE PRODUCCIÓN
  // ======================================

  get porcentajeAprobacion(): number {

    if (this.metricas.unidades_fabricadas <= 0) {
      return 0;
    }

    return (

      this.metricas.unidades_aprobadas /
      this.metricas.unidades_fabricadas

    ) * 100;

  }

  get unidadesNoAprobadas(): number {

    return Math.max(

      0,

      this.metricas.unidades_fabricadas -
      this.metricas.unidades_aprobadas

    );

  }

  // ======================================
  // OBJETIVOS COMERCIALES
  // ======================================

  get cumplimientoMeta(): number {

    return (

      this.metricas.unidades_vendidas /
      this.metaUnidades

    ) * 100;

  }

  get progresoMeta(): number {

    return Math.max(

      0,

      Math.min(100, this.cumplimientoMeta)

    );

  }

  get unidadesFaltantes(): number {

    return Math.max(

      0,

      this.metaUnidades -
      this.metricas.unidades_vendidas

    );

  }

  // ======================================
  // FORMATO DE MONEDA
  // ======================================

  formatoMoneda(valor: number): string {

    return new Intl.NumberFormat('es-MX', {

      style: 'currency',

      currency: 'MXN',

      minimumFractionDigits: 2,

      maximumFractionDigits: 2

    }).format(valor);

  }

  // ======================================
  // CREAR O ACTUALIZAR GRÁFICAS
  // CORRECCIÓN DEL TIPADO DE CHART.JS
  // ======================================

  private dibujarGrafica<T extends ChartType>(
    clave: string,
    canvas: HTMLCanvasElement,
    configuracion: ChartConfiguration<T>
  ): void {

    if (!canvas) {
      return;
    }

    const existente = this.graficas[clave];

    if (existente) {

      // Recuperar la gráfica con su tipo específico.
      const grafica =
        existente as unknown as Chart<T>;

      grafica.data = configuracion.data;

      if (configuracion.options) {

        grafica.options = configuracion.options;

      }

      grafica.update('none');

      return;

    }

    const nuevaGrafica = new Chart<T>(

      canvas,

      configuracion

    );

    this.graficas[clave] =
      nuevaGrafica as unknown as Chart;

  }

  // ======================================
  // ACTUALIZAR TODAS LAS GRÁFICAS
  // ======================================

  private actualizarGraficas(): void {

    if (!this.vistaPreparada) {
      return;
    }

    Chart.defaults.font.family =
      'Arial, sans-serif';

    Chart.defaults.font.size = 12;

    Chart.defaults.color =
      this.colores.cafeMedio;

    this.crearGraficaVentas();

    this.crearGraficaProductos();

    this.crearGraficaFinanzas();

    this.crearGraficaInventario();

    this.crearGraficaExistencias();

    this.crearGraficaProduccion();

  }

  // ======================================
  // GRÁFICA 1
  // EVOLUCIÓN MENSUAL DE VENTAS
  // ======================================

  private crearGraficaVentas(): void {

    if (!this.graficaVentas) {
      return;
    }

    this.dibujarGrafica<'line'>(

      'ventas',

      this.graficaVentas.nativeElement,

      {

        type: 'line',

        data: {

          labels: this.ventasMensuales.map(

            venta => venta.mes

          ),

          datasets: [

            {

              label: 'Ingresos',

              data: this.ventasMensuales.map(

                venta => venta.ingresos

              ),

              borderColor:
                this.colores.terracotaOscuro,

              backgroundColor:
                'rgba(221, 165, 131, 0.18)',

              pointBackgroundColor:
                this.colores.terracotaOscuro,

              pointBorderColor: '#FFFFFF',

              pointBorderWidth: 2,

              pointRadius: 5,

              pointHoverRadius: 7,

              borderWidth: 3,

              tension: 0.35,

              fill: true

            }

          ]

        },

        options: {

          responsive: true,

          maintainAspectRatio: false,

          interaction: {

            mode: 'index',

            intersect: false

          },

          plugins: {

            legend: {

              display: false

            },

            tooltip: {

              callbacks: {

                label: contexto =>

                  'Ingresos: ' +

                  this.formatoMoneda(

                    Number(contexto.raw)

                  ),

                afterLabel: contexto => {

                  const venta =
                    this.ventasMensuales[
                      contexto.dataIndex
                    ];

                  return venta

                    ? `Pedidos pagados: ${venta.pedidos}`

                    : '';

                }

              }

            }

          },

          scales: {

            x: {

              grid: {

                display: false

              }

            },

            y: {

              beginAtZero: true,

              grid: {

                color: '#F1EAE0'

              },

              ticks: {

                callback: valor =>

                  this.formatoMoneda(Number(valor))

              }

            }

          }

        }

      }

    );

  }

  // ======================================
  // GRÁFICA 2
  // PRODUCTOS MÁS VENDIDOS
  // ======================================

  private crearGraficaProductos(): void {

    if (!this.graficaProductos) {
      return;
    }

    const productos = this.productos.slice(0, 8);

    this.dibujarGrafica<'bar'>(

      'productos',

      this.graficaProductos.nativeElement,

      {

        type: 'bar',

        data: {

          labels: productos.map(

            producto => producto.nombre

          ),

          datasets: [

            {

              label: 'Unidades vendidas',

              data: productos.map(

                producto => producto.unidades

              ),

              backgroundColor: [

                '#806D5E',

                '#B08469',

                '#DDA583',

                '#C6A36B',

                '#879474',

                '#A99C90',

                '#CBBDA6',

                '#D1B49C'

              ],

              borderRadius: 6,

              maxBarThickness: 30

            }

          ]

        },

        options: {

          indexAxis: 'y',

          responsive: true,

          maintainAspectRatio: false,

          plugins: {

            legend: {

              display: false

            },

            tooltip: {

              callbacks: {

                label: contexto =>

                  `${contexto.raw} unidades vendidas`,

                afterLabel: contexto => {

                  const producto =
                    productos[contexto.dataIndex];

                  if (!producto) {
                    return '';
                  }

                  return [

                    'Ingresos brutos: ' +

                    this.formatoMoneda(

                      producto.ingresos_brutos

                    ),

                    'Participación en unidades: ' +

                    this.porcentajeProducto(

                      producto.unidades

                    ).toFixed(1) + '%'

                  ];

                }

              }

            }

          },

          scales: {

            x: {

              beginAtZero: true,

              ticks: {

                precision: 0

              },

              grid: {

                color: '#F1EAE0'

              }

            },

            y: {

              grid: {

                display: false

              }

            }

          }

        }

      }

    );

  }

  // ======================================
  // GRÁFICA 3
  // RENDIMIENTO FINANCIERO
  // ======================================

  private crearGraficaFinanzas(): void {

    if (!this.graficaFinanzas) {
      return;
    }

    this.dibujarGrafica<'bar'>(

      'finanzas',

      this.graficaFinanzas.nativeElement,

      {

        type: 'bar',

        data: {

          labels: [

            'Ingresos',

            'Costos',

            'Gastos',

            'Utilidad'

          ],

          datasets: [

            {

              label: 'Importe MXN',

              data: [

                this.metricas.ventas_totales,

                this.metricas.costo_produccion,

                this.metricas.gastos_operativos,

                this.metricas.utilidad_estimada

              ],

              backgroundColor: [

                this.colores.verde,

                this.colores.terracotaOscuro,

                this.colores.terracota,

                this.metricas.utilidad_estimada >= 0

                  ? this.colores.cafeMedio

                  : this.colores.rojo

              ],

              borderRadius: 7,

              maxBarThickness: 65

            }

          ]

        },

        options: {

          responsive: true,

          maintainAspectRatio: false,

          plugins: {

            legend: {

              display: false

            },

            tooltip: {

              callbacks: {

                label: contexto =>

                  this.formatoMoneda(

                    Number(contexto.raw)

                  )

              }

            }

          },

          scales: {

            x: {

              grid: {

                display: false

              }

            },

            y: {

              beginAtZero: true,

              grid: {

                color: '#F1EAE0'

              },

              ticks: {

                callback: valor =>

                  this.formatoMoneda(Number(valor))

              }

            }

          }

        }

      }

    );

  }

  // ======================================
  // GRÁFICA 4
  // ESTADO DEL INVENTARIO
  // GRÁFICA DE DONA CORREGIDA
  // ======================================

  private crearGraficaInventario(): void {

    if (!this.graficaInventario) {
      return;
    }

    this.dibujarGrafica<'doughnut'>(

      'inventario',

      this.graficaInventario.nativeElement,

      {

        type: 'doughnut',

        data: {

          labels: [

            'Disponibles',

            'Reservadas'

          ],

          datasets: [

            {

              data: [

                this.metricas.inventario_disponible,

                this.metricas.inventario_reservado

              ],

              backgroundColor: [

                this.colores.verde,

                this.colores.terracota

              ],

              borderColor: '#FFFFFF',

              borderWidth: 4,

              hoverOffset: 7

            }

          ]

        },

        options: {

          responsive: true,

          maintainAspectRatio: false,

          // Propiedad exclusiva del tipo doughnut.
          cutout: '72%',

          plugins: {

            legend: {

              display: false

            },

            tooltip: {

              callbacks: {

                label: contexto => {

                  const cantidad =
                    Number(contexto.raw);

                  const total =

                    this.metricas.inventario_disponible +

                    this.metricas.inventario_reservado;

                  const porcentaje = total > 0

                    ? cantidad / total * 100

                    : 0;

                  return (

                    `${contexto.label}: ${cantidad}` +

                    ` (${porcentaje.toFixed(1)}%)`

                  );

                }

              }

            }

          }

        }

      }

    );

  }

  // ======================================
  // GRÁFICA 5
  // EXISTENCIAS POR PRODUCTO
  // ======================================

  private crearGraficaExistencias(): void {

    if (!this.graficaExistencias) {
      return;
    }

    this.dibujarGrafica<'bar'>(

      'existencias',

      this.graficaExistencias.nativeElement,

      {

        type: 'bar',

        data: {

          labels: this.existenciasProductos.map(

            producto => producto.nombre

          ),

          datasets: [

            {

              label: 'Disponibles',

              data: this.existenciasProductos.map(

                producto => producto.stock_disponible

              ),

              backgroundColor:

                this.colores.verde,

              borderRadius: 4,

              maxBarThickness: 45

            },

            {

              label: 'Reservadas',

              data: this.existenciasProductos.map(

                producto => producto.stock_reservado

              ),

              backgroundColor:

                this.colores.terracota,

              borderRadius: 4,

              maxBarThickness: 45

            }

          ]

        },

        options: {

          responsive: true,

          maintainAspectRatio: false,

          interaction: {

            mode: 'index',

            intersect: false

          },

          plugins: {

            legend: {

              position: 'bottom',

              labels: {

                usePointStyle: true,

                padding: 20

              }

            }

          },

          scales: {

            x: {

              stacked: true,

              grid: {

                display: false

              },

              ticks: {

                maxRotation: 45,

                minRotation: 0

              }

            },

            y: {

              stacked: true,

              beginAtZero: true,

              ticks: {

                precision: 0

              },

              grid: {

                color: '#F1EAE0'

              }

            }

          }

        }

      }

    );

  }

  // ======================================
  // GRÁFICA 6
  // PRODUCCIÓN Y CONTROL DE CALIDAD
  // ======================================

  private crearGraficaProduccion(): void {

    if (!this.graficaProduccion) {
      return;
    }

    this.dibujarGrafica<'bar'>(

      'produccion',

      this.graficaProduccion.nativeElement,

      {

        type: 'bar',

        data: {

          labels: [

            'Fabricadas',

            'Aprobadas',

            'Sin aprobación'

          ],

          datasets: [

            {

              label: 'Unidades',

              data: [

                this.metricas.unidades_fabricadas,

                this.metricas.unidades_aprobadas,

                this.unidadesNoAprobadas

              ],

              backgroundColor: [

                this.colores.terracotaOscuro,

                this.colores.verde,

                this.colores.dorado

              ],

              borderRadius: 7,

              maxBarThickness: 65

            }

          ]

        },

        options: {

          responsive: true,

          maintainAspectRatio: false,

          plugins: {

            legend: {

              display: false

            },

            tooltip: {

              callbacks: {

                label: contexto =>

                  `${contexto.raw} unidades`

              }

            }

          },

          scales: {

            x: {

              grid: {

                display: false

              }

            },

            y: {

              beginAtZero: true,

              ticks: {

                precision: 0

              },

              grid: {

                color: '#F1EAE0'

              }

            }

          }

        }

      }

    );

  }

  // ======================================
  // EXPORTAR REPORTE CSV
  // ======================================

  exportarReporte(): void {

    if (!this.ultimaActualizacion) {
      return;
    }

    const filas: (string | number)[][] = [

      ['REPORTE EJECUTIVO LUMÉ'],

      [

        'Fecha de actualización',

        this.ultimaActualizacion.toLocaleString('es-MX')

      ],

      [],

      ['INDICADORES FINANCIEROS'],

      ['Indicador', 'Valor'],

      [

        'Ventas totales',

        this.metricas.ventas_totales

      ],

      [

        'Costos de producción',

        this.metricas.costo_produccion

      ],

      [

        'Gastos operativos',

        this.metricas.gastos_operativos

      ],

      [

        'Costos y gastos',

        this.costoTotal

      ],

      [

        'Utilidad estimada',

        this.metricas.utilidad_estimada

      ],

      [

        'Margen estimado (%)',

        this.margenEstimado.toFixed(2)

      ],

      [

        'Ticket promedio',

        this.ticketPromedio.toFixed(2)

      ],

      [],

      ['INDICADORES COMERCIALES'],

      [

        'Pedidos pagados',

        this.metricas.pedidos_pagados

      ],

      [

        'Pedidos pendientes',

        this.metricas.pedidos_pendientes

      ],

      [

        'Unidades vendidas',

        this.metricas.unidades_vendidas

      ],

      [

        'Unidades por pedido',

        this.unidadesPorPedido.toFixed(2)

      ],

      [

        'Meta acumulada',

        this.metaUnidades

      ],

      [

        'Cumplimiento (%)',

        this.cumplimientoMeta.toFixed(2)

      ],

      [

        'Unidades faltantes',

        this.unidadesFaltantes

      ],

      [],

      ['INVENTARIO Y PRODUCCIÓN'],

      [

        'Inventario físico',

        this.metricas.inventario_fisico

      ],

      [

        'Inventario reservado',

        this.metricas.inventario_reservado

      ],

      [

        'Inventario disponible',

        this.metricas.inventario_disponible

      ],

      [

        'Productos agotados',

        this.productosAgotados

      ],

      [

        'Productos con stock bajo',

        this.productosStockBajo

      ],

      [

        'Lotes de producción',

        this.metricas.lotes_produccion

      ],

      [

        'Unidades fabricadas',

        this.metricas.unidades_fabricadas

      ],

      [

        'Unidades aprobadas',

        this.metricas.unidades_aprobadas

      ],

      [

        'Unidades sin aprobación',

        this.unidadesNoAprobadas

      ],

      [

        'Aprobación (%)',

        this.porcentajeAprobacion.toFixed(2)

      ],

      [],

      ['VENTAS MENSUALES'],

      ['Mes', 'Pedidos', 'Ingresos']

    ];

    // ======================================
    // EXPORTAR VENTAS MENSUALES
    // ======================================

    for (const venta of this.ventasMensuales) {

      filas.push([

        venta.mes,

        venta.pedidos,

        venta.ingresos

      ]);

    }

    // ======================================
    // EXPORTAR PRODUCTOS VENDIDOS
    // ======================================

    filas.push([]);

    filas.push(['PRODUCTOS MÁS VENDIDOS']);

    filas.push([

      'Producto',

      'Aroma',

      'Unidades',

      'Ingresos brutos'

    ]);

    for (const producto of this.productos) {

      filas.push([

        producto.nombre,

        producto.aroma,

        producto.unidades,

        producto.ingresos_brutos

      ]);

    }

    // ======================================
    // EXPORTAR EXISTENCIAS
    // ======================================

    filas.push([]);

    filas.push(['EXISTENCIAS POR PRODUCTO']);

    filas.push([

      'Producto',

      'Aroma',

      'Físicas',

      'Reservadas',

      'Disponibles',

      'Estado'

    ]);

    for (const producto of this.existenciasProductos) {

      const estado =

        producto.stock_disponible <= 0

          ? 'Agotado'

          : producto.stock_disponible <= this.stockBajo

            ? 'Stock bajo'

            : 'Disponible';

      filas.push([

        producto.nombre,

        producto.aroma,

        producto.stock_fisico,

        producto.stock_reservado,

        producto.stock_disponible,

        estado

      ]);

    }

    // ======================================
    // EXPORTAR ALERTAS
    // ======================================

    filas.push([]);

    filas.push(['ALERTAS DE INVENTARIO']);

    filas.push([

      'Material',

      'Existencia',

      'Mínimo',

      'Unidad',

      'Estado'

    ]);

    for (const alerta of this.alertas) {

      filas.push([

        alerta.nombre,

        alerta.existencia,

        alerta.stock_minimo,

        alerta.unidad,

        alerta.estado

      ]);

    }

    // ======================================
    // GENERAR CONTENIDO CSV
    // ======================================

    const contenido = filas.map(

      fila => fila.map(valor => {

        let texto = String(valor ?? '');

        // Evitar que textos provenientes de la
        // base de datos se ejecuten como fórmulas.

        if (

          typeof valor === 'string' &&

          /^[\s]*[=+\-@]/.test(texto)

        ) {

          texto = "'" + texto;

        }

        return `"${texto.replace(/"/g, '""')}"`;

      }).join(',')

    ).join('\r\n');

    // ======================================
    // CREAR ARCHIVO
    // ======================================

    const archivo = new Blob(

      ['\uFEFF' + contenido],

      {

        type: 'text/csv;charset=utf-8;'

      }

    );

    const url = URL.createObjectURL(archivo);

    const enlace = document.createElement('a');

    const fecha = new Date()
      .toISOString()
      .slice(0, 10);

    enlace.href = url;

    enlace.download =
      `reporte_dashboard_lume_${fecha}.csv`;

    document.body.appendChild(enlace);

    enlace.click();

    enlace.remove();

    setTimeout(() => {

      URL.revokeObjectURL(url);

    }, 1000);

  }

  // ======================================
  // LIMPIEZA DEL COMPONENTE
  // ======================================

  ngOnDestroy(): void {

    this.destruir$.next();

    this.destruir$.complete();

    Object.values(this.graficas).forEach(

      grafica => grafica.destroy()

    );

    this.graficas = {};

    this.vistaPreparada = false;

  }

}