
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { forkJoin, finalize } from 'rxjs';
interface Producto {
  id?: number;
  idproducto?: number;
  nombre: string;
  estado?: string;
}
interface Receta {
  id?: number;
  idreceta?: number;
  producto_id?: number;
  idproducto?: number;
  producto?: string;
  version?: number | string;
  version_receta?: number | string;
  activa?: boolean | number | string;
  estado?: string;
}
interface Orden {
  id: number;
  idorden_produccion: number;
  numero_lote: string;
  producto: string;
  version_receta?: number | string;
  cantidad_planificada: number;
  cantidad_fabricada?: number | null;
  etapa: string;
  responsable_id?: number;
  observaciones?: string;
  fecha_inicio?: string | null;
  fecha_fin_curado?: string | null;
}
interface Lote {
  id: number;
  idlote_produccion: number;
  numero_lote: string;
  producto: string;
  version_receta?: number | string;
  cantidad_planificada: number;
  cantidad_fabricada?: number | null;
  fecha_inicio?: string | null;
  fecha_fin_curado?: string | null;
  etapa: string;
}
interface RespuestaLista<T> {
  exito: boolean;
  mensaje?: string;
  ordenes?: T[];
  lotes?: T[];
  productos?: T[];
  recetas?: T[];
}
interface MaterialFaltante {
  material_id: number;
  nombre: string;
  disponible: string | number;
  requerido: string | number;
  faltante: string | number;
  unidad: string;
}
interface RespuestaOperacion {
  codigo?: string;
  materiales_faltantes?: MaterialFaltante[];
  exito: boolean;
  mensaje?: string;
  numero_lote?: string;
}
type Pestana = 'ordenes' | 'lotes';
type TipoModal = 'crear' | 'iniciar' | 'calidad' | null;
@Component({
  selector: 'app-produccion',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './produccion.html'
})
export class Produccion implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly api = 'http://127.0.0.1:5000/api';
  ordenes: Orden[] = [];
  lotes: Lote[] = [];
  productos: Producto[] = [];
  recetas: Receta[] = [];
  pestana: Pestana = 'ordenes';
  modal: TipoModal = null;
  cargando = false;
  cargandoCatalogos = false;
  guardando = false;
  mensaje = '';
  error = '';
  errorModal = '';
  materialesFaltantes: MaterialFaltante[] = [];
  busqueda = '';
  pagina = 1;
  limite = 8;
  ordenSeleccionada: Orden | null = null;
  loteSeleccionado: Lote | null = null;
  nuevaOrden = this.crearFormularioOrden();
  datosCurado = {
    cantidad_fabricada: null as number | null,
    fecha_fin_curado: ''
  };
  ngOnInit(): void {
    this.cargarDatos();
  }
  private crearFormularioOrden() {
    return {
      producto_id: null as number | null,
      receta_id: null as number | null,
      cantidad_planificada: null as number | null,
      responsable_id: null as number | null,
      observaciones: ''
    };
  }
  private fechaHoy(): string {
    const hoy = new Date();
    const local = new Date(
      hoy.getTime() - hoy.getTimezoneOffset() * 60000
    );
    return local.toISOString().slice(0, 10);
  }
  // =========================================
  // CONSULTAR ÓRDENES Y LOTES
  // =========================================
  cargarDatos(): void {
    if (this.cargando) return;
    this.cargando = true;
    this.error = '';
    forkJoin({
      ordenes: this.http.get<RespuestaLista<Orden>>(
        `${this.api}/produccion/ordenes`,
        { withCredentials: true }
      ),
      lotes: this.http.get<RespuestaLista<Lote>>(
        `${this.api}/produccion/lotes`,
        { withCredentials: true }
      )
    })
    .pipe(finalize(() => this.cargando = false))
    .subscribe({
      next: respuesta => {
        this.ordenes = respuesta.ordenes.ordenes ?? [];
        this.lotes = respuesta.lotes.lotes ?? [];
        this.ajustarPagina();
      },
      error: err => {
        this.error = this.obtenerError(err);
      }
    });
  }
  // =========================================
  // PRODUCTOS Y RECETAS
  // =========================================
  cargarCatalogos(): void {
    this.cargandoCatalogos = true;
    this.errorModal = '';
    this.materialesFaltantes = [];
    forkJoin({
      productos: this.http.get<RespuestaLista<Producto>>(
        `${this.api}/productos-recetas/productos`,
        { withCredentials: true }
      ),
      recetas: this.http.get<RespuestaLista<Receta>>(
        `${this.api}/productos-recetas/recetas`,
        { withCredentials: true }
      )
    })
    .pipe(finalize(() => this.cargandoCatalogos = false))
    .subscribe({
      next: respuesta => {
        this.productos = respuesta.productos.productos ?? [];
        this.recetas = respuesta.recetas.recetas ?? [];
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }
  idProducto(producto: Producto): number {
    return Number(producto.idproducto ?? producto.id ?? 0);
  }
  idReceta(receta: Receta): number {
    return Number(receta.idreceta ?? receta.id ?? 0);
  }
  get productosDisponibles(): Producto[] {
    return this.productos.filter(
      producto => producto.estado !== 'Inactivo'
    );
  }
  get recetasDisponibles(): Receta[] {
    const productoId = Number(this.nuevaOrden.producto_id);
    if (!productoId) return [];
    return this.recetas.filter(receta => {
      const recetaProductoId = Number(
        receta.producto_id ?? receta.idproducto ?? 0
      );
      const activa =
        receta.activa === true ||
        receta.activa === 1 ||
        receta.activa === '1' ||
        receta.estado === 'Activa';
      return recetaProductoId === productoId && activa;
    });
  }
  get recetaElegida(): Receta | undefined {
    return this.recetasDisponibles.find(
      receta =>
        this.idReceta(receta) ===
        Number(this.nuevaOrden.receta_id)
    );
  }
  cambiarProducto(): void {
    this.nuevaOrden.receta_id = null;
  }
  // =========================================
  // INDICADORES
  // =========================================
  get totalOrdenes(): number {
    return this.ordenes.length;
  }
  get totalLotes(): number {
    return this.lotes.length;
  }
  get unidadesPlanificadas(): number {
    return this.ordenes.reduce(
      (total, orden) =>
        total + Number(orden.cantidad_planificada || 0),
      0
    );
  }
  get unidadesFabricadas(): number {
    return this.lotes.reduce(
      (total, lote) =>
        total + Number(lote.cantidad_fabricada || 0),
      0
    );
  }
  get ordenesPlaneadas(): number {
    return this.ordenes.filter(
      orden => orden.etapa === 'Planeada'
    ).length;
  }
  get lotesEnProceso(): number {
    return this.lotes.filter(
      lote =>
        lote.etapa === 'En proceso' ||
        lote.etapa === 'En curado'
    ).length;
  }
  // =========================================
  // PESTAÑAS Y BÚSQUEDA
  // =========================================
  cambiarPestana(pestana: Pestana): void {
    this.pestana = pestana;
    this.busqueda = '';
    this.pagina = 1;
  }
  cambiarBusqueda(valor: string): void {
    this.busqueda = valor;
    this.pagina = 1;
  }
  private coincideBusqueda(registro: Orden | Lote): boolean {
    const termino = this.busqueda.trim().toLowerCase();
    if (!termino) return true;
    return [
      registro.numero_lote,
      registro.producto,
      registro.etapa,
      registro.version_receta
    ].some(valor =>
      String(valor ?? '').toLowerCase().includes(termino)
    );
  }
  get ordenesFiltradas(): Orden[] {
    return this.ordenes.filter(
      orden => this.coincideBusqueda(orden)
    );
  }
  get lotesFiltrados(): Lote[] {
    return this.lotes.filter(
      lote => this.coincideBusqueda(lote)
    );
  }
  get totalFiltrados(): number {
    return this.pestana === 'ordenes'
      ? this.ordenesFiltradas.length
      : this.lotesFiltrados.length;
  }
  get totalPaginas(): number {
    return Math.max(
      1,
      Math.ceil(this.totalFiltrados / this.limite)
    );
  }
  get paginaActual(): number {
    return Math.min(this.pagina, this.totalPaginas);
  }
  get ordenesPaginadas(): Orden[] {
    const inicio = (this.paginaActual - 1) * this.limite;
    return this.ordenesFiltradas.slice(
      inicio,
      inicio + this.limite
    );
  }
  get lotesPaginados(): Lote[] {
    const inicio = (this.paginaActual - 1) * this.limite;
    return this.lotesFiltrados.slice(
      inicio,
      inicio + this.limite
    );
  }
  get inicio(): number {
    return this.totalFiltrados === 0
      ? 0
      : (this.paginaActual - 1) * this.limite + 1;
  }
  get fin(): number {
    return Math.min(
      this.paginaActual * this.limite,
      this.totalFiltrados
    );
  }
  anterior(): void {
    this.pagina = Math.max(1, this.paginaActual - 1);
  }
  siguiente(): void {
    this.pagina = Math.min(
      this.totalPaginas,
      this.paginaActual + 1
    );
  }
  private ajustarPagina(): void {
    this.pagina = Math.min(
      this.pagina,
      this.totalPaginas
    );
  }
  // =========================================
  // ESTADOS DE PRODUCCIÓN
  // =========================================
  puedeIniciar(orden: Orden): boolean {
    return orden.etapa === 'Planeada';
  }
  puedeEnviarCalidad(lote: Lote): boolean {
    return (
      lote.etapa === 'En proceso' ||
      lote.etapa === 'En curado'
    );
  }
  estadoClase(estado: string): string {
    switch (estado) {
      case 'Planeada':
        return 'bg-[#F4EEE6] text-[#806D5E]';
      case 'En proceso':
        return 'bg-amber-50 text-amber-700';
      case 'En curado':
        return 'bg-orange-50 text-orange-700';
      case 'Pendiente de calidad':
        return 'bg-blue-50 text-blue-700';
      case 'Aprobado':
      case 'Aprobada':
        return 'bg-green-50 text-green-700';
      case 'Rechazado':
      case 'Rechazada':
        return 'bg-red-50 text-red-700';
      default:
        return 'bg-[#F4EEE6] text-[#806D5E]';
    }
  }
  // =========================================
  // MODALES
  // =========================================
  abrirCrearOrden(): void {
    this.nuevaOrden = this.crearFormularioOrden();
    this.errorModal = '';
    this.materialesFaltantes = [];
    this.modal = 'crear';
    this.cargarCatalogos();
  }
  abrirIniciar(orden: Orden): void {
    if (!this.puedeIniciar(orden)) return;
    this.ordenSeleccionada = orden;
    this.errorModal = '';
    this.materialesFaltantes = [];
    this.modal = 'iniciar';
  }
  abrirCalidad(lote: Lote): void {
    if (!this.puedeEnviarCalidad(lote)) return;
    this.loteSeleccionado = lote;
    this.datosCurado = {
      cantidad_fabricada:
        lote.cantidad_fabricada
          ? Number(lote.cantidad_fabricada)
          : null,
      fecha_fin_curado: this.fechaHoy()
    };
    this.errorModal = '';
    this.materialesFaltantes = [];
    this.modal = 'calidad';
  }
  cerrarModal(): void {
    if (this.guardando) return;
    this.limpiarModal();
  }
  private limpiarModal(): void {
    this.modal = null;
    this.ordenSeleccionada = null;
    this.loteSeleccionado = null;
    this.errorModal = '';
    this.materialesFaltantes = [];
  }
  // =========================================
  // CREAR ORDEN
  // =========================================
  crearOrden(): void {
    const datos = this.nuevaOrden;
    const cantidad = Number(datos.cantidad_planificada);
    const responsable = Number(datos.responsable_id);
    if (
      !datos.producto_id ||
      !datos.receta_id ||
      !Number.isInteger(cantidad) ||
      cantidad <= 0 ||
      !Number.isInteger(responsable) ||
      responsable <= 0
    ) {
      this.errorModal =
        'Completa correctamente todos los campos obligatorios.';
      return;
    }
    if (!this.recetaElegida) {
      this.errorModal =
        'Selecciona una receta activa del producto.';
      return;
    }
    this.guardando = true;
    this.errorModal = '';
    this.materialesFaltantes = [];
    this.http.post<RespuestaOperacion>(
      `${this.api}/produccion/ordenes`,
      {
        producto_id: Number(datos.producto_id),
        receta_id: Number(datos.receta_id),
        cantidad_planificada: cantidad,
        responsable_id: responsable,
        observaciones: datos.observaciones.trim()
      },
      { withCredentials: true }
    )
    .pipe(finalize(() => this.guardando = false))
    .subscribe({
      next: respuesta => {
        if (!respuesta.exito) {
          this.errorModal =
            respuesta.mensaje || 'No se pudo crear la orden.';
          return;
        }
        this.limpiarModal();
        this.cambiarPestana('ordenes');
        this.mensaje =
          respuesta.mensaje ||
          'Orden de fabricación creada correctamente.';
        if (respuesta.numero_lote) {
          this.mensaje +=
            ` Número de lote: ${respuesta.numero_lote}`;
        }
        this.cargarDatos();
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }
  // =========================================
  // INICIAR FABRICACIÓN
  // =========================================
  iniciarFabricacion(): void {
    const orden = this.ordenSeleccionada;
    if (!orden || this.guardando) return;
    const id = Number(
      orden.idorden_produccion ?? orden.id
    );
    if (!id) {
      this.errorModal = 'No se encontró la orden.';
      return;
    }
    this.guardando = true;
    this.errorModal = '';
    this.materialesFaltantes = [];
    this.http.post<RespuestaOperacion>(
      `${this.api}/produccion/ordenes/${id}/iniciar`,
      {},
      { withCredentials: true }
    )
    .pipe(finalize(() => this.guardando = false))
    .subscribe({
      next: respuesta => {
        if (!respuesta.exito) {
          this.materialesFaltantes = respuesta.materiales_faltantes ?? [];
          if (this.materialesFaltantes.length) return;
          this.errorModal =
            respuesta.mensaje ||
            'No se pudo iniciar la fabricación.';
          return;
        }
        this.limpiarModal();
        this.mensaje =
          respuesta.mensaje ||
          'Fabricación iniciada correctamente.';
        this.cargarDatos();
      },
      error: (err: HttpErrorResponse) => {
        const respuesta = err.error as RespuestaOperacion;
        if (respuesta?.codigo === 'STOCK_INSUFICIENTE' &&
            Array.isArray(respuesta.materiales_faltantes)) {
          this.materialesFaltantes = respuesta.materiales_faltantes;
          return;
        }
        this.errorModal = this.obtenerError(err);
      }
    });
  }
  // =========================================
  // FINALIZAR CURADO Y ENVIAR A CALIDAD
  // =========================================
  enviarACalidad(): void {
    const lote = this.loteSeleccionado;
    if (!lote) return;
    const id = Number(
      lote.idlote_produccion ?? lote.id
    );
    const cantidad = Number(
      this.datosCurado.cantidad_fabricada
    );
    const planificadas = Number(
      lote.cantidad_planificada
    );
    if (
      !id ||
      !Number.isInteger(cantidad) ||
      cantidad <= 0 ||
      cantidad > planificadas
    ) {
      this.errorModal =
        'La cantidad fabricada debe ser un entero positivo y no superar las unidades planificadas.';
      return;
    }
    if (!this.datosCurado.fecha_fin_curado) {
      this.errorModal =
        'Selecciona la fecha de finalización del curado.';
      return;
    }
    if (this.datosCurado.fecha_fin_curado > this.fechaHoy()) {
      this.errorModal =
        'La fecha de finalización no puede ser futura.';
      return;
    }
    const fechaProgramada =
      lote.fecha_fin_curado?.slice(0, 10);
    if (
      fechaProgramada &&
      this.datosCurado.fecha_fin_curado < fechaProgramada
    ) {
      this.errorModal =
        'La fecha no puede ser anterior a la finalización programada del curado.';
      return;
    }
    this.guardando = true;
    this.errorModal = '';
    this.materialesFaltantes = [];
    this.http.patch<RespuestaOperacion>(
      `${this.api}/produccion/lotes/${id}/a-calidad`,
      {
        cantidad_fabricada: cantidad,
        fecha_fin_curado: this.datosCurado.fecha_fin_curado
      },
      { withCredentials: true }
    )
    .pipe(finalize(() => this.guardando = false))
    .subscribe({
      next: respuesta => {
        if (!respuesta.exito) {
          this.errorModal =
            respuesta.mensaje ||
            'No se pudo enviar el lote a calidad.';
          return;
        }
        this.limpiarModal();
        this.cambiarPestana('lotes');
        this.mensaje =
          respuesta.mensaje ||
          'Lote enviado a calidad correctamente.';
        this.cargarDatos();
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }
  // =========================================
  // ERRORES
  // =========================================
  private obtenerError(err: HttpErrorResponse): string {
    const mensajeServidor =
      typeof err.error?.mensaje === 'string' ? err.error.mensaje : '';
    if (err.status >= 500) return 'No fue posible completar la operación. Intenta nuevamente.';
    if (err.status === 0) {
      return 'No fue posible establecer conexión. Intenta nuevamente.';
    }
    if (err.status === 400) {
      return mensajeServidor || 'Los datos enviados no son válidos.';
    }
    if (err.status === 401) {
      return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
    }
    if (err.status === 403) {
      return mensajeServidor || 'No tienes permiso para realizar esta acción.';
    }
    if (err.status === 404) {
      return mensajeServidor || 'No se encontró el registro solicitado.';
    }
    if (err.status === 409) {
      return mensajeServidor ||
        'La operación no puede realizarse en el estado actual.';
    }
    return mensajeServidor ||
      'Ocurrió un error inesperado. Inténtalo nuevamente.';
  }
}
