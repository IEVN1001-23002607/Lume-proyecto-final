
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders
} from '@angular/common/http';
import { finalize, switchMap } from 'rxjs';

interface Proveedor {
  idproveedor: number;
  nombre: string;
  estatus?: string;
}

interface Material {
  idmaterial: number;
  nombre: string;
  unidad?: string;
}

interface Compra {
  idcompra: number;
  folio: string;
  proveedor: string;
  fecha_compra: string;
  total: number | string;
  estado: string;
  observaciones?: string;
}

interface DetalleCompra {
  material_id: number | null;
  cantidad: number | null;
  unidad: string;
  precio_unitario: number | null;
}

interface FormularioCompra {
  proveedor_id: number | null;
  usuario_id: number | null;
  costo_envio: number;
  observaciones: string;
  detalles: DetalleCompra[];
}

interface FormularioRecepcion {
  usuario_id: number | null;
  observaciones: string;
}

interface RespuestaApi {
  exito?: boolean;
  mensaje?: string;
  error?: string;
  compras?: Compra[];
  proveedores?: Proveedor[];
  materiales?: Material[];
}

interface RespuestaCsrf {
  csrf_token?: string;
  csrfToken?: string;
}

type ModalCompra = 'nueva' | 'recepcion' | 'detalle' | null;
type FiltroCompra = 'Todas' | 'Pendientes' | 'Recibidas';

@Component({
  selector: 'app-compras',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './compras.html'
})
export class Compras implements OnInit {

  private readonly apiUrl = '/api';

  readonly unidades = ['g', 'kg', 'ml', 'L', 'pza'];

  compras: Compra[] = [];
  proveedores: Proveedor[] = [];
  materiales: Material[] = [];

  modalActivo: ModalCompra = null;
  compraSeleccionada: Compra | null = null;

  formulario: FormularioCompra = this.formularioVacio();
  recepcion: FormularioRecepcion = {
    usuario_id: null,
    observaciones: ''
  };

  cargando = false;
  cargandoCatalogos = false;
  guardando = false;

  error = '';
  errorModal = '';
  mensaje = '';

