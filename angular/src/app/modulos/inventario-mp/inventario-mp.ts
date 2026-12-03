
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders
} from '@angular/common/http';
import { finalize, switchMap } from 'rxjs';

interface Material {
  idmaterial?: number;
  nombre: string;
  categoria: string;
  existencia: number | string;
  unidad_base: string;
  stock_minimo: number | string;
  estado: string;
}

interface Movimiento {
  idmovimiento?: number;
  material: string;
  tipo: string;
  cantidad: number | string;
  fecha: string;
}

interface Alerta {
  idmaterial?: number;
  nombre: string;
  existencia: number | string;
  stock_minimo: number | string;
  estado: string;
}

interface FormularioMaterial {
  nombre: string;
  categoria: string;
  unidad_medida: string;
  stock_minimo: number | null;
}

interface RespuestaApi {
  exito?: boolean;
  mensaje?: string;
  error?: string;
  materiales?: Material[];
  movimientos?: Movimiento[];
  alertas?: Alerta[];
}

interface RespuestaCsrf {
  csrf_token?: string;
  csrfToken?: string;
}

type Pestana = 'materiales' | 'movimientos' | 'alertas';
type ModalInventario = 'registrar' | 'detalle' | null;

@Component({
  selector: 'app-inventario-mp',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './inventario-mp.html'
})
export class InventarioMp implements OnInit {

  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api';

  readonly categorias = [
    'Cera',
    'Esencia',
    'Mecha',
    'Recipiente',
    'Empaque',
    'Otro'
  ];

  readonly unidades = ['g', 'kg', 'ml', 'L', 'pza'];

  readonly titulo = 'Inventario de materias primas';

  readonly descripcion =
    'Administra los insumos utilizados para elaborar las velas ' +
    'LUMÉ, consulta sus existencias y supervisa movimientos y alertas.';

  materiales: Material[] = [];
  movimientos: Movimiento[] = [];
  alertas: Alerta[] = [];

  pestanaActiva: Pestana = 'materiales';
  modalActivo: ModalInventario = null;

  materialSeleccionado: Material | null = null;

  formulario: FormularioMaterial = this.formularioVacio();

  cargando = false;
  guardando = false;

  error = '';
  errorModal = '';
  mensaje = '';

  busqueda = '';
  filtroCategoria = 'Todas';

  paginaActual = 1;
  registrosPorPagina = 10;

  readonly opcionesPaginacion = [5, 10, 20];

  ngOnInit(): void {
    this.cargarMateriales();
    this.cargarAlertas();
  }

  private formularioVacio(): FormularioMaterial {
    return {
      nombre: '',
      categoria: '',
      unidad_medida: '',
      stock_minimo: null
    };
  }

  // =====================================
  // CONSULTAS
  // =====================================

  cargarMateriales(): void {
    this.cargando = true;
    this.error = '';

    this.http.get<RespuestaApi>(
      `${this.apiUrl}/inventario-mp/materiales`,
      { withCredentials: true }
    ).pipe(
      finalize(() => this.cargando = false)
    ).subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.error = respuesta.mensaje ||
            'No se pudieron cargar los materiales.';
          return;
        }

        this.materiales = Array.isArray(respuesta.materiales)
          ? respuesta.materiales
          : [];

