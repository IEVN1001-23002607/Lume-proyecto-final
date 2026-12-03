

import { Component, OnInit, inject } from '@angular/core';

import { CommonModule } from '@angular/common';

import { FormsModule } from '@angular/forms';

import { Api } from '../../services/api.service';



interface DetallePedido {
  iddetalle: number;
  producto_id: number;
  producto: string | null;
  presentacion: string | null;
  imagen_url: string | null;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

interface Pedido {

  idpedido: number;

  numero_pedido: string;

  cliente: string;

  fecha_creacion?: string;

  estado_pedido: string;

  estado_pago: string;

  subtotal: number;

  costo_envio: number;

  total: number;

}



@Component({

  selector: 'app-pedidos',

  standalone: true,

  imports: [CommonModule, FormsModule],

  templateUrl: './pedidos.html'

})

export class Pedidos implements OnInit {



  private readonly api = inject(Api);



  pedidos: Pedido[] = [];



  pedidoSeleccionado: Pedido | null = null;



  detallesPedido: DetallePedido[] = [];
  cargandoDetalles = false;
  errorDetalles = '';
  private consultaDetalle = 0;

  get totalUnidades(): number {
    return this.detallesPedido.reduce((total, item) => total + Number(item.cantidad), 0);
  }

  obtenerImagen(item: DetallePedido): string {
    const imagen = item.imagen_url?.trim();
    if (!imagen) return '/imagenes/productos/lume.png';
    if (/^https?:\/\//i.test(imagen)) return imagen;
    const ruta = imagen.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^public\//i, '');
    return '/' + (ruta.includes('/') ? ruta : 'imagenes/productos/' + ruta);
  }

  imagenNoDisponible(event: Event): void {
    const img = event.target as HTMLImageElement;
    const respaldo = '/imagenes/productos/lume.png';
    if (img.getAttribute('src') !== respaldo) img.src = respaldo;
    else img.style.visibility = 'hidden';
  }

  cargarDetalles(idpedido: number): void {
    const consulta = ++this.consultaDetalle;
    this.detallesPedido = [];
    this.cargandoDetalles = true;
    this.errorDetalles = '';
    this.api.get(`pedidos/${idpedido}`).subscribe({
      next: respuesta => {
        if (consulta !== this.consultaDetalle) return;
        this.cargandoDetalles = false;
        if (respuesta['exito'] === false || !Array.isArray(respuesta['detalles'])) {
          this.errorDetalles = respuesta['mensaje'] || 'No se pudieron consultar los productos.';
          return;
        }
        this.detallesPedido = respuesta['detalles'];
      },
      error: error => {
        if (consulta !== this.consultaDetalle) return;
        this.cargandoDetalles = false;
        this.errorDetalles = this.api.obtenerError(error);
      }
    });
  }

  nuevoEstado = '';

  confirmarPagoSimulado = false;

  mostrarConfirmacion = false;



  cargando = false;

  guardando = false;



  error = '';

  mensaje = '';

  errorModal = '';



  busqueda = '';

  filtroEstado = 'Todos';



  paginaActual = 1;

  registrosPorPagina = 5;



  readonly opcionesPaginacion = [5, 10, 20];



  readonly filtrosEstado = [

    'Todos',

    'Pendiente de pago',

    'Pagado',

    'En preparación',

    'Enviado',

    'Entregado',

    'Cancelado'

  ];



  ngOnInit(): void {

    this.cargarPedidos();

  }



  // ======================================

  // CONSULTAR PEDIDOS

  // ======================================



  cargarPedidos(): void {



    if (this.cargando || this.guardando) return;



    this.cargando = true;

    this.error = '';



    this.api.get('pedidos').subscribe({



      next: respuesta => {



        if (respuesta['exito'] === false) {

          this.error =

            respuesta['mensaje'] ||

            'No se pudieron cargar los pedidos.';



          this.pedidos = [];

        } else {

          this.pedidos = Array.isArray(respuesta['pedidos'])

            ? respuesta['pedidos']

            : [];

        }



        this.ajustarPagina();

        this.cargando = false;

      },



      error: error => {

        this.error = this.api.obtenerError(error);

        this.cargando = false;

      }



    });

  }



  // ======================================

  // RESUMEN

  // ======================================



  get totalPedidos(): number {

    return this.pedidos.length;

  }



  get pedidosPendientes(): number {

    return this.pedidos.filter(p =>

      p.estado_pedido === 'Pendiente de pago'

    ).length;

  }



  get pedidosEnProceso(): number {

    return this.pedidos.filter(p =>

      ['Pagado', 'En preparación', 'Enviado']

        .includes(p.estado_pedido)

    ).length;

  }



  get pedidosEntregados(): number {

    return this.pedidos.filter(p =>

      p.estado_pedido === 'Entregado'

    ).length;

  }



  // ======================================

  // BÚSQUEDA Y FILTROS

  // ======================================



  get pedidosFiltrados(): Pedido[] {



    const texto = this.busqueda

      .trim()

      .toLowerCase();



    return this.pedidos.filter(pedido => {



      const coincideBusqueda =

        !texto ||

        String(pedido.numero_pedido ?? '')

          .toLowerCase()

          .includes(texto) ||

        String(pedido.cliente ?? '')

          .toLowerCase()

          .includes(texto) ||

        String(pedido.idpedido ?? '')

          .includes(texto);



      const coincideEstado =

        this.filtroEstado === 'Todos' ||

        pedido.estado_pedido === this.filtroEstado;



      return coincideBusqueda && coincideEstado;

    });

  }



  actualizarFiltros(): void {

    this.paginaActual = 1;

  }



  limpiarFiltros(): void {

    this.busqueda = '';

    this.filtroEstado = 'Todos';

    this.paginaActual = 1;

  }



  // ======================================

  // PAGINACIÓN

  // ======================================



  get totalPaginas(): number {



    return Math.max(

      1,

      Math.ceil(

        this.pedidosFiltrados.length /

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



  get pedidosPaginados(): Pedido[] {



    const inicio =

      (this.paginaVisible - 1) *

      this.registrosPorPagina;



    return this.pedidosFiltrados.slice(

      inicio,

      inicio + this.registrosPorPagina

    );

  }



  get registroInicio(): number {



    if (this.pedidosFiltrados.length === 0) {

      return 0;

    }



    return (

      (this.paginaVisible - 1) *

      this.registrosPorPagina

    ) + 1;

  }



  get registroFin(): number {



    return Math.min(

      this.paginaVisible * this.registrosPorPagina,

      this.pedidosFiltrados.length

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

  // ABRIR MODAL

  // ======================================



  abrirPedido(pedido: Pedido): void {



    this.pedidoSeleccionado = { ...pedido };
    this.cargarDetalles(pedido.idpedido);



    this.nuevoEstado = '';

    this.confirmarPagoSimulado = false;

    this.mostrarConfirmacion = false;

    this.errorModal = '';

  }



  cerrarModal(): void {



    if (this.guardando) return;



    this.pedidoSeleccionado = null;
    ++this.consultaDetalle;
    this.detallesPedido = [];
    this.cargandoDetalles = false;
    this.errorDetalles = '';

    this.nuevoEstado = '';

    this.confirmarPagoSimulado = false;

    this.mostrarConfirmacion = false;

    this.errorModal = '';

  }



  // ======================================

  // ESTADOS PERMITIDOS

  // ======================================



  get opcionesEstado(): string[] {



    const pedido = this.pedidoSeleccionado;



    if (!pedido) return [];



    const estado = pedido.estado_pedido;



    if (

      estado === 'Cancelado' ||

      estado === 'Entregado'

    ) {

      return [];

    }



    if (

      pedido.estado_pago === 'Fallido' ||

      pedido.estado_pago === 'Reembolsado'

    ) {

      return ['Cancelado'];

    }



    const estados = [

      'Pendiente de pago',

      'Pagado',

      'En preparación',

      'Enviado',

      'Entregado'

    ];



    const indice = estados.indexOf(estado);



    if (indice < 0) return [];



    const siguientes = estados.slice(indice + 1);



    if (pedido.estado_pago === 'Pagado') {

      return siguientes;

    }



    return [...siguientes, 'Cancelado'];

  }



  // ======================================

  // CAMBIAR SELECCIÓN

  // ======================================



  cambiarEstado(): void {

    this.confirmarPagoSimulado = false;

    this.mostrarConfirmacion = false;

    this.errorModal = '';

  }



  // ======================================

  // CONFIRMACIÓN DE PAGO

  // ======================================



  get necesitaConfirmarPago(): boolean {



    const pedido = this.pedidoSeleccionado;



    return Boolean(

      pedido &&

      this.nuevoEstado &&

      this.nuevoEstado !== 'Cancelado' &&

      pedido.estado_pago !== 'Pagado'

    );

  }



  // ======================================

  // AVISO DE INVENTARIO

  // ======================================



  get avisoInventario(): string {



    const anterior =

      this.pedidoSeleccionado?.estado_pedido;



    if (this.nuevoEstado === 'Cancelado') {

      return 'Se liberarán las unidades reservadas del pedido.';

    }



    if (

      ['Enviado', 'Entregado'].includes(this.nuevoEstado) &&

      anterior !== 'Enviado'

    ) {

      return 'Se descontará el inventario físico y se liberará la reserva.';

    }



    if (this.nuevoEstado === 'Entregado') {

      return 'El inventario no debe descontarse nuevamente.';

    }



    return 'Las unidades continuarán reservadas.';

  }



  // ======================================

  // SOLICITAR CONFIRMACIÓN

  // ======================================



  solicitarConfirmacion(): void {



    this.errorModal = '';



    if (

      !this.pedidoSeleccionado ||

      !this.opcionesEstado.includes(this.nuevoEstado)

    ) {

      this.errorModal =

        'Selecciona un estado válido para el pedido.';

      return;

    }



    if (

      this.necesitaConfirmarPago &&

      !this.confirmarPagoSimulado

    ) {

      this.errorModal =

        'Debes confirmar el pago simulado.';

      return;

    }



    this.mostrarConfirmacion = true;

  }



  // ======================================

  // GUARDAR ESTADO

  // ======================================



  guardarEstado(): void {



    if (this.guardando) return;



    const pedido = this.pedidoSeleccionado;



    if (

      !pedido ||

      !this.mostrarConfirmacion ||

      !this.opcionesEstado.includes(this.nuevoEstado)

    ) {

      return;

    }



    if (

      this.necesitaConfirmarPago &&

      !this.confirmarPagoSimulado

    ) {

      this.errorModal =

        'Debes confirmar el pago simulado.';

      return;

    }



    const idpedido = pedido.idpedido;



    this.guardando = true;

    this.errorModal = '';

    this.mensaje = '';



    this.api.patch(

      `pedidos/${idpedido}/estado`,

      {

        estado_pedido: this.nuevoEstado,

        confirmar_pago_simulado:

          this.confirmarPagoSimulado

      }

    ).subscribe({



      next: respuesta => {



        this.guardando = false;



        if (respuesta['exito'] === false) {

          this.errorModal =

            respuesta['mensaje'] ||

            respuesta['error'] ||

            'No se pudo actualizar el pedido.';

          return;

        }



        this.mensaje =

          respuesta['mensaje'] ||

          'El pedido se actualizó correctamente.';



        this.cerrarModal();

        this.cargarPedidos();

      },



      error: error => {

        this.guardando = false;

        this.errorModal =

          this.api.obtenerError(error);

      }



    });

  }



  // ======================================

  // ESTILOS DE ESTADO

  // ======================================



  claseEstado(estado: string): string {



    switch (estado) {



      case 'Entregado':

      case 'Pagado':

        return 'bg-[#EEF3E8] text-[#61754F]';



      case 'Enviado':

        return 'bg-[#E9F0F5] text-[#4F7088]';



      case 'En preparación':

        return 'bg-[#F6EEE4] text-[#956A43]';



      case 'Cancelado':

      case 'Fallido':

      case 'Reembolsado':

        return 'bg-[#F8EAE6] text-[#A65B4B]';



      default:

        return 'bg-[#F5F0E8] text-[#806D5E]';

    }

  }



}
