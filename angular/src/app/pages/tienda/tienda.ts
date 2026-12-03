import {
  Component,
  OnInit,
  inject,
  DestroyRef
} from '@angular/core';

import { CommonModule } from '@angular/common';

import {
  Router,
  RouterLink,
  RouterLinkActive,
  NavigationEnd
} from '@angular/router';

import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

import {
  switchMap,
  finalize,
  filter,
  throwError
} from 'rxjs';

import {
  takeUntilDestroyed
} from '@angular/core/rxjs-interop';

import {
  LumeDataService,
  Producto,
  CategoriaProducto
} from '../../services/lume-data.service';

// ======================================
// INTERFACES
// ======================================

interface RespuestaSesion {
  exito: boolean;
  usuario?: {
    id: number;
    rol_id: number;
    nombre?: string;
    nombre_completo?: string;
    correo?: string;
  };
}

interface RespuestaCsrf {
  exito: boolean;
  csrf_token: string;
}

interface RespuestaLogout {
  exito: boolean;
  mensaje?: string;
}

interface ProductoBD {
  id: number;
  idproducto: number;
  idvariante: number;
  nombre: string;
  producto: string;
  aroma: string | null;
  categoria_aroma: string | null;
  presentacion: string | null;
  descripcion: string | null;
  imagen_url: string | null;
  precio_venta: number | string;
  tiempo_quemado: string | null;
  destacado: number;
  stock_fisico: number;
  stock_reservado: number;
  stock_disponible: number;
}

interface RespuestaCatalogo {
  exito: boolean;
  productos: ProductoBD[];
  mensaje?: string;
}

// ======================================
// COMPONENTE TIENDA
// ======================================

@Component({
  selector: 'app-tienda',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    RouterLinkActive
  ],
  templateUrl: './tienda.html'
})
export class TiendaComponent implements OnInit {

  public data = inject(LumeDataService);

  private http = inject(HttpClient);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  // ======================================
  // MENSAJES
  // ======================================

  mensaje = '';

  // ======================================
  // SESIÓN
  // ======================================

  sesionIniciada = false;
  verificandoSesion = true;
  cerrandoSesion = false;

  nombreCliente = '';

  // ======================================
  // CATÁLOGO
  // ======================================

  cargandoProductos = false;
  errorProductos = '';

  productosBD: ProductoBD[] = [];

  // ======================================
  // PRODUCTOS DESTACADOS
  // ======================================

  get productosDestacadosBD(): ProductoBD[] {

    const destacados = this.productosBD.filter(
      producto => Number(producto.destacado) === 1
    );

    return destacados.length
      ? destacados.slice(0, 4)
      : this.productosBD.slice(0, 4);
  }

  // ======================================
  // PRODUCTOS RESTANTES
  // ======================================

  get productosRestantesBD(): ProductoBD[] {

    const idsDestacados = new Set(
      this.productosDestacadosBD.map(
        producto => producto.id
      )
    );

    return this.productosBD.filter(
      producto => !idsDestacados.has(producto.id)
    );
  }

  // ======================================
  // INICIALIZACIÓN
  // ======================================

