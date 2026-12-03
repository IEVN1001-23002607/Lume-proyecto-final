
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Api } from '../../services/api.service';

interface Cliente {
  idcliente: number;
  nombre: string;
  nombre_completo?: string;
  apellidos?: string;
  correo: string;
  telefono?: string;
  ciudad?: string;
  estado_provincia?: string;
  codigo_postal?: string;
  direccion_predeterminada?: string;
  aroma_favorito?: string;
  estado_usuario?: string;
}

interface FormularioCliente {
  nombre: string;
  apellidos: string;
  correo: string;
  telefono: string;
  password: string;
  ciudad: string;
  estado_provincia: string;
  codigo_postal: string;
  direccion_predeterminada: string;
  aroma_favorito: string;
}

type ModalCliente =
  'registrar' | 'editar' | 'eliminar' | null;

@Component({
  selector: 'app-clientes',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './clientes.html'
})
export class Clientes implements OnInit {

  private readonly api = inject(Api);

  readonly titulo = 'Clientes y fidelización';

  readonly descripcion =
    'Registra clientes, actualiza su información ' +
    'y administra sus preferencias de compra.';

  readonly aromas = [
    'Floral',
    'Cítrico',
    'Dulce',
    'Amaderado',
    'Fresco',
    'Especiado'
  ];

  clientes: Cliente[] = [];
  clienteSeleccionado: Cliente | null = null;

  modalActivo: ModalCliente = null;
  formulario: FormularioCliente = this.formularioVacio();

  cargando = false;
  guardando = false;

  error = '';
  errorModal = '';
  mensaje = '';

  busqueda = '';
  paginaActual = 1;
  registrosPorPagina = 5;

  readonly opcionesPaginacion = [5, 10, 20];

  ngOnInit(): void {
    this.cargarClientes();
  }

  private formularioVacio(): FormularioCliente {
    return {
      nombre: '',
      apellidos: '',
      correo: '',
      telefono: '',
      password: '',
      ciudad: '',
      estado_provincia: '',
      codigo_postal: '',
      direccion_predeterminada: '',
      aroma_favorito: ''
    };
  }

  // ======================================
  // CONSULTAR CLIENTES
  // ======================================

  cargarClientes(): void {
    if (this.cargando || this.guardando) return;

    this.cargando = true;
    this.error = '';

    this.api.get('clientes').subscribe({
      next: respuesta => {
        if (respuesta['exito'] === false) {
          this.error =
            respuesta['mensaje'] ||
            'No se pudieron cargar los clientes.';
          this.clientes = [];
        } else {
          this.clientes = Array.isArray(
            respuesta['clientes']
          ) ? respuesta['clientes'] : [];
        }

        this.ajustarPagina();
        this.cargando = false;
      },
      error: err => {
        this.error = this.api.obtenerError(err);
        this.cargando = false;
      }
    });
  }

  // ======================================
  // BUSCAR Y PAGINAR
  // ======================================

  get clientesFiltrados(): Cliente[] {
    const texto = this.busqueda.trim().toLowerCase();

    if (!texto) return this.clientes;

    return this.clientes.filter(c => [
      c.idcliente,
      c.nombre,
      c.apellidos,
      c.correo,
      c.telefono,
      c.ciudad,
      c.estado_provincia,
      c.aroma_favorito
    ].some(valor =>
      String(valor ?? '').toLowerCase().includes(texto)
    ));
  }

  cambiarBusqueda(): void {
    this.paginaActual = 1;
  }

  get totalPaginas(): number {
    return Math.max(
      1,
      Math.ceil(
        this.clientesFiltrados.length /
        this.registrosPorPagina
      )
    );
  }

  get paginaVisible(): number {
    return Math.min(this.paginaActual, this.totalPaginas);
  }

  get clientesPaginados(): Cliente[] {
    const inicio =
      (this.paginaVisible - 1) * this.registrosPorPagina;

    return this.clientesFiltrados.slice(
      inicio,
      inicio + this.registrosPorPagina
    );
  }

  get registroInicio(): number {
    if (!this.clientesFiltrados.length) return 0;

    return (
      (this.paginaVisible - 1) * this.registrosPorPagina
    ) + 1;
  }

  get registroFin(): number {
    return Math.min(
      this.paginaVisible * this.registrosPorPagina,
      this.clientesFiltrados.length
    );
  }

  cambiarLimite(valor: number): void {
    if (!this.opcionesPaginacion.includes(valor)) return;

    this.registrosPorPagina = valor;
    this.paginaActual = 1;
  }

