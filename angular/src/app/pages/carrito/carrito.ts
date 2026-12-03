import {
  Component,
  OnInit,
  OnDestroy,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

import {
  finalize,
  switchMap
} from 'rxjs';

import {
  LumeDataService
} from '../../services/lume-data.service';

import {
  AuthService
} from '../../services/auth.service';

interface RespuestaPedido {
  exito: boolean;
  mensaje?: string;
  idpedido?: number;
  folio?: string;
  subtotal?: number;
  descuento?: number;
  costo_envio?: number;
  total?: number;
  estado_pago?: string;
  estado_pedido?: string;
  pago_simulado?: boolean;
}

@Component({
  selector: 'app-carrito',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink
  ],
  templateUrl: './carrito.html'
})
export class CarritoComponent implements OnInit, OnDestroy {

  public data = inject(LumeDataService);

  private http = inject(HttpClient);
  private router = inject(Router);
  private auth = inject(AuthService);

  // =====================================
  // CONFIGURACIÓN DE COMPRA
  // =====================================

  readonly costoEnvio = 79;

  pasoCompra: 'entrega' | 'pago' = 'entrega';

  // =====================================
  // ESTADO DE SESIÓN
  // =====================================

  sesionIniciada = false;
  verificandoSesion = true;
  esAdministrador = false;

  errorSesion = '';
  error = '';
  exito = '';

  // =====================================
  // ESTADO DEL PEDIDO
  // =====================================

  enviando = false;
  pedidoRegistrado = false;
  confirmacionIncierta = false;

  folio: string | number = '';

  totalConfirmado = 0;
  envioConfirmado = 0;
  subtotalConfirmado = 0;
  estadoPagoConfirmado = '';

  // =====================================
  // DATOS DE ENTREGA
  // =====================================

  cliente = {
    nombre: '',
    correo: '',
    telefono: '',
    calle: '',
    numero: '',
    colonia: '',
    ciudad: '',
    estado: '',
    codigo_postal: ''
  };

  // =====================================
  // DATOS DE TARJETA
  // =====================================

  tarjeta = {
    titular: '',
    numero: '',
    vencimiento: '',
    cvv: ''
  };

  mostrarCvv = false;

  // =====================================
  // INICIALIZACIÓN
  // =====================================

  ngOnInit(): void {
    this.verificarSesion();
  }

  ngOnDestroy(): void {
    this.limpiarTarjeta();
  }

  // =====================================
  // TOTAL ESTIMADO
  // =====================================

  get totalEstimado(): number {

    return this.data.cart.length > 0
      ? this.data.totalCart + this.costoEnvio
      : 0;

  }

  // =====================================
  // VERIFICAR SESIÓN
  // =====================================

  verificarSesion(): void {

    this.verificandoSesion = true;
    this.sesionIniciada = false;
    this.esAdministrador = false;
    this.errorSesion = '';

    this.auth.consultarSesion().pipe(

      finalize(() => {
        this.verificandoSesion = false;
      })

    ).subscribe({

      next: respuesta => {

        const usuario = respuesta.usuario;

        if (!respuesta.exito || !usuario) {
          return;
        }

        const rol = Number(usuario.rol_id);

        this.sesionIniciada = rol === 4;
        this.esAdministrador = rol === 1;

        if (this.sesionIniciada) {

          this.cliente.nombre = usuario.nombre;
          this.cliente.correo = usuario.correo;

        } else if (!this.esAdministrador) {

          this.errorSesion =
            'Tu cuenta no tiene permisos para realizar compras.';

        }

      },

      error: (error: HttpErrorResponse) => {

        this.sesionIniciada = false;

        if (error.status !== 401) {

          this.errorSesion =
            'No se pudo verificar tu sesión. Intenta nuevamente.';

        }

      }

    });

  }

  // =====================================
  // INICIAR SESIÓN
  // =====================================

  irAIniciarSesion(): void {

    this.router.navigate(
      ['/login'],
      {
        queryParams: {
          returnUrl: '/carrito'
        }
      }
    );

  }

