
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { forkJoin, finalize } from 'rxjs';

interface Lote {
  id?: number;
  idlote_produccion?: number;
  numero_lote?: string;
  codigo_lote?: string;
  producto?: string;
  cantidad_fabricada?: number;
  etapa?: string;
}

interface Inspeccion {
  id?: number;
  idinspeccion?: number;
  orden_id?: number;
  codigo_lote?: string;
  numero_lote?: string;
  producto?: string;
  cantidad_fabricada?: number;
  cantidad_aprobada?: number;
  cantidad_rechazada?: number;
  estatus_lote?: string;
  etapa?: string;
  liberado_a_inventario?: boolean | number | string;
  motivo_rechazo?: string;
  observaciones?: string;
}

interface Defecto {
  id?: number;
  codigo_lote?: string;
  tipo_defecto?: string;
  cantidad?: number;
}

interface Empaquetado {
  id?: number;
  codigo_lote?: string;
  cantidad_empaquetada?: number;
  tiempo_empaque_minutos?: number;
  costo_empaque_total?: number;
  liberado_a_inventario?: boolean | number | string;
}

type Pestana = 'inspecciones' | 'defectos' | 'empaquetados';
type TipoModal = 'inspeccion' | 'liberar' | null;

@Component({
  selector: 'app-calidad',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './calidad.html'
})
export class Calidad implements OnInit {

  private readonly http = inject(HttpClient);
  private readonly api = 'http://127.0.0.1:5000/api';

  inspecciones: Inspeccion[] = [];
  defectos: Defecto[] = [];
  empaquetados: Empaquetado[] = [];
  lotes: Lote[] = [];

  pestana: Pestana = 'inspecciones';
  modal: TipoModal = null;

  cargando = false;
  cargandoLotes = false;
  guardando = false;

  mensaje = '';
  error = '';
  errorModal = '';

  busqueda = '';
  pagina = 1;
  limite = 8;

  inspeccionSeleccionada: Inspeccion | null = null;

  nuevaInspeccion = this.formularioInspeccionVacio();
  nuevoEmpaquetado = this.formularioEmpaquetadoVacio();

  ngOnInit(): void {
    this.cargarDatos();
  }

  private formularioInspeccionVacio() {
    return {
      orden_id: null as number | null,
      inspector_id: null as number | null,
      aspecto_visual: null as number | null,
      seguridad_envase: null as number | null,
      combustion_correcta: null as number | null,
      cantidad_aprobada: null as number | null,
      cantidad_rechazada: 0,
      motivo_rechazo: '',
      observaciones: ''
    };
  }

  private formularioEmpaquetadoVacio() {
    return {
      responsable_id: null as number | null,
      tiempo_empaque_minutos: null as number | null,
      costo_empaque_total: null as number | null
    };
  }

  // ==========================================
  // CONSULTAS
  // ==========================================

  cargarDatos(): void {
    if (this.cargando) return;

    this.cargando = true;
    this.error = '';

    forkJoin({
      inspecciones: this.http.get<any>(
        `${this.api}/calidad/inspecciones`,
        { withCredentials: true }
      ),
      defectos: this.http.get<any>(
        `${this.api}/calidad/defectos`,
        { withCredentials: true }
      ),
      empaquetados: this.http.get<any>(
        `${this.api}/calidad/empaquetados`,
        { withCredentials: true }
      )
    })
    .pipe(finalize(() => this.cargando = false))
    .subscribe({
      next: respuesta => {
        this.inspecciones =
          respuesta.inspecciones.inspecciones ?? [];

        this.defectos =
          respuesta.defectos.defectos ?? [];

        this.empaquetados =
          respuesta.empaquetados.empaquetados ?? [];

        this.ajustarPagina();
      },
      error: err => {
        this.error = this.obtenerError(err);
      }
    });
  }

