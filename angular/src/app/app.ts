
import {
  Component,
  OnInit,
  OnDestroy,
  HostListener,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';

import {
  Router,
  RouterOutlet,
  RouterLink,
  RouterLinkActive,
  NavigationEnd
} from '@angular/router';

import {
  Subject,
  filter,
  takeUntil,
  finalize
} from 'rxjs';

import { AuthService } from './services/auth.service';

// ==========================================
// INTERFACES
// ==========================================

interface ItemMenu {
  nombre: string;
  ruta: string;
  icono: string;
}

interface GrupoMenu {
  titulo: string;
  items: ItemMenu[];
}

// ==========================================
// COMPONENTE PRINCIPAL
// ==========================================

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive
  ],
  templateUrl: './app.html'
})
export class App implements OnInit, OnDestroy {

  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  private readonly destruir$ = new Subject<void>();

  readonly title = 'LUMÉ';

  // ==========================================
  // ESTADO DEL MENÚ
  // ==========================================

  menuContraido = false;

  menuMovilAbierto = false;

  rutaActual = '';

  cerrandoSesion = false;

  errorCerrarSesion = '';

  // ==========================================
  // MENÚ GENERAL
  // ==========================================

  readonly menuGeneral: ItemMenu[] = [

    {
      nombre: 'Inicio',
      ruta: '/inicio',
      icono: 'inicio'
    },

    {
      nombre: 'Dashboard',
      ruta: '/dashboard',
      icono: 'dashboard'
    }

  ];

  // ==========================================
  // ABASTECIMIENTO
  // ==========================================

  readonly menuAbastecimiento: ItemMenu[] = [

    {
      nombre: 'Proveedores',
      ruta: '/proveedores',
      icono: 'proveedores'
    },

    {
      nombre: 'Compras',
      ruta: '/compras',
      icono: 'compras'
    },

    {
      nombre: 'Inventario de materias primas',
      ruta: '/inventario-mp',
      icono: 'inventario-mp'
    }

  ];

  // ==========================================
  // FABRICACIÓN
  // ==========================================

  readonly menuFabricacion: ItemMenu[] = [

    {
      nombre: 'Productos y recetas',
      ruta: '/productos-recetas',
      icono: 'productos'
    },

    {
      nombre: 'Producción',
      ruta: '/produccion',
      icono: 'produccion'
    },

    {
      nombre: 'Calidad y empaquetado',
      ruta: '/calidad',
      icono: 'calidad'
    },

    {
      nombre: 'Inventario terminado',
      ruta: '/inventario-pt',
      icono: 'inventario-pt'
    }

  ];

  // ==========================================
  // COMERCIAL
  // ==========================================

  readonly menuComercial: ItemMenu[] = [

    {
      nombre: 'Catálogo',
      ruta: '/catalogo',
      icono: 'catalogo'
    },

    {
      nombre: 'Ventas y pedidos',
      ruta: '/pedidos',
      icono: 'pedidos'
    },

    {
      nombre: 'Clientes',
      ruta: '/clientes',
      icono: 'clientes'
    }

  ];

  // ==========================================
  // FINANZAS
  // ==========================================

  readonly menuFinanzas: ItemMenu[] = [

    {
      nombre: 'Costos, precios y gastos',
      ruta: '/costos',
      icono: 'costos'
    }

  ];

  // ==========================================
  // AGRUPACIÓN DEL MENÚ
  // ==========================================

  readonly gruposMenu: GrupoMenu[] = [

    {
      titulo: 'General',
      items: this.menuGeneral
    },

    {
      titulo: 'Abastecimiento',
      items: this.menuAbastecimiento
    },

    {
      titulo: 'Fabricación',
      items: this.menuFabricacion
    },

    {
      titulo: 'Comercial',
      items: this.menuComercial
    },

    {
      titulo: 'Finanzas',
      items: this.menuFinanzas
    }

  ];

  // ==========================================
  // TODOS LOS MÓDULOS ADMINISTRATIVOS
  // ==========================================

  readonly todosLosModulos: ItemMenu[] =
    this.gruposMenu.flatMap(
      grupo => grupo.items
    );

  // ==========================================
  // INICIALIZACIÓN
  // ==========================================

  ngOnInit(): void {

    this.rutaActual = this.limpiarRuta(
      this.router.url
    );

    this.recuperarPreferenciaMenu();

    this.router.events
      .pipe(

        filter(
          (evento): evento is NavigationEnd =>
            evento instanceof NavigationEnd
        ),

        takeUntil(this.destruir$)

      )
      .subscribe(evento => {

        this.rutaActual = this.limpiarRuta(
          evento.urlAfterRedirects
        );

        this.cerrarMenuMovil();

        this.errorCerrarSesion = '';

      });

  }

