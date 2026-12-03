
import {
  Component,
  Input,
  OnChanges,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Api } from '../services/api.service';

// ======================================
// INTERFACES
// ======================================

export interface CampoFlujo {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'date' | 'email' | 'textarea' | 'select';
  required?: boolean;
  source?: string;
  arrayKey?: string;
  optionId?: string;
  optionLabel?: string;
  values?: string[];
  step?: string;
  hint?: string;
  estadoPermitido?: string;
}

export interface ConsultaFlujo {
  label: string;
  path: string;
  key: string;
  columns: {
    key: string;
    label: string;
  }[];
}

export interface OperacionFlujo {
  label: string;
  path: string;
  method: 'POST' | 'PATCH' | 'PUT';
  fields: CampoFlujo[];
  lines?: {
    key: string;
    label: string;
    fields: CampoFlujo[];
  };
  description?: string;
  success?: string;
}

type Fila = Record<string, any>;

// ======================================
// COMPONENTE FLUJO
// ======================================

@Component({
  selector: 'app-flujo',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './flujo.html'
})
export class Flujo implements OnChanges {

  @Input({ required: true }) titulo = '';
  @Input() descripcion = '';
  @Input() consultas: ConsultaFlujo[] = [];
  @Input() operaciones: OperacionFlujo[] = [];

  private api = inject(Api);

  colecciones: Record<string, Fila[]> = {};
  opciones: Record<string, Fila[]> = {};

  seleccionado = 0;
  operacion = 0;

  formulario: Fila = {};
  lineas: Fila[] = [];

  cargando = false;
  guardando = false;

  error = '';
  mensaje = '';

  // ======================================
  // BÚSQUEDA Y PAGINACIÓN
  // ======================================

  private textoBusqueda = '';

  get buscar(): string {
    return this.textoBusqueda;
  }

  set buscar(valor: string) {
    this.textoBusqueda = valor ?? '';
    this.paginaActual = 1;
  }

  paginaActual = 1;
  registrosPorPagina = 5;

  readonly opcionesPaginacion = [5, 10, 20, 50];

  get totalRegistros(): number {
    return this.filas.length;
  }

  get totalPaginas(): number {
    return Math.max(
      1,
      Math.ceil(
        this.totalRegistros / this.registrosPorPagina
      )
    );
  }

  get paginaVisible(): number {
    return Math.min(
      Math.max(this.paginaActual, 1),
      this.totalPaginas
    );
  }

  get filasPaginadas(): Fila[] {
    const inicio =
      (this.paginaVisible - 1) * this.registrosPorPagina;

    return this.filas.slice(
      inicio,
      inicio + this.registrosPorPagina
    );
  }

  get inicioRegistro(): number {
    if (this.totalRegistros === 0) {
      return 0;
    }

    return (
      (this.paginaVisible - 1) *
      this.registrosPorPagina
    ) + 1;
  }

  get finRegistro(): number {
    return Math.min(
      this.paginaVisible * this.registrosPorPagina,
      this.totalRegistros
    );
  }