  cargarLotes(): void {
    this.cargandoLotes = true;
    this.errorModal = '';

    this.http.get<any>(
      `${this.api}/produccion/lotes`,
      { withCredentials: true }
    )
    .pipe(finalize(() => this.cargandoLotes = false))
    .subscribe({
      next: respuesta => {
        this.lotes = respuesta.lotes ?? [];
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }

  // ==========================================
  // LOTES PENDIENTES DE CALIDAD
  // ==========================================

  get lotesPendientes(): Lote[] {
    return this.lotes.filter(
      lote => lote.etapa === 'Pendiente de calidad'
    );
  }

  idLote(lote: Lote): number {
    return Number(lote.idlote_produccion ?? lote.id ?? 0);
  }

  get loteSeleccionado(): Lote | undefined {
    return this.lotesPendientes.find(
      lote =>
        this.idLote(lote) ===
        Number(this.nuevaInspeccion.orden_id)
    );
  }

  cambiarLote(): void {
    const lote = this.loteSeleccionado;

    this.nuevaInspeccion.cantidad_aprobada = lote
      ? Number(lote.cantidad_fabricada ?? 0)
      : null;

    this.nuevaInspeccion.cantidad_rechazada = 0;
    this.nuevaInspeccion.motivo_rechazo = '';
  }

  // ==========================================
  // VALIDACIÓN DE CANTIDADES
  // ==========================================

  get totalRevisado(): number {
    return (
      Number(this.nuevaInspeccion.cantidad_aprobada ?? 0) +
      Number(this.nuevaInspeccion.cantidad_rechazada ?? 0)
    );
  }

  get cantidadFabricadaSeleccionada(): number {
    return Number(
      this.loteSeleccionado?.cantidad_fabricada ?? 0
    );
  }

  get cantidadesCorrectas(): boolean {
    const aprobadas =
      this.nuevaInspeccion.cantidad_aprobada;

    const rechazadas =
      this.nuevaInspeccion.cantidad_rechazada;

    return (
      aprobadas !== null &&
      Number.isInteger(Number(aprobadas)) &&
      Number.isInteger(Number(rechazadas)) &&
      Number(aprobadas) >= 0 &&
      Number(rechazadas) >= 0 &&
      this.cantidadFabricadaSeleccionada > 0 &&
      this.totalRevisado === this.cantidadFabricadaSeleccionada
    );
  }

  get evaluacionesCompletas(): boolean {
    const datos = this.nuevaInspeccion;

    return (
      datos.aspecto_visual !== null &&
      datos.seguridad_envase !== null &&
      datos.combustion_correcta !== null
    );
  }

  get puedeGuardarInspeccion(): boolean {
    const datos = this.nuevaInspeccion;

    return (
      !!datos.orden_id &&
      Number.isInteger(Number(datos.inspector_id)) &&
      Number(datos.inspector_id) > 0 &&
      this.evaluacionesCompletas &&
      this.cantidadesCorrectas &&
      (
        Number(datos.cantidad_rechazada) === 0 ||
        datos.motivo_rechazo.trim().length > 0
      )
    );
  }

  // ==========================================
  // INDICADORES
  // ==========================================

  get totalInspecciones(): number {
    return this.inspecciones.length;
  }

  get totalAprobadas(): number {
    return this.inspecciones.reduce(
      (total, item) =>
        total + Number(item.cantidad_aprobada || 0),
      0
    );
  }

  get totalRechazadas(): number {
    return this.inspecciones.reduce(
      (total, item) =>
        total + Number(item.cantidad_rechazada || 0),
      0
    );
  }

  get totalEmpaquetadas(): number {
    return this.empaquetados.reduce(
      (total, item) =>
        total + Number(item.cantidad_empaquetada || 0),
      0
    );
  }

  get porcentajeAprobacion(): number {
    const total = this.totalAprobadas + this.totalRechazadas;

    return total > 0
      ? (this.totalAprobadas / total) * 100
      : 0;
  }

  // ==========================================
  // ESTADOS
  // ==========================================

  estaLiberada(inspeccion: Inspeccion): boolean {
    const valor = inspeccion.liberado_a_inventario;

    return (
      valor === true ||
      valor === 1 ||
      valor === '1' ||
      valor === 'Sí'
    );
  }

  puedeLiberar(inspeccion: Inspeccion): boolean {
    const id = inspeccion.idinspeccion ?? inspeccion.id;

    if (!id || this.estaLiberada(inspeccion)) {
      return false;
    }

    const yaEmpaquetada = this.empaquetados.some(item =>
      String(item.codigo_lote ?? '') ===
      String(inspeccion.codigo_lote ?? inspeccion.numero_lote ?? '')
    );

    return !yaEmpaquetada &&
      Number(inspeccion.cantidad_aprobada ?? 0) > 0;
  }

  estadoClase(estado: string): string {
    const valor = (estado || '').toLowerCase();

    if (
      valor.includes('liberad') ||
      valor.includes('aprobad')
    ) {
      return 'bg-green-50 text-green-700';
    }

    if (
      valor.includes('rechazad')
    ) {
      return 'bg-red-50 text-red-700';
    }

    if (
      valor.includes('pendiente')
    ) {
      return 'bg-amber-50 text-amber-700';
    }

    return 'bg-[#F4EEE6] text-[#806D5E]';
  }

  liberacionTexto(valor: boolean | number | string | undefined): string {
    return (
      valor === true ||
      valor === 1 ||
      valor === '1' ||
      valor === 'Sí'
    ) ? 'Sí' : 'No';
  }

  // ==========================================
  // PESTAÑAS Y PAGINACIÓN
  // ==========================================

  cambiarPestana(pestana: Pestana): void {
    this.pestana = pestana;
    this.busqueda = '';
    this.pagina = 1;
  }

  cambiarBusqueda(valor: string): void {
    this.busqueda = valor;
    this.pagina = 1;
  }

  private coincideBusqueda(registro: object): boolean {
    const termino = this.busqueda.trim().toLowerCase();

    if (!termino) return true;

    return Object.values(registro).some(valor =>
      String(valor ?? '').toLowerCase().includes(termino)
    );
  }

  get inspeccionesFiltradas(): Inspeccion[] {
    return this.inspecciones.filter(
      item => this.coincideBusqueda(item)
    );
  }

  get defectosFiltrados(): Defecto[] {
    return this.defectos.filter(
      item => this.coincideBusqueda(item)
    );
  }

  get empaquetadosFiltrados(): Empaquetado[] {
    return this.empaquetados.filter(
      item => this.coincideBusqueda(item)
    );
  }

  get totalFiltrados(): number {
    switch (this.pestana) {
      case 'inspecciones':
        return this.inspeccionesFiltradas.length;

      case 'defectos':
        return this.defectosFiltrados.length;

      case 'empaquetados':
        return this.empaquetadosFiltrados.length;
    }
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

  private paginar<T>(registros: T[]): T[] {
    const inicio = (this.paginaActual - 1) * this.limite;

    return registros.slice(inicio, inicio + this.limite);
  }

  get inspeccionesPaginadas(): Inspeccion[] {
    return this.paginar(this.inspeccionesFiltradas);
  }

  get defectosPaginados(): Defecto[] {
    return this.paginar(this.defectosFiltrados);
  }

  get empaquetadosPaginados(): Empaquetado[] {
    return this.paginar(this.empaquetadosFiltrados);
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
    this.pagina = Math.min(this.pagina, this.totalPaginas);
  }

  // ==========================================
  // MODALES
  // ==========================================

  abrirInspeccion(): void {
    this.nuevaInspeccion = this.formularioInspeccionVacio();
    this.errorModal = '';
    this.modal = 'inspeccion';
    this.cargarLotes();
  }

  abrirLiberar(inspeccion: Inspeccion): void {
    if (!this.puedeLiberar(inspeccion)) return;

    this.inspeccionSeleccionada = inspeccion;
    this.nuevoEmpaquetado = this.formularioEmpaquetadoVacio();

    this.errorModal = '';
    this.modal = 'liberar';
  }

  cerrarModal(): void {
    if (this.guardando) return;
    this.limpiarModal();
  }

  private limpiarModal(): void {
    this.modal = null;
    this.inspeccionSeleccionada = null;
    this.errorModal = '';
  }

  // ==========================================
  // REGISTRAR INSPECCIÓN
  // ==========================================

  registrarInspeccion(): void {
    if (!this.puedeGuardarInspeccion) {
      this.errorModal =
        'Revisa los datos. Las cantidades deben coincidir con las velas fabricadas y los rechazos requieren un motivo.';
      return;
    }

    const datos = this.nuevaInspeccion;

    this.guardando = true;
    this.errorModal = '';

    this.http.post<any>(
      `${this.api}/calidad/inspecciones`,
      {
        orden_id: Number(datos.orden_id),
        inspector_id: Number(datos.inspector_id),
        aspecto_visual: Number(datos.aspecto_visual),
        seguridad_envase: Number(datos.seguridad_envase),
        combustion_correcta: Number(datos.combustion_correcta),
        cantidad_aprobada: Number(datos.cantidad_aprobada),
        cantidad_rechazada: Number(datos.cantidad_rechazada),
        motivo_rechazo: datos.motivo_rechazo.trim(),
        observaciones: datos.observaciones.trim()
      },
      { withCredentials: true }
    )
    .pipe(finalize(() => this.guardando = false))
    .subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.errorModal =
            respuesta.mensaje || 'No se pudo registrar la inspección.';
          return;
        }

        this.limpiarModal();
        this.cambiarPestana('inspecciones');

        this.mensaje =
          respuesta.mensaje || 'Inspección registrada correctamente.';

        this.cargarDatos();
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }

  // ==========================================
  // EMPAQUETAR Y LIBERAR
  // ==========================================

  liberarInspeccion(): void {
    const inspeccion = this.inspeccionSeleccionada;

    if (!inspeccion) return;

    const id = Number(
      inspeccion.idinspeccion ?? inspeccion.id
    );

    const datos = this.nuevoEmpaquetado;

    const responsable = Number(datos.responsable_id);
    const tiempo = Number(datos.tiempo_empaque_minutos);
    const costo = Number(datos.costo_empaque_total);

    if (
      !id ||
      !Number.isInteger(responsable) ||
      responsable <= 0 ||
      !Number.isInteger(tiempo) ||
      tiempo <= 0 ||
      datos.costo_empaque_total === null ||
      !Number.isFinite(costo) ||
      costo < 0
    ) {
      this.errorModal =
        'Completa correctamente los datos del empaquetado.';
      return;
    }

    this.guardando = true;
    this.errorModal = '';

    this.http.post<any>(
      `${this.api}/calidad/inspecciones/${id}/liberar`,
      {
        responsable_id: responsable,
        tiempo_empaque_minutos: tiempo,
        costo_empaque_total: costo
      },
      { withCredentials: true }
    )
    .pipe(finalize(() => this.guardando = false))
    .subscribe({
      next: respuesta => {
        if (respuesta.exito === false) {
          this.errorModal =
            respuesta.mensaje || 'No se pudo liberar la inspección.';
          return;
        }

        this.limpiarModal();
        this.cambiarPestana('empaquetados');

        this.mensaje =
          respuesta.mensaje ||
          'Velas empaquetadas y liberadas correctamente.';

        this.cargarDatos();
      },
      error: err => {
        this.errorModal = this.obtenerError(err);
      }
    });
  }

  // ==========================================
  // ERRORES
  // ==========================================

  private obtenerError(err: HttpErrorResponse): string {
    const mensajeServidor =
      err.error?.mensaje ||
      err.error?.error;

    if (err.status === 0) {
      return 'No se pudo conectar con Flask. Verifica que el servidor esté encendido.';
    }

    if (err.status === 400) {
      return mensajeServidor || 'Los datos enviados no son válidos.';
    }

    if (err.status === 401) {
      return 'Debes iniciar sesión nuevamente.';
    }

    if (err.status === 403) {
      return mensajeServidor || 'No tienes permiso para esta acción.';
    }

    if (err.status === 404) {
      return mensajeServidor || 'No se encontró el registro solicitado.';
    }

    if (err.status === 405) {
      return mensajeServidor || 'Flask no permite esta operación.';
    }

    if (err.status === 409) {
      return mensajeServidor ||
        'La operación no puede realizarse en el estado actual.';
    }

    return mensajeServidor ||
      'Ocurrió un error inesperado.';
  }
}
