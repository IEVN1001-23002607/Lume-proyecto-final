
import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';

export const routes: Routes = [

  {
    path: '',
    redirectTo: 'tienda',
    pathMatch: 'full'
  },

  // LOGIN ÚNICO

  {
    path: 'login',
    loadComponent: () =>
      import('./pages/cliente-login/cliente-login')
        .then(m => m.ClienteLogin)
  },

  {
    path: 'cliente/login',
    redirectTo: 'login',
    pathMatch: 'full'
  },

  // REGISTRO

  {
    path: 'cliente/registro',
    loadComponent: () =>
      import('./pages/cliente-registro/cliente-registro')
        .then(m => m.ClienteRegistro)
  },

  // TIENDA

  {
    path: 'tienda',
    loadComponent: () =>
      import('./pages/tienda/tienda')
        .then(m => m.TiendaComponent)
  },

  // CARRITO

  {
    path: 'carrito',
    loadComponent: () =>
      import('./pages/carrito/carrito')
        .then(m => m.CarritoComponent)
  },

  // MIS PEDIDOS

  {
    path: 'cliente/mis-pedidos',
    canActivate: [authGuard],
    data: { roles: [4] },
    loadComponent: () =>
      import('./pages/cliente-pedidos/cliente-pedidos')
        .then(m => m.ClientePedidos)
  },

  // CENTRO DE OPERACIONES

  {
    path: 'inicio',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/inicio/inicio')
        .then(m => m.Inicio)
  },

  // MÓDULO 12 - DASHBOARD

  {
    path: 'dashboard',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/dashboard/dashboard')
        .then(m => m.Dashboard)
  },

  // MÓDULO 1 - PROVEEDORES

  {
    path: 'proveedores',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/proveedores/proveedores')
        .then(m => m.Proveedores)
  },

  // MÓDULO 2 - COMPRAS

  {
    path: 'compras',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/compras/compras')
        .then(m => m.Compras)
  },

  // MÓDULO 3 - INVENTARIO MP

  {
    path: 'inventario-mp',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/inventario-mp/inventario-mp')
        .then(m => m.InventarioMp)
  },

  // MÓDULO 4 - PRODUCTOS Y RECETAS

  {
    path: 'productos-recetas',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/productos-recetas/productos-recetas')
        .then(m => m.ProductosRecetas)
  },

  // MÓDULO 5 - PRODUCCIÓN

  {
    path: 'produccion',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/produccion/produccion')
        .then(m => m.Produccion)
  },

  // MÓDULO 6 - CALIDAD

  {
    path: 'calidad',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/calidad/calidad')
        .then(m => m.Calidad)
  },

  // MÓDULO 7 - INVENTARIO TERMINADO

  {
    path: 'inventario-pt',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/inventario-pt/inventario-pt')
        .then(m => m.InventarioPt)
  },

  // MÓDULO 8 - COSTOS

  {
    path: 'costos',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/costos/costos')
        .then(m => m.Costos)
  },

  // MÓDULO 9 - CATÁLOGO

  {
    path: 'catalogo',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/catalogo/catalogo')
        .then(m => m.Catalogo)
  },

  // MÓDULO 10 - VENTAS Y PEDIDOS

  {
    path: 'pedidos',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/pedidos/pedidos')
        .then(m => m.Pedidos)
  },

  // MÓDULO 11 - CLIENTES

  {
    path: 'clientes',
    canActivate: [authGuard],
    data: { roles: [1] },
    loadComponent: () =>
      import('./modulos/clientes/clientes')
        .then(m => m.Clientes)
  },

  // RUTA NO ENCONTRADA

  {
    path: '**',
    redirectTo: 'tienda'
  }

];
