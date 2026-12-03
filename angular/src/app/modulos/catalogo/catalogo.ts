
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';
import { forkJoin, finalize } from 'rxjs';

// ======================================
// INTERFACES
// ======================================

interface ProductoCatalogo {
  idproducto?: number;
  producto_id?: number;
  id?: number;

  nombre: string;
  aroma: string;
  presentacion: string;
  precio_venta: number | string;

  cantidad_fisica?: number;
  cantidad_reservada?: number;
  disponible?: number;

  inventario_encontrado?: boolean;
}

interface ExistenciaPT {
  idproducto?: number;
  producto_id?: number;
  id?: number;

  producto?: string;
  presentacion?: string;

  cantidad_fisica?: number | string;
  cantidad_reservada?: number | string;
  disponible?: number | string;
}

interface RespuestaCatalogo {
  exito?: boolean;
  productos?: ProductoCatalogo[];
  mensaje?: string;
  error?: string;
}

interface RespuestaInventario {
  exito?: boolean;
  existencias?: ExistenciaPT[];
  mensaje?: string;
  error?: string;
}

// ======================================
// COMPONENTE
// ======================================

@Component({
  selector: 'app-catalogo',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './catalogo.html'
})
export class Catalogo implements OnInit {

  private readonly apiUrl = '/api';

  // ======================================
  // ENCABEZADO
  // ======================================

  readonly titulo = 'Catálogo y carrito';

  readonly descripcion =
    'Consulta los productos publicados en la tienda LUMÉ, ' +
    'sus precios y las unidades disponibles para venta. ' +
    'Las existencias se obtienen del módulo Inventario terminado ' +
    'y se actualizan automáticamente.';

  // ======================================
  // DATOS
  // ======================================

  productos: ProductoCatalogo[] = [];

  cargando = false;
  error = '';