  paginaAnterior(): void {
    this.paginaActual = Math.max(
      1, this.paginaVisible - 1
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
  // NOMBRE COMPLETO
  // ======================================

  nombreCompleto(cliente: Cliente): string {
    return (
      cliente.nombre_completo ||
      cliente.nombre ||
      'Sin nombre'
    ).trim();
  }

  // ======================================
  // ABRIR MODALES
  // ======================================

  abrirRegistrar(): void {
    this.formulario = this.formularioVacio();
    this.clienteSeleccionado = null;
    this.errorModal = '';
    this.modalActivo = 'registrar';
  }

  abrirEditar(cliente: Cliente): void {
    this.clienteSeleccionado = { ...cliente };

    const completo = this.nombreCompleto(cliente);
    const apellidos = (cliente.apellidos || '').trim();

    let nombre = completo;

    // Flask devuelve nombre_completo.
    // Evitar enviar los apellidos dos veces.
    if (
      apellidos &&
      completo.toLowerCase().endsWith(
        apellidos.toLowerCase()
      )
    ) {
      nombre = completo.slice(
        0, completo.length - apellidos.length
      ).trim();
    }

    this.formulario = {
      nombre,
      apellidos,
      correo: cliente.correo || '',
      telefono: cliente.telefono || '',
      password: '',
      ciudad: cliente.ciudad || '',
      estado_provincia: cliente.estado_provincia || '',
      codigo_postal: cliente.codigo_postal || '',
      direccion_predeterminada:
        cliente.direccion_predeterminada || '',
      aroma_favorito: cliente.aroma_favorito || ''
    };

    this.errorModal = '';
    this.modalActivo = 'editar';
  }

  abrirEliminar(cliente: Cliente): void {
    this.clienteSeleccionado = { ...cliente };
    this.errorModal = '';
    this.modalActivo = 'eliminar';
  }

  cerrarModal(): void {
    if (this.guardando) return;

    this.modalActivo = null;
    this.clienteSeleccionado = null;
    this.formulario = this.formularioVacio();
    this.errorModal = '';
  }

  // ======================================
  // VALIDACIONES
  // ======================================

  private validarFormulario(): boolean {
    const f = this.formulario;

    if (
      !f.nombre.trim() ||
      !f.apellidos.trim() ||
      !f.correo.trim()
    ) {
      this.errorModal =
        'Nombre, apellidos y correo son obligatorios.';
      return false;
    }

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        f.correo.trim()
      )
    ) {
      this.errorModal =
        'Ingresa un correo electrónico válido.';
      return false;
    }

    if (
      this.modalActivo === 'registrar' &&
      f.password.length < 8
    ) {
      this.errorModal =
        'La contraseña debe tener mínimo 8 caracteres.';
      return false;
    }

    return true;
  }

  // ======================================
  // GUARDAR
  // ======================================

  guardarCliente(): void {
    if (this.guardando) return;

    this.errorModal = '';

    if (!this.validarFormulario()) return;

    if (this.modalActivo === 'registrar') {
      this.registrarCliente();
    } else if (this.modalActivo === 'editar') {
      this.actualizarCliente();
    }
  }

  private obtenerDatos() {
    return {
      nombre: this.formulario.nombre.trim(),
      apellidos: this.formulario.apellidos.trim(),
      correo: this.formulario.correo.trim().toLowerCase(),
      telefono: this.formulario.telefono.trim(),
      ciudad: this.formulario.ciudad.trim(),
      estado_provincia:
        this.formulario.estado_provincia.trim(),
      codigo_postal:
        this.formulario.codigo_postal.trim(),
      direccion_predeterminada:
        this.formulario.direccion_predeterminada.trim(),
      aroma_favorito: this.formulario.aroma_favorito
    };
  }

  // ======================================
  // REGISTRAR
  // ======================================

  private registrarCliente(): void {
    this.guardando = true;
    this.mensaje = '';

    const datos = {
      ...this.obtenerDatos(),
      password: this.formulario.password
    };

    this.api.post('clientes', datos).subscribe({
      next: respuesta => {
        this.guardando = false;

        if (respuesta['exito'] === false) {
          this.errorModal =
            respuesta['mensaje'] ||
            'No se pudo registrar el cliente.';
          return;
        }

        this.mensaje =
          respuesta['mensaje'] ||
          'Cliente registrado correctamente.';

        this.cerrarModal();
        this.cargarClientes();
      },
      error: err => {
        this.guardando = false;
        this.errorModal = this.api.obtenerError(err);
      }
    });
  }

  // ======================================
  // EDITAR
  // ======================================

  private actualizarCliente(): void {
    const cliente = this.clienteSeleccionado;

    if (!cliente) return;

    this.guardando = true;
    this.mensaje = '';

    this.api.put(
      `clientes/${cliente.idcliente}`,
      this.obtenerDatos()
    ).subscribe({
      next: respuesta => {
        this.guardando = false;

        if (respuesta['exito'] === false) {
          this.errorModal =
            respuesta['mensaje'] ||
            'No se pudo actualizar el cliente.';
          return;
        }

        this.mensaje =
          respuesta['mensaje'] ||
          'Cliente actualizado correctamente.';

        this.cerrarModal();
        this.cargarClientes();
      },
      error: err => {
        this.guardando = false;
        this.errorModal = this.api.obtenerError(err);
      }
    });
  }

  // ======================================
  // ELIMINAR / DESACTIVAR
  // ======================================

  eliminarCliente(): void {
    const cliente = this.clienteSeleccionado;

    if (
      this.guardando ||
      this.modalActivo !== 'eliminar' ||
      !cliente
    ) return;

    this.guardando = true;
    this.errorModal = '';
    this.mensaje = '';

    this.api.delete(
      `clientes/${cliente.idcliente}`
    ).subscribe({
      next: respuesta => {
        this.guardando = false;

        if (respuesta['exito'] === false) {
          this.errorModal =
            respuesta['mensaje'] ||
            'No se pudo desactivar el cliente.';
          return;
        }

        this.mensaje =
          respuesta['mensaje'] ||
          'Cliente desactivado correctamente.';

        this.cerrarModal();
        this.cargarClientes();
      },
      error: err => {
        this.guardando = false;
        this.errorModal = this.api.obtenerError(err);
      }
    });
  }
}