  ngOnInit(): void {

    this.verificarSesion();
    this.cargarProductos();

    this.router.events.pipe(
      filter(
        (evento): evento is NavigationEnd =>
          evento instanceof NavigationEnd
      ),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(evento => {

      const url = evento.urlAfterRedirects;

      if (
        url === '/tienda' ||
        url.startsWith('/tienda?')
      ) {
        this.verificarSesion();
      }
    });
  }

  // ======================================
  // OBTENER IMAGEN
  // ======================================

  obtenerImagen(ruta: string | null): string {

    if (!ruta || !ruta.trim()) {
      return '';
    }

    const imagen = ruta.trim().replace(/\\/g, '/');

    if (/^https?:\/\//i.test(imagen)) {
      return imagen;
    }

    if (imagen.startsWith('/imagenes/')) {
      return imagen;
    }

    const nombreArchivo =
      imagen.split('/').pop() ?? '';

    if (!nombreArchivo) {
      return '';
    }

    return `/imagenes/productos/${nombreArchivo}`;
  }

  // ======================================
  // IMÁGENES DE LOS PRODUCTOS
  // ======================================

  imagenProducto(producto: ProductoBD): string {

    const nombre = producto.nombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    if (nombre.includes('citricos')) {
      return '/imagenes/productos/citricos&bergamota.jpeg';
    }

    if (nombre.includes('lavanda')) {
      return '/imagenes/productos/lavandaserena.jpeg';
    }

    if (nombre.includes('rosa')) {
      return '/imagenes/productos/rosa&peonia.jpeg';
    }

    if (nombre.includes('sandalo')) {
      return '/imagenes/productos/sandalo&cedro.jpeg';
    }

    if (nombre.includes('vainilla')) {
      return '/imagenes/productos/vainilla&ambar.jpeg';
    }

    if (producto.imagen_url?.trim()) {
      return this.obtenerImagen(producto.imagen_url);
    }

    return '';
  }

  // ======================================
  // CONVERTIR PRODUCTO DE MYSQL
  // ======================================

  convertirProducto(producto: ProductoBD): Producto {

    const categorias: CategoriaProducto[] = [
      'Florales',
      'Cítricas',
      'Amaderadas',
      'Dulces',
      'Frescas'
    ];

    const categoria = categorias.find(
      valor => valor === producto.categoria_aroma
    );

    return {
      id: Number(producto.id),
      nombre: producto.nombre,
      categoria: categoria ?? 'Florales',
      aroma: producto.aroma ?? '',
      peso: producto.presentacion ?? '',
      precio: Number(producto.precio_venta),
      descripcion: producto.descripcion ?? '',
      imagen: this.imagenProducto(producto),
      stockDisponible: Number(producto.stock_disponible)
    };
  }

  // ======================================
  // CARGAR PRODUCTOS DESDE FLASK
  // ======================================

  cargarProductos(): void {

    if (this.cargandoProductos) {
      return;
    }

    this.cargandoProductos = true;
    this.errorProductos = '';

    this.http.get<RespuestaCatalogo>(
      '/api/catalogo/productos'
    ).subscribe({

      next: respuesta => {

        this.cargandoProductos = false;

        if (!respuesta.exito) {
          this.errorProductos =
            respuesta.mensaje ||
            'No se pudo cargar el catálogo.';
          return;
        }

        this.productosBD = respuesta.productos ?? [];

        const productosConvertidos =
          this.productosBD.map(
            producto => this.convertirProducto(producto)
          );

        this.data.actualizarCatalogo(
          productosConvertidos
        );
      },

      error: (error: HttpErrorResponse) => {

        this.cargandoProductos = false;

        console.error(
          'Error al cargar productos:',
          error
        );

        this.errorProductos =
          error.error?.mensaje ||
          'No se pudo conectar con el catálogo.';
      }
    });
  }

  // ======================================
  // AGREGAR AL CARRITO
  // ======================================

  agregarProductoBD(producto: ProductoBD): void {

    if (Number(producto.stock_disponible) <= 0) {
      this.mensaje =
        'Este producto está agotado.';
      return;
    }

    const productoCarrito =
      this.convertirProducto(producto);

    const agregado = this.data.addToCart(
      productoCarrito
    );

    this.mensaje = agregado
      ? `${producto.nombre} se agregó al carrito.`
      : 'No hay existencias suficientes.';
  }

  // ======================================
  // CERRAR MENSAJE
  // ======================================

  cerrarMensaje(): void {
    this.mensaje = '';
  }

  // ======================================
  // VERIFICAR SESIÓN
  // ======================================

  verificarSesion(): void {

    this.verificandoSesion = true;

    this.http.get<RespuestaSesion>(
      '/api/auth/sesion',
      {
        withCredentials: true
      }
    ).subscribe({

      next: respuesta => {

        const usuario = respuesta.usuario;

        this.sesionIniciada = Boolean(
          respuesta.exito &&
          usuario &&
          Number(usuario.rol_id) === 4
        );

        this.nombreCliente =
          this.sesionIniciada
            ? (
                usuario?.nombre ||
                usuario?.nombre_completo ||
                'Cliente'
              )
            : '';

        this.verificandoSesion = false;
      },

      error: (error: HttpErrorResponse) => {

        this.sesionIniciada = false;
        this.nombreCliente = '';
        this.verificandoSesion = false;

        if (error.status !== 401) {
          console.error(
            'Error al verificar sesión:',
            error
          );
        }
      }
    });
  }

  // ======================================
  // IR A MIS PEDIDOS
  // ======================================

  irAMisPedidos(): void {

    if (!this.sesionIniciada) {
      this.router.navigateByUrl(
        '/cliente/login'
      );
      return;
    }

    this.router.navigateByUrl(
      '/cliente/mis-pedidos'
    );
  }

  // ======================================
  // CERRAR SESIÓN
  // ======================================

  cerrarSesion(): void {

    if (this.cerrandoSesion) {
      return;
    }

    this.cerrandoSesion = true;
    this.mensaje = '';

    this.http.get<RespuestaCsrf>(
      '/api/auth/csrf',
      {
        withCredentials: true
      }
    ).pipe(

      switchMap(csrf => {

        if (!csrf.exito || !csrf.csrf_token) {
          return throwError(
            () => new Error(
              'Token de seguridad no disponible'
            )
          );
        }

        return this.http.post<RespuestaLogout>(
          '/api/auth/logout',
          {},
          {
            withCredentials: true,
            headers: {
              'X-CSRF-Token': csrf.csrf_token
            }
          }
        );
      }),

      finalize(() => {
        this.cerrandoSesion = false;
      })

    ).subscribe({

      next: respuesta => {

        if (!respuesta.exito) {
          this.mensaje =
            respuesta.mensaje ||
            'No se pudo cerrar la sesión.';
          return;
        }

        this.sesionIniciada = false;
        this.nombreCliente = '';
        this.verificandoSesion = false;

        this.router.navigateByUrl(
          '/cliente/login'
        );
      },

      error: (error: unknown) => {

        console.error(
          'Error al cerrar sesión:',
          error
        );

        this.mensaje =
          'No se pudo cerrar la sesión. Inténtalo nuevamente.';
      }
    });
  }
}