  // =====================================
  // CREAR CUENTA
  // =====================================

  irARegistro(): void {

    this.router.navigate(
      ['/cliente/registro'],
      {
        queryParams: {
          returnUrl: '/carrito'
        }
      }
    );

  }

  // =====================================
  // CAMBIAR CUENTA
  // =====================================

  cambiarCuenta(): void {

    if (this.enviando) return;

    this.enviando = true;
    this.error = '';

    this.auth.cerrarSesion().pipe(

      finalize(() => {
        this.enviando = false;
      })

    ).subscribe({

      next: respuesta => {

        if (respuesta.exito) {

          this.sesionIniciada = false;
          this.esAdministrador = false;

          this.limpiarTarjeta();
          this.irAIniciarSesion();

        } else {

          this.error =
            respuesta.mensaje ||
            'No se pudo cerrar la sesión.';

        }

      },

      error: () => {

        this.error =
          'No se pudo cerrar la sesión actual.';

      }

    });

  }

  // =====================================
  // VALIDAR DATOS DE ENTREGA
  // =====================================

  validarEntrega(): boolean {

    this.error = '';

    if (!this.sesionIniciada || this.esAdministrador) {

      this.error =
        'Debes iniciar sesión como cliente.';

      return false;

    }

    if (this.data.cart.length === 0) {

      this.error = 'Tu carrito está vacío.';

      return false;

    }

    const c = this.cliente;

    if (
      !c.nombre.trim() ||
      !c.correo.trim() ||
      !c.telefono.trim() ||
      !c.calle.trim() ||
      !c.ciudad.trim() ||
      !c.estado.trim() ||
      !c.codigo_postal.trim()
    ) {

      this.error =
        'Completa todos los datos obligatorios de entrega.';

      return false;

    }

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        c.correo.trim()
      )
    ) {

      this.error =
        'Introduce un correo electrónico válido.';

      return false;

    }

    if (
      c.nombre.length > 150 ||
      c.correo.length > 150 ||
      c.telefono.length > 30 ||
      c.calle.length > 255 ||
      c.numero.length > 30 ||
      c.colonia.length > 100 ||
      c.ciudad.length > 100 ||
      c.estado.length > 100 ||
      c.codigo_postal.length > 10
    ) {

      this.error =
        'Uno de los datos de entrega es demasiado largo.';

      return false;

    }

    const cantidadesValidas = this.data.cart.every(

      item =>
        Number.isInteger(item.producto.id) &&
        item.producto.id > 0 &&
        Number.isInteger(item.cantidad) &&
        item.cantidad > 0 &&
        item.cantidad <= item.producto.stockDisponible

    );

    if (!cantidadesValidas) {

      this.error =
        'Revisa las cantidades y existencias del carrito.';

      return false;

    }

    return true;

  }

  // =====================================
  // CONTINUAR AL PAGO
  // =====================================

  continuarAlPago(): void {

    if (
      this.enviando ||
      this.confirmacionIncierta
    ) return;

    if (!this.validarEntrega()) return;

    this.pasoCompra = 'pago';
    this.error = '';

  }

  // =====================================
  // REGRESAR A ENTREGA
  // =====================================

  regresarAEntrega(): void {

    if (
      this.enviando ||
      this.confirmacionIncierta
    ) return;

    this.pasoCompra = 'entrega';
    this.error = '';

    this.limpiarTarjeta();

  }

  // =====================================
  // FORMATEAR NÚMERO DE TARJETA
  // =====================================

  formatearTarjeta(valor: string): void {

    const numeros = valor
      .replace(/\D/g, '')
      .slice(0, 16);

    this.tarjeta.numero = numeros
      .replace(/(.{4})/g, '$1 ')
      .trim();

  }

  // =====================================
  // FORMATEAR VENCIMIENTO
  // =====================================

  formatearVencimiento(valor: string): void {

    const numeros = valor
      .replace(/\D/g, '')
      .slice(0, 4);

    this.tarjeta.vencimiento =
      numeros.length > 2
        ? numeros.slice(0, 2) + '/' + numeros.slice(2)
        : numeros;

  }

  // =====================================
  // FORMATEAR CVV
  // =====================================

  formatearCvv(valor: string): void {

    this.tarjeta.cvv = valor
      .replace(/\D/g, '')
      .slice(0, 3);

  }

  // =====================================
  // TARJETA VISUAL
  // =====================================

  get numeroTarjetaVisual(): string {

    return this.tarjeta.numero
      .replace(/\D/g, '')
      .padEnd(16, '•')
      .replace(/(.{4})/g, '$1 ')
      .trim();

  }

  // =====================================
  // VALIDAR DATOS DE TARJETA
  // =====================================

  validarTarjeta(): boolean {

    this.error = '';

    const titular = this.tarjeta.titular.trim();

    const numero = this.tarjeta.numero
      .replace(/\D/g, '');

    const vencimiento = this.tarjeta.vencimiento;

    const cvv = this.tarjeta.cvv;

    // Validar nombre del titular.

    if (titular.length < 3 || titular.length > 100) {

      this.error =
        'Ingresa el nombre completo del titular.';

      return false;

    }

    // Aceptar cualquier número de 16 dígitos.

    if (!/^\d{16}$/.test(numero)) {

      this.error =
        'El número de tarjeta debe contener 16 dígitos.';

      return false;

    }

    // Validar formato de fecha.

    if (!/^\d{2}\/\d{2}$/.test(vencimiento)) {

      this.error =
        'Introduce la fecha de vencimiento en formato MM/AA.';

      return false;

    }

    const [mes, anio] = vencimiento
      .split('/')
      .map(Number);

    if (mes < 1 || mes > 12) {

      this.error =
        'El mes de vencimiento no es válido.';

      return false;

    }

    // Validar que no esté vencida.

    const fechaActual = new Date();

    const fechaVencimiento = new Date(
      2000 + anio,
      mes,
      1
    );

    if (fechaVencimiento <= fechaActual) {

      this.error =
        'La fecha de vencimiento ya expiró.';

      return false;

    }

    // Aceptar cualquier CVV de tres dígitos.

    if (!/^\d{3}$/.test(cvv)) {

      this.error =
        'El código de seguridad debe contener 3 dígitos.';

      return false;

    }

    return true;

  }

  // =====================================
  // LIMPIAR DATOS DE TARJETA
  // =====================================

  limpiarTarjeta(): void {

    this.tarjeta = {
      titular: '',
      numero: '',
      vencimiento: '',
      cvv: ''
    };

    this.mostrarCvv = false;

  }

  // =====================================
  // FINALIZAR COMPRA
  // =====================================

  finalizarCompra(): void {

    if (
      this.enviando ||
      this.pedidoRegistrado ||
      this.confirmacionIncierta ||
      this.pasoCompra !== 'pago'
    ) return;

    this.confirmarPedido();

  }

  // =====================================
  // REGISTRAR PEDIDO
  // =====================================

  private confirmarPedido(): void {

    if (
      this.enviando ||
      this.pedidoRegistrado ||
      this.confirmacionIncierta ||
      this.pasoCompra !== 'pago'
    ) return;

    if (!this.validarEntrega()) return;

    if (!this.validarTarjeta()) return;

    this.error = '';
    this.exito = '';

    const pedido = {

      cliente: {
        nombre: this.cliente.nombre.trim(),
        correo: this.cliente.correo.trim().toLowerCase(),
        telefono: this.cliente.telefono.trim(),
        calle: this.cliente.calle.trim(),
        numero: this.cliente.numero.trim(),
        colonia: this.cliente.colonia.trim(),
        ciudad: this.cliente.ciudad.trim(),
        estado: this.cliente.estado.trim(),
        codigo_postal: this.cliente.codigo_postal.trim()
      },

      items: this.data.cart.map(item => ({
        producto_id: item.producto.id,
        cantidad: item.cantidad
      })),

      metodo_pago: 'tarjeta_demo'

    };

    // No enviar ni almacenar información bancaria.

    this.limpiarTarjeta();

    this.enviando = true;

    let solicitudPedidoIniciada = false;

    this.auth.consultarSesion().pipe(

      switchMap(sesion => {

        if (
          !sesion.exito ||
          !sesion.usuario ||
          Number(sesion.usuario.rol_id) !== 4
        ) {

          throw new Error('SESION_REQUERIDA');

        }

        return this.auth.obtenerCsrf();

      }),

      switchMap(csrf => {

        if (!csrf.exito || !csrf.csrf_token) {

          throw new Error('ERROR_CSRF');

        }

        solicitudPedidoIniciada = true;

        return this.http.post<RespuestaPedido>(

          '/api/pedidos',

          pedido,

          {
            withCredentials: true,
            headers: {
              'X-CSRF-Token': csrf.csrf_token
            }
          }

        );

      }),

      finalize(() => {
        this.enviando = false;
      })

    ).subscribe({

      // =====================================
      // PEDIDO REGISTRADO
      // =====================================

      next: respuesta => {

        if (!respuesta.exito) {

          this.error =
            respuesta.mensaje ||
            'No se pudo registrar el pedido.';

          return;

        }

        this.pedidoRegistrado = true;

        this.folio =
          respuesta.folio ??
          respuesta.idpedido ??
          '';

        this.totalConfirmado =
          Number(respuesta.total ?? 0);

        this.subtotalConfirmado =
          Number(respuesta.subtotal ?? 0);

        this.envioConfirmado =
          Number(respuesta.costo_envio ?? 0);

        this.estadoPagoConfirmado =
          respuesta.estado_pago ?? '';

        this.data.vaciarCarrito();

        this.limpiarTarjeta();

        if (respuesta.estado_pago !== 'Pagado') {

          this.exito =
            'Tu pedido fue registrado. Consulta su estado en Mis pedidos.';

          return;

        }

        this.exito =
          'Tu pedido se registró correctamente. ¡Gracias por elegir LUMÉ!';

      },

      // =====================================
      // MANEJO DE ERRORES
      // =====================================

      error: (error: unknown) => {

        if (error instanceof HttpErrorResponse) {

          if (error.status === 401) {

            this.sesionIniciada = false;
            this.pasoCompra = 'entrega';

            this.limpiarTarjeta();

            this.error =
              'Tu sesión ha expirado. Inicia sesión nuevamente.';

            return;

          }

          if (error.status === 403) {

            this.limpiarTarjeta();
            this.pasoCompra = 'entrega';

            this.error =
              error.error?.mensaje ||
              'No tienes permiso para realizar esta operación.';

            this.verificarSesion();

            return;

          }

          if (
            solicitudPedidoIniciada &&
            (error.status === 0 || error.status >= 500)
          ) {

            this.confirmacionIncierta = true;

            this.limpiarTarjeta();

            this.error =
              'No se pudo confirmar el resultado del pedido. Consulta Mis pedidos antes de intentar otra compra.';

            return;

          }

          if (error.status === 0) {

            this.error =
              'No se pudo conectar con el servidor.';

            return;

          }

          if (error.status === 409) {

            this.error =
              error.error?.mensaje ||
              'Las existencias cambiaron. Revisa tu carrito.';

            return;

          }

          this.error =
            error.error?.mensaje ||
            'No se pudo confirmar la compra.';

          return;

        }

        if (
          error instanceof Error &&
          error.message === 'SESION_REQUERIDA'
        ) {

          this.sesionIniciada = false;
          this.pasoCompra = 'entrega';

          this.limpiarTarjeta();

          this.error =
            'Debes iniciar sesión como cliente.';

          this.verificarSesion();

        } else {

          this.error =
            'No se pudo validar la seguridad del pedido.';

        }

      }

    });

  }

  // =====================================
  // MIS PEDIDOS
  // =====================================

  irAMisPedidos(): void {

    this.router.navigateByUrl(
      '/cliente/mis-pedidos'
    );

  }

}