  busqueda = '';
  filtroEstado: FiltroCompra = 'Todas';
  paginaActual = 1;
  registrosPorPagina = 10;

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.cargarCompras();
  }

  private formularioVacio(): FormularioCompra {
    return {
      proveedor_id: null,
      usuario_id: null,
      costo_envio: 0,
      observaciones: '',
      detalles: [this.detalleVacio()]
    };
  }

  private detalleVacio(): DetalleCompra {
    return {
      material_id: null,
      cantidad: null,
      unidad: '',
      precio_unitario: null
    };
  }

  // =====================================
  // CONSULTAS
  // =====================================

  cargarCompras(): void {
    if (this.cargando || this.guardando) return;

    this.cargando = true;
    this.error = '';

    this.http.get<RespuestaApi>(
      `${this.apiUrl}/compras`,
      { withCredentials: true }
    ).pipe(
      finalize(() => this.cargando = false)
    ).subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.error = respuesta.mensaje ||
            'No se pudieron consultar las compras.';
          return;
        }

        this.compras = Array.isArray(respuesta.compras)
          ? respuesta.compras
          : [];

        this.ajustarPagina();
      },
      error: err => {
        this.error = this.obtenerError(err);
      }
    });
  }

  cargarCatalogos(): void {
    this.cargandoCatalogos = true;

    this.http.get<RespuestaApi>(
      `${this.apiUrl}/proveedores`,
      { withCredentials: true }
    ).pipe(
      switchMap(respuesta => {
        if (respuesta.exito === false) {
          throw new Error(
            respuesta.mensaje || 'No se pudieron consultar proveedores.'
          );
        }

        this.proveedores = Array.isArray(respuesta.proveedores)
          ? respuesta.proveedores.filter(
              p => !p.estatus || p.estatus === 'Activo'
            )
          : [];

        return this.http.get<RespuestaApi>(
          `${this.apiUrl}/inventario-mp/materiales`,
          { withCredentials: true }
        );
      }),
      finalize(() => this.cargandoCatalogos = false)
    ).subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.errorModal = respuesta.mensaje ||
            'No se pudieron consultar los materiales.';
          return;
        }

        this.materiales = Array.isArray(respuesta.materiales)
          ? respuesta.materiales
          : [];
      },
      error: err => {
        this.errorModal = err instanceof HttpErrorResponse
          ? this.obtenerError(err)
          : (err?.message || 'Error al cargar los catálogos.');
      }
    });
  }

  // =====================================
  // INDICADORES
  // =====================================

  get totalCompras(): number {
    return this.compras.length;
  }

  get totalPendientes(): number {
    return this.compras.filter(
      c => this.esPendiente(c)
    ).length;
  }

  get totalRecibidas(): number {
    return this.compras.filter(
      c => this.esRecibida(c)
    ).length;
  }

  get importeCompras(): number {
    return this.compras.reduce(
      (suma, compra) =>
        suma + (Number(compra.total) || 0),
      0
    );
  }

  private normalizarEstado(estado: string): string {
    return String(estado || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  esPendiente(compra: Compra): boolean {
    return [
      'pendiente',
      'pendiente de recepcion'
    ].includes(this.normalizarEstado(compra.estado));
  }

  esRecibida(compra: Compra): boolean {
    return [
      'recibida',
      'recibido',
      'recepcionada',
      'completada',
      'completo'
    ].includes(this.normalizarEstado(compra.estado));
  }

  // =====================================
  // FILTROS Y PAGINACIÓN
  // =====================================

  get comprasFiltradas(): Compra[] {
    const texto = this.busqueda.trim().toLowerCase();

    return this.compras.filter(compra => {
      const coincideEstado =
        this.filtroEstado === 'Todas' ||
        (this.filtroEstado === 'Pendientes' &&
          this.esPendiente(compra)) ||
        (this.filtroEstado === 'Recibidas' &&
          this.esRecibida(compra));

      const coincideBusqueda = [
        compra.folio,
        compra.proveedor,
        compra.fecha_compra,
        compra.estado,
        compra.idcompra
      ].some(valor =>
        String(valor ?? '').toLowerCase().includes(texto)
      );

      return coincideEstado && coincideBusqueda;
    });
  }

  get totalPaginas(): number {
    return Math.max(
      1,
      Math.ceil(
        this.comprasFiltradas.length / this.registrosPorPagina
      )
    );
  }

  get paginaVisible(): number {
    return Math.min(this.paginaActual, this.totalPaginas);
  }

  get comprasPaginadas(): Compra[] {
    const inicio =
      (this.paginaVisible - 1) * this.registrosPorPagina;

    return this.comprasFiltradas.slice(
      inicio,
      inicio + this.registrosPorPagina
    );
  }

  get registroInicio(): number {
    return this.comprasFiltradas.length
      ? (this.paginaVisible - 1) * this.registrosPorPagina + 1
      : 0;
  }

  get registroFin(): number {
    return Math.min(
      this.paginaVisible * this.registrosPorPagina,
      this.comprasFiltradas.length
    );
  }

  cambiarFiltros(): void {
    this.paginaActual = 1;
  }

  cambiarLimite(valor: number): void {
    if (![5, 10, 20].includes(valor)) return;

    this.registrosPorPagina = valor;
    this.paginaActual = 1;
  }

  paginaAnterior(): void {
    this.paginaActual = Math.max(1, this.paginaVisible - 1);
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

  limpiarFiltros(): void {
    this.busqueda = '';
    this.filtroEstado = 'Todas';
    this.paginaActual = 1;
  }

  // =====================================
  // MODALES
  // =====================================

  abrirNuevaCompra(): void {
    this.formulario = this.formularioVacio();
    this.compraSeleccionada = null;
    this.errorModal = '';
    this.modalActivo = 'nueva';
    this.cargarCatalogos();
  }

  abrirRecepcion(compra: Compra): void {
    if (!this.esPendiente(compra)) return;

    this.compraSeleccionada = { ...compra };
    this.recepcion = {
      usuario_id: null,
      observaciones: ''
    };
    this.errorModal = '';
    this.modalActivo = 'recepcion';
  }

  abrirDetalle(compra: Compra): void {
    this.compraSeleccionada = { ...compra };
    this.errorModal = '';
    this.modalActivo = 'detalle';
  }

  cerrarModal(): void {
    if (this.guardando) return;

    this.modalActivo = null;
    this.compraSeleccionada = null;
    this.errorModal = '';
  }

  // =====================================
  // DETALLES DE LA COMPRA
  // =====================================

  agregarMaterial(): void {
    this.formulario.detalles.push(this.detalleVacio());
  }

  quitarMaterial(indice: number): void {
    if (this.formulario.detalles.length <= 1) return;

    this.formulario.detalles.splice(indice, 1);
  }

  get subtotalCompra(): number {
    return this.formulario.detalles.reduce(
      (total, detalle) => {
        const cantidad = Number(detalle.cantidad) || 0;
        const precio = Number(detalle.precio_unitario) || 0;
        return total + cantidad * precio;
      },
      0
    );
  }

  get totalCompra(): number {
    return this.subtotalCompra +
      (Number(this.formulario.costo_envio) || 0);
  }

  // =====================================
  // CSRF
  // =====================================

  private obtenerCsrf() {
    return this.http.get<RespuestaCsrf>(
      `${this.apiUrl}/auth/csrf`,
      { withCredentials: true }
    );
  }

  private encabezadosCsrf(
    respuesta: RespuestaCsrf
  ): HttpHeaders {
    const token =
      respuesta.csrf_token ||
      respuesta.csrfToken ||
      '';

    return new HttpHeaders({
      'X-CSRF-Token': token
    });
  }

  // =====================================
  // VALIDAR COMPRA
  // =====================================

  private validarCompra(): boolean {
    const f = this.formulario;

    if (!f.proveedor_id || !f.usuario_id) {
      this.errorModal =
        'Selecciona un proveedor e indica el ID del responsable.';
      return false;
    }

    if (!Number.isInteger(Number(f.usuario_id)) ||
        Number(f.usuario_id) <= 0) {
      this.errorModal = 'Ingresa un ID de usuario válido.';
      return false;
    }

    if (!Number.isFinite(Number(f.costo_envio)) ||
        Number(f.costo_envio) < 0) {
      this.errorModal = 'El costo de envío no es válido.';
      return false;
    }

    if (!f.detalles.length) {
      this.errorModal = 'Agrega al menos un material.';
      return false;
    }

    for (let i = 0; i < f.detalles.length; i++) {
      const d = f.detalles[i];

      if (!d.material_id || !d.unidad) {
        this.errorModal =
          `Completa el material y la unidad de la fila ${i + 1}.`;
        return false;
      }

      if (
        d.cantidad === null ||
        !Number.isFinite(Number(d.cantidad)) ||
        Number(d.cantidad) <= 0
      ) {
        this.errorModal =
          `La cantidad de la fila ${i + 1} debe ser mayor que cero.`;
        return false;
      }

      if (
        d.precio_unitario === null ||
        !Number.isFinite(Number(d.precio_unitario)) ||
        Number(d.precio_unitario) < 0
      ) {
        this.errorModal =
          `El precio de la fila ${i + 1} no es válido.`;
        return false;
      }
    }

    return true;
  }

  // =====================================
  // REGISTRAR COMPRA
  // =====================================

  guardarCompra(): void {
    if (this.guardando || this.cargandoCatalogos) return;

    this.errorModal = '';

    if (!this.validarCompra()) return;

    const datos = {
      proveedor_id: Number(this.formulario.proveedor_id),
      usuario_id: Number(this.formulario.usuario_id),
      costo_envio: Number(this.formulario.costo_envio),
      observaciones: this.formulario.observaciones.trim(),
      detalles: this.formulario.detalles.map(d => ({
        material_id: Number(d.material_id),
        cantidad: Number(d.cantidad),
        unidad: d.unidad,
        precio_unitario: Number(d.precio_unitario)
      }))
    };

    this.guardando = true;

    this.obtenerCsrf().pipe(
      switchMap(csrf =>
        this.http.post<RespuestaApi>(
          `${this.apiUrl}/compras`,
          datos,
          {
            withCredentials: true,
            headers: this.encabezadosCsrf(csrf)
          }
        )
      ),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.errorModal = respuesta.mensaje ||
            respuesta.error ||
            'No se pudo registrar la compra.';
          return;
        }

        this.modalActivo = null;
        this.mensaje = respuesta.mensaje ||
          'Compra registrada. Queda pendiente de recepción.';

        this.cargarCompras();
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }

  // =====================================
  // CONFIRMAR RECEPCIÓN
  // =====================================

  confirmarRecepcion(): void {
    const compra = this.compraSeleccionada;

    if (
      this.guardando ||
      this.modalActivo !== 'recepcion' ||
      !compra ||
      !this.esPendiente(compra)
    ) return;

    if (
      !this.recepcion.usuario_id ||
      !Number.isInteger(Number(this.recepcion.usuario_id)) ||
      Number(this.recepcion.usuario_id) <= 0
    ) {
      this.errorModal =
        'Ingresa un ID válido del usuario que recibe.';
      return;
    }

    const datos = {
      usuario_id: Number(this.recepcion.usuario_id),
      observaciones: this.recepcion.observaciones.trim()
    };

    this.guardando = true;
    this.errorModal = '';

    this.obtenerCsrf().pipe(
      switchMap(csrf =>
        this.http.post<RespuestaApi>(
          `${this.apiUrl}/compras/${compra.idcompra}/recepciones/confirmar`,
          datos,
          {
            withCredentials: true,
            headers: this.encabezadosCsrf(csrf)
          }
        )
      ),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.errorModal = respuesta.mensaje ||
            respuesta.error ||
            'No se pudo confirmar la recepción.';
          return;
        }

        this.modalActivo = null;
        this.compraSeleccionada = null;

        this.mensaje = respuesta.mensaje ||
          'Recepción confirmada. El inventario fue actualizado.';

        this.cargarCompras();
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }

  // =====================================
  // ERRORES
  // =====================================

  private obtenerError(error: HttpErrorResponse): string {
    const mensajeServidor =
      error.error && typeof error.error === 'object'
        ? error.error.mensaje || error.error.error
        : null;

    if (error.status === 0) {
      return 'No se pudo conectar con Flask.';
    }

    if (error.status === 400) {
      return mensajeServidor || 'Revisa los datos ingresados.';
    }

    if (error.status === 401) {
      return 'Tu sesión expiró. Inicia sesión nuevamente.';
    }

    if (error.status === 403) {
      return mensajeServidor ||
        'No tienes permisos para realizar esta operación.';
    }

    if (error.status === 404) {
      return 'No se encontró la compra o la ruta solicitada.';
    }

    if (error.status === 405) {
      return 'Flask no permite este método en la ruta.';
    }

    if (error.status === 409) {
      return mensajeServidor ||
        'La compra tiene un conflicto con su estado actual.';
    }

    return mensajeServidor ||
      'Ocurrió un error al procesar la solicitud.';
  }
}
