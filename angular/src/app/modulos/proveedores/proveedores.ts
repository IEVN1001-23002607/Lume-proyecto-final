
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders
} from '@angular/common/http';
import { finalize, switchMap } from 'rxjs';

export interface Proveedor {
  idproveedor: number;
  nombre: string;
  contacto: string;
  telefono: string;
  correo: string;
  direccion: string;
  materiales_suministra: string;
  precio_referencia: string | number | null;
  estatus: 'Activo' | 'Inactivo';
}

type ModalProveedor =
  'registrar' | 'editar' | 'desactivar' | 'reactivar' | null;

type FiltroEstado = 'Todos' | 'Activo' | 'Inactivo';

interface RespuestaProveedores {
  exito?: boolean;
  proveedores: Proveedor[];
  mensaje?: string;
}

interface RespuestaOperacion {
  exito?: boolean;
  mensaje?: string;
  error?: string;
}

interface RespuestaCsrf {
  csrf_token?: string;
  csrfToken?: string;
}

@Component({
  selector: 'app-proveedores',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './proveedores.html'
})
export class Proveedores implements OnInit {

  private readonly apiUrl = '/api';

  proveedores: Proveedor[] = [];
  formulario: Proveedor = this.formularioVacio();

  proveedorSeleccionado: Proveedor | null = null;
  modalActivo: ModalProveedor = null;

  cargando = false;
  guardando = false;

  error = '';
  errorModal = '';
  mensaje = '';

  busqueda = '';
  filtroEstado: FiltroEstado = 'Todos';

  paginaActual = 1;
  registrosPorPagina = 10;

