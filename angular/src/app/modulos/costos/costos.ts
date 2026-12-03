
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { forkJoin, finalize } from 'rxjs';

interface CostoProducto {
  producto: string;
  costo_materiales: number | string;
  costo_empaque: number | string;
  mano_obra: number | string;
  gastos_indirectos: number | string;
  costo_total: number | string;
  precio_venta: number | string;
  utilidad_estimada: number | string;
  margen_estimado: number | string;
}

interface Gasto {
  id?: number;
  idgasto?: number;
  concepto?: string;
  descripcion?: string;
  categoria?: string;
  rubro?: string;
  monto: number | string;
  fecha?: string;
  fecha_gasto?: string;
  usuario_id?: number;
}

interface Inversion {
  id?: number;
  idinversion?: number;
  concepto: string;
  monto: number | string;
  fecha: string;
  categoria?: string;
  descripcion?: string;
}

interface Respuesta<T> {
  exito?: boolean;
  mensaje?: string;
  error?: string;
  costos?: T[];
  gastos?: T[];
  inversiones?: T[];
}

type Pestana = 'costos' | 'gastos' | 'inversiones';
type Modal = 'gasto' | 'inversion' | null;

@Component({
  selector: 'app-costos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './costos.html'
})
export class Costos implements OnInit {

  private readonly http = inject(HttpClient);
  private readonly api = 'http://127.0.0.1:5000/api/costos';

  readonly categoriasGasto = [
    'Servicios',
    'Publicidad',
    'Transporte',
    'Mantenimiento',
    'Administración',
    'Otros'
  ];

  readonly categoriasInversion = [
    'Maquinaria y equipo',
    'Mobiliario',
    'Tecnología',
    'Adecuación del taller',
    'Capital de trabajo',
    'Otras inversiones'
  ];

  costos: CostoProducto[] = [];
  gastos: Gasto[] = [];
  inversiones: Inversion[] = [];

  pestana: Pestana = 'costos';
  modal: Modal = null;

  cargando = false;
  guardando = false;

  mensaje = '';
  error = '';
  errorModal = '';

  busqueda = '';
  pagina = 1;
  limite = 8;

  nuevoGasto = this.gastoVacio();
  nuevaInversion = this.inversionVacia();

  ngOnInit(): void {
    this.cargarDatos();
  }

  private fechaHoy(): string {
    const fecha = new Date();
    const local = new Date(
      fecha.getTime() - fecha.getTimezoneOffset() * 60000
    );
    return local.toISOString().slice(0, 10);
  }

  private gastoVacio() {
    return {
      rubro: 'Servicios',
      descripcion: '',
      fecha_gasto: this.fechaHoy(),
      monto: null as number | null,
      usuario_id: null as number | null
    };
  }

  private inversionVacia() {
    return {
      concepto: '',
      categoria: 'Maquinaria y equipo',
      descripcion: '',
      fecha: this.fechaHoy(),
      monto: null as number | null
    };
  }

  cargarDatos(): void {
    if (this.cargando) return;

    this.cargando = true;
    this.error = '';

    forkJoin({
      costos: this.http.get<Respuesta<CostoProducto>>(
        `${this.api}/produccion`,
        { withCredentials: true }
      ),
      gastos: this.http.get<Respuesta<Gasto>>(
        `${this.api}/gastos`,
        { withCredentials: true }
      ),
      inversiones: this.http.get<Respuesta<Inversion>>(
        `${this.api}/inversiones`,
        { withCredentials: true }
      )
    }).pipe(
      finalize(() => this.cargando = false)
    ).subscribe({
      next: res => {
        this.costos = Array.isArray(res.costos.costos)
          ? res.costos.costos : [];

        this.gastos = Array.isArray(res.gastos.gastos)
          ? res.gastos.gastos : [];

        this.inversiones = Array.isArray(
          res.inversiones.inversiones
        ) ? res.inversiones.inversiones : [];

        this.ajustarPagina();
      },
      error: err => {
        this.error = this.mensajeError(err);
      }
    });
  }

  cambiarPestana(pestana: Pestana): void {
    this.pestana = pestana;
    this.busqueda = '';
    this.pagina = 1;
  }

  cambiarBusqueda(valor: string): void {
    this.busqueda = valor;
    this.pagina = 1;
  }

  numero(valor: unknown): number {
    const n = Number(valor);
    return Number.isFinite(n) ? n : 0;
  }

  get totalGastos(): number {
    return this.gastos.reduce(
      (total, gasto) => total + this.numero(gasto.monto),
      0
    );
  }

  get totalInversiones(): number {
    return this.inversiones.reduce(
      (total, inversion) => total + this.numero(inversion.monto),
      0
    );
  }

  get totalProductosCosteados(): number {
    return this.costos.length;
  }

  get margenPromedio(): number {
    if (!this.costos.length) return 0;

    const suma = this.costos.reduce(
      (total, costo) =>
        total + this.numero(costo.margen_estimado),
      0
    );

    return suma / this.costos.length;
  }