        this.ajustarPagina();
      },
      error: err => {
        this.error = this.obtenerError(err);
      }
    });
  }

  cargarMovimientos(): void {
    this.cargando = true;
    this.error = '';

    this.http.get<RespuestaApi>(
      `${this.apiUrl}/inventario-mp/movimientos`,
      { withCredentials: true }
    ).pipe(
      finalize(() => this.cargando = false)
    ).subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.error = respuesta.mensaje ||
            'No se pudieron cargar los movimientos.';
          return;
        }

        this.movimientos = Array.isArray(respuesta.movimientos)
          ? respuesta.movimientos
          : [];

        this.ajustarPagina();
      },
      error: err => {
        this.error = this.obtenerError(err);
      }
    });
  }

  cargarAlertas(): void {
    this.http.get<RespuestaApi>(
      `${this.apiUrl}/inventario-mp/alertas`,
      { withCredentials: true }
    ).subscribe({
      next: respuesta => {
        this.alertas = Array.isArray(respuesta.alertas)
          ? respuesta.alertas
          : [];

        this.ajustarPagina();
      },
      error: err => {
        if (this.pestanaActiva === 'alertas') {
          this.error = this.obtenerError(err);
        }
      }
    });
  }

  actualizarVista(): void {
    if (this.cargando) return;

    if (this.pestanaActiva === 'materiales') {
      this.cargarMateriales();
    } else if (this.pestanaActiva === 'movimientos') {
      this.cargarMovimientos();
    } else {
      this.cargarAlertas();
    }
  }

  cambiarPestana(pestana: Pestana): void {
    this.pestanaActiva = pestana;
    this.busqueda = '';
    this.filtroCategoria = 'Todas';
    this.paginaActual = 1;
    this.error = '';

    this.actualizarVista();
  }

  // =====================================
  // INDICADORES
  // =====================================

  get totalMateriales(): number {
    return this.materiales.length;
  }

  get materialesDisponibles(): number {
    return this.materiales.filter(
      m => Number(m.existencia) > 0
    ).length;
  }

  get materialesAgotados(): number {
    return this.materiales.filter(
      m => Number(m.existencia) <= 0
    ).length;
  }

  get materialesBajoMinimo(): number {
    return this.materiales.filter(
      m => Number(m.existencia) <= Number(m.stock_minimo)
    ).length;
  }

  // =====================================
  // FILTROS
  // =====================================

  get materialesFiltrados(): Material[] {
    const texto = this.busqueda.trim().toLowerCase();

    return this.materiales.filter(m => {
      const coincideCategoria =
        this.filtroCategoria === 'Todas' ||
        m.categoria === this.filtroCategoria;

      const coincideTexto = [
        m.nombre,
        m.categoria,
        m.unidad_base,
        m.estado
      ].some(valor =>
        String(valor ?? '').toLowerCase().includes(texto)
      );

      return coincideCategoria && coincideTexto;
    });
  }

  get movimientosFiltrados(): Movimiento[] {
    const texto = this.busqueda.trim().toLowerCase();

    return this.movimientos.filter(m =>
      [
        m.material,
        m.tipo,
        m.cantidad,
        m.fecha
      ].some(valor =>
        String(valor ?? '').toLowerCase().includes(texto)
      )
    );
  }

  get alertasFiltradas(): Alerta[] {
    const texto = this.busqueda.trim().toLowerCase();

    return this.alertas.filter(a =>
      [
        a.nombre,
        a.estado,
        a.existencia,
        a.stock_minimo
      ].some(valor =>
        String(valor ?? '').toLowerCase().includes(texto)
      )
    );
  }

  get totalRegistros(): number {
    if (this.pestanaActiva === 'materiales') {
      return this.materialesFiltrados.length;
    }

    if (this.pestanaActiva === 'movimientos') {
      return this.movimientosFiltrados.length;
    }

    return this.alertasFiltradas.length;
  }

  // =====================================
  // PAGINACIÓN
  // =====================================

  get totalPaginas(): number {
    return Math.max(
      1,
      Math.ceil(this.totalRegistros / this.registrosPorPagina)
    );
  }

  get paginaVisible(): number {
    return Math.min(this.paginaActual, this.totalPaginas);
  }

  get registroInicio(): number {
    return this.totalRegistros
      ? (this.paginaVisible - 1) * this.registrosPorPagina + 1
      : 0;
  }

  get registroFin(): number {
    return Math.min(
      this.paginaVisible * this.registrosPorPagina,
      this.totalRegistros
    );
  }

  get materialesPaginados(): Material[] {
    const inicio =
      (this.paginaVisible - 1) * this.registrosPorPagina;

    return this.materialesFiltrados.slice(
      inicio,
      inicio + this.registrosPorPagina
    );
  }

  get movimientosPaginados(): Movimiento[] {
    const inicio =
      (this.paginaVisible - 1) * this.registrosPorPagina;

    return this.movimientosFiltrados.slice(
      inicio,
      inicio + this.registrosPorPagina
    );
  }

  get alertasPaginadas(): Alerta[] {
    const inicio =
      (this.paginaVisible - 1) * this.registrosPorPagina;

    return this.alertasFiltradas.slice(
      inicio,
      inicio + this.registrosPorPagina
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
    this.filtroCategoria = 'Todas';
    this.paginaActual = 1;
  }

  // =====================================
  // ESTADOS
  // =====================================

  estaBajoMinimo(material: Material): boolean {
    return Number(material.existencia) <=
      Number(material.stock_minimo);
  }

  estaAgotado(material: Material): boolean {
    return Number(material.existencia) <= 0;
  }

  // =====================================
  // MODALES
  // =====================================

  abrirRegistrar(): void {
    this.formulario = this.formularioVacio();
    this.materialSeleccionado = null;
    this.errorModal = '';
    this.modalActivo = 'registrar';
  }

  abrirDetalle(material: Material): void {
    this.materialSeleccionado = { ...material };
    this.errorModal = '';
    this.modalActivo = 'detalle';
  }

  cerrarModal(): void {
    if (this.guardando) return;

    this.modalActivo = null;
    this.materialSeleccionado = null;
    this.errorModal = '';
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
    return new HttpHeaders({
      'X-CSRF-Token':
        respuesta.csrf_token || respuesta.csrfToken || ''
    });
  }

  // =====================================
  // VALIDACIONES
  // =====================================

  private validarFormulario(): boolean {
    const f = this.formulario;

    if (
      !f.nombre.trim() ||
      !f.categoria ||
      !f.unidad_medida
    ) {
      this.errorModal =
        'Completa el nombre, categoría y unidad de medida.';
      return false;
    }

    if (
      f.stock_minimo === null ||
      !Number.isFinite(Number(f.stock_minimo)) ||
      Number(f.stock_minimo) < 0
    ) {
      this.errorModal =
        'Ingresa un stock mínimo válido, igual o mayor a cero.';
      return false;
    }

    return true;
  }

  // =====================================
  // REGISTRAR MATERIAL
  // =====================================

  guardarMaterial(): void {
    if (this.guardando) return;

    this.errorModal = '';

    if (!this.validarFormulario()) return;

    const datos = {
      nombre: this.formulario.nombre.trim(),
      categoria: this.formulario.categoria,
      unidad_medida: this.formulario.unidad_medida,
      stock_minimo: Number(this.formulario.stock_minimo)
    };

    this.guardando = true;

    this.obtenerCsrf().pipe(
      switchMap(csrf =>
        this.http.post<RespuestaApi>(
          `${this.apiUrl}/inventario-mp/materiales`,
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
            'No se pudo registrar el material.';
          return;
        }

        this.modalActivo = null;
        this.mensaje = respuesta.mensaje ||
          'Material registrado correctamente.';

        this.pestanaActiva = 'materiales';
        this.cargarMateriales();
        this.cargarAlertas();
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
      return 'Tu sesión ha expirado.';
    }

    if (error.status === 403) {
      return mensajeServidor ||
        'No tienes permisos para esta operación.';
    }

    if (error.status === 404) {
      return 'No se encontró el recurso solicitado.';
    }

    if (error.status === 405) {
      return 'La ruta no permite este método HTTP.';
    }

    if (error.status === 409) {
      return mensajeServidor ||
        'Ya existe un material con esos datos.';
    }

    return mensajeServidor ||
      'Ocurrió un error al procesar la solicitud.';
  }
}