  readonly opcionesPaginacion = [5, 10, 20];

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.cargarProveedores();
  }

  private formularioVacio(): Proveedor {
    return {
      idproveedor: 0,
      nombre: '',
      contacto: '',
      telefono: '',
      correo: '',
      direccion: '',
      materiales_suministra: '',
      precio_referencia: null,
      estatus: 'Activo'
    };
  }

  // CONSULTAR
  cargarProveedores(): void {
    if (this.cargando || this.guardando) return;

    this.cargando = true;
    this.error = '';

    this.http.get<RespuestaProveedores>(
      `${this.apiUrl}/proveedores`,
      { withCredentials: true }
    ).pipe(
      finalize(() => this.cargando = false)
    ).subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.error = respuesta.mensaje ||
            'No se pudieron cargar los proveedores.';
          return;
        }

        this.proveedores = Array.isArray(respuesta.proveedores)
          ? respuesta.proveedores
          : [];

        this.ajustarPagina();
      },
      error: err => {
        this.error = this.obtenerError(err);
      }
    });
  }

  // INDICADORES
  get totalProveedores(): number {
    return this.proveedores.length;
  }

  get totalActivos(): number {
    return this.proveedores.filter(
      p => p.estatus === 'Activo'
    ).length;
  }

  get totalInactivos(): number {
    return this.proveedores.filter(
      p => p.estatus === 'Inactivo'
    ).length;
  }

  // FILTROS Y PAGINACIÓN
  get proveedoresFiltrados(): Proveedor[] {
    const texto = this.busqueda.trim().toLowerCase();

    return this.proveedores.filter(proveedor => {
      const coincideEstado =
        this.filtroEstado === 'Todos' ||
        proveedor.estatus === this.filtroEstado;

      const coincideTexto = [
        proveedor.nombre,
        proveedor.contacto,
        proveedor.telefono,
        proveedor.correo,
        proveedor.materiales_suministra,
        proveedor.direccion
      ].some(valor =>
        String(valor ?? '').toLowerCase().includes(texto)
      );

      return coincideEstado && coincideTexto;
    });
  }

  get totalPaginas(): number {
    return Math.max(
      1,
      Math.ceil(
        this.proveedoresFiltrados.length /
        this.registrosPorPagina
      )
    );
  }

  get paginaVisible(): number {
    return Math.min(this.paginaActual, this.totalPaginas);
  }

  get proveedoresPaginados(): Proveedor[] {
    const inicio =
      (this.paginaVisible - 1) * this.registrosPorPagina;

    return this.proveedoresFiltrados.slice(
      inicio,
      inicio + this.registrosPorPagina
    );
  }

  get registroInicio(): number {
    return this.proveedoresFiltrados.length
      ? (this.paginaVisible - 1) * this.registrosPorPagina + 1
      : 0;
  }

  get registroFin(): number {
    return Math.min(
      this.paginaVisible * this.registrosPorPagina,
      this.proveedoresFiltrados.length
    );
  }

  cambiarFiltros(): void {
    this.paginaActual = 1;
  }

  cambiarLimite(valor: number): void {
    if (!this.opcionesPaginacion.includes(valor)) return;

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

  limpiarFiltros(): void {
    this.busqueda = '';
    this.filtroEstado = 'Todos';
    this.paginaActual = 1;
  }

  // MODALES
  abrirRegistrar(): void {
    this.formulario = this.formularioVacio();
    this.proveedorSeleccionado = null;
    this.errorModal = '';
    this.modalActivo = 'registrar';
  }

  abrirEditar(proveedor: Proveedor): void {
    this.proveedorSeleccionado = { ...proveedor };
    this.formulario = { ...proveedor };
    this.errorModal = '';
    this.modalActivo = 'editar';
  }

  abrirDesactivar(proveedor: Proveedor): void {
    this.proveedorSeleccionado = { ...proveedor };
    this.errorModal = '';
    this.modalActivo = 'desactivar';
  }

  abrirReactivar(proveedor: Proveedor): void {
    this.proveedorSeleccionado = { ...proveedor };
    this.errorModal = '';
    this.modalActivo = 'reactivar';
  }

  cerrarModal(): void {
    if (this.guardando) return;

    this.modalActivo = null;
    this.proveedorSeleccionado = null;
    this.formulario = this.formularioVacio();
    this.errorModal = '';
  }

  // CSRF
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

  // VALIDAR
  private validarFormulario(): boolean {
    const p = this.formulario;

    if (!p.nombre.trim()) {
      this.errorModal = 'Ingresa el nombre del proveedor.';
      return false;
    }

    if (!p.telefono.trim()) {
      this.errorModal = 'Ingresa el teléfono.';
      return false;
    }

    if (!p.materiales_suministra.trim()) {
      this.errorModal =
        'Indica los materiales que suministra.';
      return false;
    }

    if (
      p.correo.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.correo.trim())
    ) {
      this.errorModal =
        'Ingresa un correo electrónico válido.';
      return false;
    }

    if (
      p.precio_referencia !== null &&
      p.precio_referencia !== '' &&
      (
        !Number.isFinite(Number(p.precio_referencia)) ||
        Number(p.precio_referencia) < 0
      )
    ) {
      this.errorModal =
        'El precio de referencia debe ser válido.';
      return false;
    }

    return true;
  }

  private obtenerDatos() {
    const p = this.formulario;

    return {
      nombre: p.nombre.trim(),
      contacto: p.contacto.trim(),
      telefono: p.telefono.trim(),
      correo: p.correo.trim(),
      direccion: p.direccion.trim(),
      materiales_suministra:
        p.materiales_suministra.trim(),
      precio_referencia:
        p.precio_referencia === null ||
        p.precio_referencia === ''
          ? null
          : Number(p.precio_referencia),
      estatus: p.estatus
    };
  }

  // REGISTRAR Y EDITAR
  guardarProveedor(): void {
    if (this.guardando) return;

    this.errorModal = '';

    if (!this.validarFormulario()) return;

    const modo = this.modalActivo;

    if (modo !== 'registrar' && modo !== 'editar') return;

    if (modo === 'editar' && !this.proveedorSeleccionado) {
      return;
    }

    const id = this.proveedorSeleccionado?.idproveedor;

    this.guardando = true;

    this.obtenerCsrf().pipe(
      switchMap(csrf => {
        const opciones = {
          withCredentials: true,
          headers: this.encabezadosCsrf(csrf)
        };

        if (modo === 'registrar') {
          return this.http.post<RespuestaOperacion>(
            `${this.apiUrl}/proveedores`,
            this.obtenerDatos(),
            opciones
          );
        }

        return this.http.put<RespuestaOperacion>(
          `${this.apiUrl}/proveedores/${id}`,
          this.obtenerDatos(),
          opciones
        );
      }),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.errorModal =
            respuesta.mensaje ||
            respuesta.error ||
            'No se pudo guardar el proveedor.';
          return;
        }

        this.modalActivo = null;
        this.proveedorSeleccionado = null;
        this.formulario = this.formularioVacio();

        this.mensaje = respuesta.mensaje ||
          (modo === 'registrar'
            ? 'Proveedor registrado correctamente.'
            : 'Proveedor actualizado correctamente.');

        this.cargarProveedores();
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }

  // DESACTIVAR Y REACTIVAR
  confirmarCambioEstado(): void {
    if (this.guardando || !this.proveedorSeleccionado) {
      return;
    }

    const modo = this.modalActivo;

    if (modo !== 'desactivar' && modo !== 'reactivar') {
      return;
    }

    const id = this.proveedorSeleccionado.idproveedor;

    this.guardando = true;
    this.errorModal = '';

    this.obtenerCsrf().pipe(
      switchMap(csrf => {
        const opciones = {
          withCredentials: true,
          headers: this.encabezadosCsrf(csrf)
        };

        if (modo === 'desactivar') {
          return this.http.delete<RespuestaOperacion>(
            `${this.apiUrl}/proveedores/${id}`,
            opciones
          );
        }

        return this.http.patch<RespuestaOperacion>(
          `${this.apiUrl}/proveedores/${id}/activar`,
          {},
          opciones
        );
      }),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.errorModal =
            respuesta.mensaje ||
            respuesta.error ||
            'No se pudo cambiar el estado.';
          return;
        }

        this.modalActivo = null;
        this.proveedorSeleccionado = null;

        this.mensaje = respuesta.mensaje ||
          (modo === 'desactivar'
            ? 'Proveedor desactivado correctamente.'
            : 'Proveedor reactivado correctamente.');

        this.cargarProveedores();
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }

  // ERRORES
  private obtenerError(error: HttpErrorResponse): string {
    const mensajeServidor =
      error.error && typeof error.error === 'object'
        ? error.error.mensaje || error.error.error
        : null;

    if (error.status === 0) {
      return 'No se pudo conectar con Flask.';
    }

    if (error.status === 401) {
      return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
    }

    if (error.status === 403) {
      return mensajeServidor ||
        'No tienes permisos para realizar esta operación.';
    }

    if (error.status === 404) {
      return 'Proveedor o ruta no encontrada.';
    }

    if (error.status === 405) {
      return 'El servidor no permite este método.';
    }

    if (error.status === 409) {
      return mensajeServidor ||
        'Existe un conflicto con los datos del proveedor.';
    }

    return mensajeServidor ||
      'Ocurrió un error al procesar la solicitud.';
  }
}