  cambiarRegistrosPorPagina(cantidad: number): void {
    if (!this.opcionesPaginacion.includes(cantidad)) {
      return;
    }

    this.registrosPorPagina = cantidad;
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

  cambiarConsulta(indice: number): void {
    if (indice < 0 || indice >= this.consultas.length) {
      return;
    }

    this.seleccionado = indice;
    this.buscar = '';
    this.paginaActual = 1;
  }

  // ======================================
  // OPERACIÓN ACTUAL
  // ======================================

  get actual(): OperacionFlujo | undefined {
    return this.operaciones[this.operacion];
  }

  // ======================================
  // INICIALIZACIÓN
  // ======================================

  ngOnChanges(): void {
    this.seleccionado = 0;
    this.operacion = 0;
    this.buscar = '';
    this.paginaActual = 1;

    this.iniciarFormulario();
    this.cargarTodos();
    this.cargarOpciones();
  }

  // ======================================
  // REGISTROS FILTRADOS
  // ======================================

  get filas(): Fila[] {
    const consulta = this.consultas[this.seleccionado];

    const lista = consulta
      ? this.colecciones[consulta.path] || []
      : [];

    const filtro = this.buscar.trim().toLowerCase();

    if (!filtro) {
      return lista;
    }

    return lista.filter(fila =>
      Object.values(fila).some(valor =>
        String(valor ?? '')
          .toLowerCase()
          .includes(filtro)
      )
    );
  }

  // ======================================
  // CARGAR CONSULTAS
  // ======================================

  cargarTodos(): void {
    if (!this.consultas.length) {
      this.cargando = false;
      this.colecciones = {};
      return;
    }

    this.cargando = true;
    this.error = '';

    let pendientes = this.consultas.length;

    const finalizar = () => {
      pendientes--;

      if (pendientes === 0) {
        this.cargando = false;
        this.paginaActual = Math.min(
          this.paginaActual,
          this.totalPaginas
        );
      }
    };

    for (const consulta of this.consultas) {
      this.api.get(consulta.path).subscribe({
        next: res => {
          this.colecciones[consulta.path] =
            this.extraer(res, consulta.key);

          finalizar();
        },

        error: e => {
          this.error = this.api.obtenerError(e);
          finalizar();
        }
      });
    }
  }

  extraer(
    res: Record<string, any>,
    key: string
  ): Fila[] {
    return Array.isArray(res?.[key])
      ? res[key]
      : [];
  }

  // ======================================
  // CAMPOS DE OPERACIONES
  // ======================================

  campos(): CampoFlujo[] {
    return this.operaciones.flatMap(op => [
      ...op.fields,
      ...(op.lines?.fields || [])
    ]);
  }

  // ======================================
  // CARGAR OPCIONES DE SELECT
  // ======================================

  cargarOpciones(): void {
    const rutas = new Map<string, string>();

    for (const campo of this.campos()) {
      if (
        campo.source &&
        campo.arrayKey &&
        !campo.source.includes('{')
      ) {
        rutas.set(campo.source, campo.arrayKey);
      }
    }

    rutas.forEach((key, path) => {
      this.api.get(path).subscribe({
        next: res => {
          this.opciones[path] =
            this.extraer(res, key);
        },

        error: e => {
          this.error = this.api.obtenerError(e);
        }
      });
    });
  }

  opcionesDe(campo: CampoFlujo): Fila[] {
    if (campo.values && campo.values.length > 0) {
      return campo.values.map(valor => ({
        id: valor,
        nombre: valor
      }));
    }

    if (!campo.source) {
      return [];
    }

    const path = this.construirRuta(campo.source);
    const lista = this.opciones[path] || [];

    if (campo.estadoPermitido) {
      return lista.filter(item =>
        item['estado'] === campo.estadoPermitido ||
        item['estatus'] === campo.estadoPermitido
      );
    }

    return lista;
  }

  cargarDependientes(key: string): void {
    for (const campo of this.campos()) {
      if (
        !campo.source?.includes(`{${key}}`) ||
        !campo.arrayKey
      ) {
        continue;
      }

      const path = this.construirRuta(campo.source);

      if (path.includes('{')) {
        continue;
      }

      this.api.get(path).subscribe({
        next: res => {
          this.opciones[path] =
            this.extraer(res, campo.arrayKey!);
        },

        error: e => {
          this.error = this.api.obtenerError(e);
        }
      });
    }
  }

  // ======================================
  // SELECCIONAR OPERACIÓN
  // ======================================

  elegirOperacion(indice: number): void {
    this.operacion = indice;
    this.iniciarFormulario();
  }

  iniciarFormulario(): void {
    this.formulario = {};
    this.lineas = [];
    this.error = '';
    this.mensaje = '';

    if (this.actual?.lines) {
      this.agregarLinea();
    }
  }

  agregarLinea(): void {
    this.lineas.push({});
  }

  quitarLinea(indice: number): void {
    if (this.lineas.length > 1) {
      this.lineas.splice(indice, 1);
    }
  }

  // ======================================
  // CONSTRUIR RUTAS DINÁMICAS
  // ======================================

  construirRuta(plantilla: string): string {
    return plantilla.replace(
      /\{(\w+)\}/g,
      (_coincidencia, key: string) => {
        const valor = this.formulario[key];

        if (
          valor === undefined ||
          valor === null ||
          valor === ''
        ) {
          return `{${key}}`;
        }

        return encodeURIComponent(String(valor));
      }
    );
  }

  // ======================================
  // OPCIONES DE SELECT
  // ======================================

  nombreOpcion(
    campo: CampoFlujo,
    opcion: Fila
  ): string {
    const nombre = String(
      opcion[campo.optionLabel || 'nombre'] ??
      opcion['nombre'] ??
      opcion['id'] ??
      ''
    );

    const extra = opcion['abreviatura']
      ? ` (${opcion['abreviatura']})`
      : '';

    return nombre + extra;
  }

  idOpcion(
    campo: CampoFlujo,
    opcion: Fila
  ): any {
    return opcion[campo.optionId || 'id'] ?? opcion['id'];
  }

  convertirValor(
    campo: CampoFlujo,
    valor: any
  ): any {
    if (
      valor === undefined ||
      valor === null ||
      valor === ''
    ) {
      return valor;
    }

    if (campo.type === 'number') {
      return Number(valor);
    }

    if (campo.type === 'select') {
      const opcion = this.opcionesDe(campo).find(
        item =>
          String(this.idOpcion(campo, item)) ===
          String(valor)
      );

      return opcion
        ? this.idOpcion(campo, opcion)
        : valor;
    }

    return valor;
  }

  // ======================================
  // CÁLCULOS DE COMPRAS
  // ======================================

  numero(valor: any): number {
    const n = Number(valor);
    return Number.isFinite(n) ? n : 0;
  }

  subtotalLinea(linea: Fila): number {
    return (
      this.numero(linea['cantidad']) *
      this.numero(linea['precio_unitario'])
    );
  }

  get subtotalCompra(): number {
    return this.lineas.reduce(
      (total, linea) =>
        total + this.subtotalLinea(linea),
      0
    );
  }

  get totalCompra(): number {
    return (
      this.subtotalCompra +
      this.numero(this.formulario['costo_envio'])
    );
  }

  get esNuevaCompra(): boolean {
    return (
      this.actual?.path === 'compras' &&
      this.actual.method === 'POST'
    );
  }

  get esConfirmarRecepcion(): boolean {
    return (
      this.actual?.path.includes(
        '/recepciones/confirmar'
      ) ?? false
    );
  }

  // ======================================
  // VALIDACIONES
  // ======================================

  private vacio(valor: any): boolean {
    return (
      valor === undefined ||
      valor === null ||
      valor === '' ||
      (
        typeof valor === 'string' &&
        valor.trim() === ''
      )
    );
  }

  private validarCampo(
    campo: CampoFlujo,
    valor: any
  ): string | null {
    if (campo.required && this.vacio(valor)) {
      return `Completa: ${campo.label}`;
    }

    if (
      campo.type === 'number' &&
      !this.vacio(valor)
    ) {
      const numero = Number(valor);

      if (
        !Number.isFinite(numero) ||
        numero < 0
      ) {
        return `Valor inválido: ${campo.label}`;
      }

      if (
        campo.key === 'cantidad' &&
        numero <= 0
      ) {
        return 'La cantidad debe ser mayor que cero.';
      }

      if (
        campo.key === 'usuario_id' &&
        (
          !Number.isInteger(numero) ||
          numero <= 0
        )
      ) {
        return 'Ingresa un ID de usuario válido.';
      }
    }

    return null;
  }

  private validarCompra(): string | null {
    if (!this.esNuevaCompra) {
      return null;
    }

    const ids = this.lineas.map(
      linea => String(linea['material_id'] ?? '')
    );

    if (new Set(ids).size !== ids.length) {
      return 'No repitas el mismo material en una compra.';
    }

    const materiales =
      this.opciones['inventario-mp/materiales'] || [];

    for (const linea of this.lineas) {
      const material = materiales.find(
        item =>
          String(
            item['idmaterial'] ?? item['id']
          ) === String(linea['material_id'])
      );

      const unidad = String(
        linea['unidad'] || ''
      );

      if (material && unidad) {
        const base = String(
          material['unidad_base'] || ''
        );

        const compatible =
          (
            base === 'g' &&
            ['g', 'kg'].includes(unidad)
          ) ||
          (
            base === 'ml' &&
            ['ml', 'L'].includes(unidad)
          ) ||
          (
            base === 'pza' &&
            unidad === 'pza'
          );

        if (!compatible) {
          return (
            `La unidad ${unidad} no es compatible ` +
            `con ${material['nombre']}.`
          );
        }
      }
    }

    return null;
  }

  // ======================================
  // ENVIAR OPERACIÓN
  // ======================================

  enviar(): void {
    const op = this.actual;

    if (!op || this.guardando) {
      return;
    }

    this.error = '';
    this.mensaje = '';

    const path = this.construirRuta(op.path);

    if (path.includes('{')) {
      this.error =
        'Selecciona primero el registro relacionado.';
      return;
    }

    // Validar campos principales
    for (const campo of op.fields) {
      const error = this.validarCampo(
        campo,
        this.formulario[campo.key]
      );

      if (error) {
        this.error = error;
        return;
      }
    }

    // Validar renglones
    if (op.lines) {
      if (!this.lineas.length) {
        this.error =
          `Agrega al menos un renglón de ${op.lines.label}.`;
        return;
      }

      for (const linea of this.lineas) {
        for (const campo of op.lines.fields) {
          const error = this.validarCampo(
            campo,
            linea[campo.key]
          );

          if (error) {
            this.error = error;
            return;
          }
        }
      }
    }

    const errorCompra = this.validarCompra();

    if (errorCompra) {
      this.error = errorCompra;
      return;
    }

    // Construir datos
    const payload: Fila = {
      ...this.formulario
    };

    for (const campo of op.fields) {
      if (!this.vacio(payload[campo.key])) {
        payload[campo.key] = this.convertirValor(
          campo,
          payload[campo.key]
        );
      } else {
        delete payload[campo.key];
      }
    }

    // Construir renglones
    if (op.lines) {
      payload[op.lines.key] = this.lineas.map(
        linea => {
          const nuevaLinea: Fila = {
            ...linea
          };

          for (const campo of op.lines!.fields) {
            if (!this.vacio(nuevaLinea[campo.key])) {
              nuevaLinea[campo.key] =
                this.convertirValor(
                  campo,
                  nuevaLinea[campo.key]
                );
            } else {
              delete nuevaLinea[campo.key];
            }
          }

          return nuevaLinea;
        }
      );
    }

    // Quitar identificadores que solo van en URL
    for (
      const coincidencia of op.path.matchAll(
        /\{(\w+)\}/g
      )
    ) {
      delete payload[coincidencia[1]];
    }

    // Confirmar recepción
    if (
      this.esConfirmarRecepcion &&
      !window.confirm(
        '¿Confirmas la recepción completa? ' +
        'Esta acción actualizará el inventario.'
      )
    ) {
      return;
    }

    this.guardando = true;

    const peticion =
      op.method === 'POST'
        ? this.api.post(path, payload)
        : op.method === 'PATCH'
          ? this.api.patch(path, payload)
          : this.api.put(path, payload);

    peticion.subscribe({
      next: res => {
        this.guardando = false;

        this.mensaje = String(
          res['mensaje'] ||
          op.success ||
          'Operación registrada correctamente.'
        );

        this.formulario = {};
        this.lineas = [];

        if (op.lines) {
          this.agregarLinea();
        }

        this.paginaActual = 1;
        this.cargarTodos();
        this.cargarOpciones();
      },

      error: e => {
        this.guardando = false;
        this.error = this.api.obtenerError(e);
      }
    });
  }
}