  // ======================================
  // BÚSQUEDA
  // ======================================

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
    this.cargarProductos();
  }

  // ======================================
  // CARGAR PRODUCTOS E INVENTARIO
  // ======================================

  cargarProductos(): void {

    if (this.cargando) return;

    this.cargando = true;
    this.error = '';

    forkJoin({
      catalogo: this.http.get<RespuestaCatalogo>(
        `${this.apiUrl}/catalogo/productos`,
        { withCredentials: true }
      ),

      inventario: this.http.get<RespuestaInventario>(
        `${this.apiUrl}/inventario-pt/existencias`,
        { withCredentials: true }
      )
    })
    .pipe(
      finalize(() => {
        this.cargando = false;
      })
    )
    .subscribe({

      next: ({ catalogo, inventario }) => {

        if (
          catalogo.exito === false ||
          inventario.exito === false
        ) {
          this.error =
            catalogo.mensaje ||
            inventario.mensaje ||
            catalogo.error ||
            inventario.error ||
            'No se pudieron consultar los productos.';

          this.productos = [];
          return;
        }

        const productos = Array.isArray(
          catalogo.productos
        )
          ? catalogo.productos
          : [];

        const existencias = Array.isArray(
          inventario.existencias
        )
          ? inventario.existencias
          : [];

        // Relacionar catálogo con inventario terminado.
        this.productos = productos.map(producto => {

          const idProducto =
            producto.idproducto ??
            producto.producto_id ??
            producto.id;

          // Buscar primero por ID.
          let existencia = existencias.find(item => {

            const idExistencia =
              item.idproducto ??
              item.producto_id ??
              item.id;

            return (
              idProducto != null &&
              idExistencia != null &&
              String(idProducto) === String(idExistencia)
            );
          });

          // Si no hay ID, buscar por nombre y presentación.
          if (!existencia) {

            const nombreProducto =
              this.normalizar(producto.nombre);

            const presentacionProducto =
              this.normalizar(producto.presentacion);

            existencia = existencias.find(item => {

              const nombreInventario =
                this.normalizar(item.producto);

              const presentacionInventario =
                this.normalizar(item.presentacion);

              return (
                nombreProducto === nombreInventario &&
                presentacionProducto === presentacionInventario
              );
            });
          }

          // Si no existe un registro de inventario,
          // no inventamos cantidades.
          if (!existencia) {
            return {
              ...producto,
              cantidad_fisica: undefined,
              cantidad_reservada: undefined,
              disponible: undefined,
              inventario_encontrado: false
            };
          }

          const fisica = this.numeroSeguro(
            existencia.cantidad_fisica
          );

          const reservada = this.numeroSeguro(
            existencia.cantidad_reservada
          );

          const disponible =
            existencia.disponible !== null &&
            existencia.disponible !== undefined
              ? this.numeroSeguro(existencia.disponible)
              : Math.max(0, fisica - reservada);

          return {
            ...producto,
            cantidad_fisica: fisica,
            cantidad_reservada: reservada,
            disponible: Math.max(0, disponible),
            inventario_encontrado: true
          };

        });

        this.ajustarPagina();
      },

      error: (err: HttpErrorResponse) => {
        this.productos = [];
        this.error = this.obtenerError(err);
      }

    });
  }

  // ======================================
  // NORMALIZAR TEXTO
  // ======================================

  private normalizar(
    valor: unknown
  ): string {

    return String(valor ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  // ======================================
  // CONVERTIR NÚMEROS
  // ======================================

  private numeroSeguro(
    valor: unknown
  ): number {

    if (
      valor === null ||
      valor === undefined ||
      valor === ''
    ) {
      return 0;
    }

    const numero = Number(valor);

    return Number.isFinite(numero)
      ? numero
      : 0;
  }

  // ======================================
  // BÚSQUEDA
  // ======================================

  get productosFiltrados(): ProductoCatalogo[] {

    const texto = this.normalizar(this.busqueda);

    if (!texto) {
      return this.productos;
    }

    return this.productos.filter(producto => {

      const valores = [
        producto.nombre,
        producto.aroma,
        producto.presentacion,
        producto.precio_venta,
        producto.cantidad_fisica,
        producto.cantidad_reservada,
        producto.disponible
      ];

      return valores.some(valor =>
        this.normalizar(valor).includes(texto)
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
        this.productosFiltrados.length /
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

  get productosPaginados(): ProductoCatalogo[] {

    const inicio =
      (this.paginaVisible - 1) *
      this.registrosPorPagina;

    return this.productosFiltrados.slice(
      inicio,
      inicio + this.registrosPorPagina
    );
  }

  get registroInicio(): number {

    if (this.productosFiltrados.length === 0) {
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
      this.productosFiltrados.length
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

  private ajustarPagina(): void {

    this.paginaActual = Math.min(
      this.paginaActual,
      this.totalPaginas
    );
  }

  // ======================================
  // FORMATO DE PRECIO
  // ======================================

  formatearPrecio(
    precio: number | string
  ): string {

    const numero = Number(precio);

    if (!Number.isFinite(numero)) {
      return '—';
    }

    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN'
    }).format(numero);
  }

  // ======================================
  // MENSAJES DE ERROR
  // ======================================

  private obtenerError(
    err: HttpErrorResponse
  ): string {

    if (err.status === 0) {
      return 'No se pudo conectar con el servidor Flask.';
    }

    if (err.status === 401) {
      return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
    }

    if (err.status === 403) {
      return 'No tienes permisos para consultar el catálogo.';
    }

    if (err.status === 404) {
      return 'No se encontró la ruta solicitada en Flask.';
    }

    if (err.status === 500) {
      return (
        err.error?.mensaje ||
        err.error?.error ||
        'Ocurrió un error interno en Flask.'
      );
    }

    return (
      err.error?.mensaje ||
      err.error?.error ||
      'No se pudieron cargar los productos.'
    );
  }

}
