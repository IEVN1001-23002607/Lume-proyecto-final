import {
  Component,
  Input,
  OnChanges,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Api } from '../services/api.service';

export interface RecursoConfig {
  label: string;
  table: string;
  pk: string;
  fields: string[];
  required: string[];
  readOnly: boolean;
}

@Component({
  selector: 'app-recurso',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './recurso.html'
})
export class Recurso implements OnChanges {
  @Input({ required: true })
  config!: RecursoConfig;

  @Input({ required: true })
  base = '';

  private api = inject(Api);

  registros: Record<string, unknown>[] = [];
  buscar = '';
  editando: number | null = null;
  formulario: Record<string, any> = {};

  error = '';
  mensaje = '';
  cargando = false;
  guardando = false;
  mostrarFormulario = false;

  get filtrados(): Record<string, unknown>[] {
    const q = this.buscar.toLowerCase();

    return this.registros.filter(registro =>
      !q ||
      Object.values(registro).some(valor =>
        String(valor ?? '').toLowerCase().includes(q)
      )
    );
  }

  get url(): string {
    return `${this.base}/${this.config.table}`;
  }

  ngOnChanges(): void {
    this.buscar = '';
    this.cancelar();
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';

    this.api.get(this.url).subscribe({
      next: respuesta => {
        this.registros = this.api.rows(
          respuesta,
          this.config.table
        );

        this.cargando = false;
      },
      error: error => {
        this.error = this.api.obtenerError(error);
        this.cargando = false;
      }
    });
  }

  nuevo(): void {
    this.editando = null;
    this.formulario = {};
    this.mostrarFormulario = true;
    this.mensaje = '';
    this.error = '';
  }

  editar(registro: Record<string, unknown>): void {
    this.editando = Number(
      registro[this.config.pk]
    );

    this.formulario = { ...registro };
    this.mostrarFormulario = true;
    this.error = '';
    this.mensaje = '';
  }

  cancelar(): void {
    this.mostrarFormulario = false;
    this.formulario = {};
    this.editando = null;
  }

  tipo(campo: string): string {
    if (/fecha|vigencia|periodo_/.test(campo)) {
      return 'date';
    }

    if (/correo/.test(campo)) {
      return 'email';
    }

    if (
      /cantidad|precio|monto|costo|stock|valor|porcentaje|tiempo|dias|merma|calificacion|limite|orden/.test(campo) ||
      campo.startsWith('id')
    ) {
      return 'number';
    }

    return 'text';
  }

  etiqueta(campo: string): string {
    return campo
      .replace(/^id/, 'ID ')
      .replaceAll('_', ' ')
      .replace(/\b\w/g, letra => letra.toUpperCase());
  }

  guardar(): void {
    if (this.guardando || this.config.readOnly) {
      return;
    }

    const datos: Record<string, unknown> = {};

    for (const campo of this.config.fields) {
      const valor = this.formulario[campo];

      if (
        valor !== undefined &&
        valor !== null &&
        valor !== ''
      ) {
        datos[campo] = this.tipo(campo) === 'number'
          ? Number(valor)
          : valor;
      }
    }

    for (const campo of this.config.required) {
      if (
        datos[campo] === undefined ||
        datos[campo] === ''
      ) {
        this.error = `Completa el campo ${this.etiqueta(campo)}.`;
        return;
      }
    }

    this.guardando = true;
    this.error = '';
    this.mensaje = '';

    const peticion = this.editando === null
      ? this.api.post(this.url, datos)
      : this.api.put(
          `${this.url}/${this.editando}`,
          datos
        );

    peticion.subscribe({
      next: () => {
        this.guardando = false;
        this.cancelar();
        this.cargar();
        this.mensaje = 'Registro guardado correctamente.';
      },
      error: error => {
        this.guardando = false;
        this.error = this.api.obtenerError(error);
      }
    });
  }
}