  // ==========================================
  // LIMPIAR RUTA
  // ==========================================

  private limpiarRuta(url: string): string {

    const ruta = url
      .split('?')[0]
      .split('#')[0]
      .replace(/\/+$/, '');

    return ruta || '/';

  }

  // ==========================================
  // IDENTIFICAR ÁREA ADMINISTRATIVA
  // ==========================================

  get esAdministracion(): boolean {

    return this.todosLosModulos.some(
      modulo =>

        this.rutaActual === modulo.ruta ||

        this.rutaActual.startsWith(
          modulo.ruta + '/'
        )
    );

  }

  // ==========================================
  // IDENTIFICAR MÓDULO ACTUAL
  // ==========================================

  get moduloActual(): string {

    const modulo = this.todosLosModulos.find(
      item =>

        this.rutaActual === item.ruta ||

        this.rutaActual.startsWith(
          item.ruta + '/'
        )
    );

    if (modulo?.ruta === '/inicio') {

      return 'Centro de operaciones';

    }

    return modulo?.nombre || 'Administración';

  }

  // ==========================================
  // IDENTIFICAR GRUPO ACTUAL
  // ==========================================

  get grupoActual(): string {

    const grupo = this.gruposMenu.find(
      grupo => grupo.items.some(
        item =>

          this.rutaActual === item.ruta ||

          this.rutaActual.startsWith(
            item.ruta + '/'
          )
      )
    );

    return grupo?.titulo || 'General';

  }

  // ==========================================
  // CONTRAER O EXPANDIR MENÚ
  // ==========================================

  alternarMenu(): void {

    this.menuContraido = !this.menuContraido;

    this.guardarPreferenciaMenu();

  }

  // ==========================================
  // ABRIR MENÚ MÓVIL
  // ==========================================

  abrirMenuMovil(): void {

    this.menuMovilAbierto = true;

  }

  // ==========================================
  // CERRAR MENÚ MÓVIL
  // ==========================================

  cerrarMenuMovil(): void {

    this.menuMovilAbierto = false;

  }

  // ==========================================
  // CERRAR MENÚ CON ESCAPE
  // ==========================================

  @HostListener('document:keydown.escape')
  cerrarConEscape(): void {

    if (this.menuMovilAbierto) {

      this.cerrarMenuMovil();

    }

  }

  // ==========================================
  // CONTROL DEL TAMAÑO DE PANTALLA
  // ==========================================

  @HostListener('window:resize')
  controlarPantalla(): void {

    if (
      typeof window !== 'undefined' &&
      window.innerWidth >= 1024
    ) {

      this.cerrarMenuMovil();

    }

  }

  // ==========================================
  // GUARDAR PREFERENCIA DEL MENÚ
  // ==========================================

  private guardarPreferenciaMenu(): void {

    try {

      localStorage.setItem(
        'lume_menu_contraido',
        String(this.menuContraido)
      );

    } catch {

      // La navegación continúa aunque
      // el almacenamiento no esté disponible.

    }

  }

  // ==========================================
  // RECUPERAR PREFERENCIA DEL MENÚ
  // ==========================================

  private recuperarPreferenciaMenu(): void {

    try {

      this.menuContraido =
        localStorage.getItem(
          'lume_menu_contraido'
        ) === 'true';

    } catch {

      this.menuContraido = false;

    }

  }

  // ==========================================
  // CERRAR SESIÓN
  // ==========================================

  cerrarSesion(): void {

    if (this.cerrandoSesion) {

      return;

    }

    this.cerrandoSesion = true;

    this.errorCerrarSesion = '';

    this.auth.cerrarSesion()
      .pipe(

        takeUntil(this.destruir$),

        finalize(() => {

          this.cerrandoSesion = false;

        })

      )
      .subscribe({

        next: respuesta => {

          if (respuesta?.exito === false) {

            this.errorCerrarSesion =
              respuesta.mensaje ||
              'No fue posible cerrar sesión.';

            return;

          }

          this.cerrarMenuMovil();

          this.router.navigateByUrl(
            '/login',
            {
              replaceUrl: true
            }
          );

        },

        error: () => {

          this.errorCerrarSesion =
            'No fue posible cerrar sesión. ' +
            'Intenta nuevamente.';

        }

      });

  }

  // ==========================================
  // LIMPIAR SUSCRIPCIONES
  // ==========================================

  ngOnDestroy(): void {

    this.destruir$.next();

    this.destruir$.complete();

  }

}