  get registrosFiltrados(): any[] {
    const termino = this.busqueda.trim().toLowerCase();

    const datos =
      this.pestana === 'costos' ? this.costos :
      this.pestana === 'gastos' ? this.gastos :
      this.inversiones;

    if (!termino) return datos;

    return datos.filter(registro =>
      Object.values(registro).some(valor =>
        String(valor ?? '').toLowerCase().includes(termino)
      )
    );
  }

  get totalPaginas(): number {
    return Math.max(
      1,
      Math.ceil(this.registrosFiltrados.length / this.limite)
    );
  }

  get paginaActual(): number {
    return Math.min(this.pagina, this.totalPaginas);
  }

  get registrosPaginados(): any[] {
    const inicio = (this.paginaActual - 1) * this.limite;
    return this.registrosFiltrados.slice(
      inicio,
      inicio + this.limite
    );
  }

  get inicio(): number {
    if (!this.registrosFiltrados.length) return 0;
    return (this.paginaActual - 1) * this.limite + 1;
  }

  get fin(): number {
    return Math.min(
      this.paginaActual * this.limite,
      this.registrosFiltrados.length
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

  abrirGasto(): void {
    this.nuevoGasto = this.gastoVacio();
    this.errorModal = '';
    this.modal = 'gasto';
  }

  abrirInversion(): void {
    this.nuevaInversion = this.inversionVacia();
    this.errorModal = '';
    this.modal = 'inversion';
  }

  cerrarModal(): void {
    if (this.guardando) return;

    this.modal = null;
    this.errorModal = '';
  }

  guardarGasto(): void {
    const gasto = this.nuevoGasto;

    if (
      !gasto.rubro ||
      !gasto.descripcion.trim() ||
      !gasto.fecha_gasto ||
      gasto.monto == null ||
      !Number.isFinite(Number(gasto.monto)) ||
      Number(gasto.monto) <= 0 ||
      gasto.usuario_id == null ||
      !Number.isInteger(Number(gasto.usuario_id)) ||
      Number(gasto.usuario_id) <= 0
    ) {
      this.errorModal =
        'Completa todos los campos con valores válidos.';
      return;
    }

    this.guardando = true;
    this.errorModal = '';

    this.http.post<Respuesta<Gasto>>(
      `${this.api}/gastos`,
      {
        rubro: gasto.rubro,
        descripcion: gasto.descripcion.trim(),
        fecha_gasto: gasto.fecha_gasto,
        monto: Number(gasto.monto),
        usuario_id: Number(gasto.usuario_id)
      },
      { withCredentials: true }
    ).pipe(
      finalize(() => this.guardando = false)
    ).subscribe({
      next: res => {
        if (res.exito === false) {
          this.errorModal = res.mensaje ||
            res.error || 'No se pudo registrar el gasto.';
          return;
        }

        this.modal = null;
        this.pestana = 'gastos';
        this.pagina = 1;
        this.mensaje = res.mensaje ||
          'Gasto operativo registrado correctamente.';
        this.cargarDatos();
      },
      error: err => {
        this.errorModal = this.mensajeError(err);
      }
    });
  }

  guardarInversion(): void {
    const inversion = this.nuevaInversion;

    if (
      !inversion.concepto.trim() ||
      !inversion.categoria ||
      !inversion.fecha ||
      inversion.monto == null ||
      !Number.isFinite(Number(inversion.monto)) ||
      Number(inversion.monto) <= 0
    ) {
      this.errorModal =
        'Completa el concepto, categoría, fecha y monto válido.';
      return;
    }

    this.guardando = true;
    this.errorModal = '';

    this.http.post<Respuesta<Inversion>>(
      `${this.api}/inversiones`,
      {
        concepto: inversion.concepto.trim(),
        categoria: inversion.categoria,
        descripcion: inversion.descripcion.trim(),
        fecha: inversion.fecha,
        monto: Number(inversion.monto)
      },
      { withCredentials: true }
    ).pipe(
      finalize(() => this.guardando = false)
    ).subscribe({
      next: res => {
        if (res.exito === false) {
          this.errorModal = res.mensaje ||
            res.error || 'No se pudo registrar la inversión.';
          return;
        }

        this.modal = null;
        this.pestana = 'inversiones';
        this.pagina = 1;
        this.mensaje = res.mensaje ||
          'Inversión registrada correctamente.';
        this.cargarDatos();
      },
      error: err => {
        this.errorModal = this.mensajeError(err);
      }
    });
  }

  private mensajeError(err: HttpErrorResponse): string {
    const servidor =
      err.error?.mensaje || err.error?.error;

    if (err.status === 0) {
      return 'No se pudo conectar con el servidor Flask.';
    }

    if (err.status === 401) {
      return 'Debes iniciar sesión para continuar.';
    }

    if (err.status === 403) {
      return servidor || 'No tienes permisos para esta operación.';
    }

    if (err.status === 404) {
      return servidor || 'La ruta solicitada no existe.';
    }

    if (err.status === 405) {
      return servidor ||
        'El backend todavía no permite registrar este tipo de movimiento.';
    }

    return servidor ||
      'Ocurrió un error al procesar la solicitud.';
  }
}
