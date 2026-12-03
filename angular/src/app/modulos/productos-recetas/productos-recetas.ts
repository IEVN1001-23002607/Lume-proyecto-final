import { Component, OnInit, inject } from '@angular/core';

import { CommonModule } from '@angular/common';

import { FormsModule } from '@angular/forms';

import { HttpClient, HttpErrorResponse } from '@angular/common/http';

import { forkJoin, finalize, switchMap, of } from 'rxjs';

interface Producto {

  id: number;

  idproducto?: number;

  nombre: string;

  aroma: string;

  categoria_aroma: string;

  presentacion: string;

  descripcion: string;

  imagen_url: string | null;

  precio_venta: number | string;

  tiempo_quemado: string;

  destacado: number;

  estado: string;

}

interface Receta {

  id: number;

  idreceta?: number;

  producto?: string;

  producto_id?: number;

  version: number;

  descripcion: string;

  activa: number;

  total_ingredientes?: number;

  costo_materiales_estimado?: number | string | null;

}

interface Material {

  idmaterial: number;

  id?: number;

  nombre: string;

  unidad_base?: string;

}

interface Ingrediente {

  material_id: number | null;

  cantidad_por_vela: number | null;

  unidad: string;

}

interface IngredienteDetalle {

  iddetalle: number;

  material_id: number;

  material: string;

  categoria: string;

  cantidad_por_vela: number | string;

  unidad: string;

  unidad_base: string;

  costo_unitario: number | string | null;

  subtotal: number | string | null;

}

interface RespuestaDetalleReceta {

  exito: boolean;

  receta: Receta;

  ingredientes: IngredienteDetalle[];

  mensaje?: string;

}

interface RespuestaApi {

  exito?: boolean;

  mensaje?: string;

  error?: string;

  productos?: Producto[];

  recetas?: Receta[];

  materiales?: Material[];

  csrf_token?: string;

}

type Pestana = 'productos' | 'recetas';

type Operacion =

  | 'nueva'

  | 'crearReceta'

  | 'ingredientes'

  | 'activarReceta'

  | 'publicar';

type Modal =

  | Operacion

  | 'producto'

  | 'receta'

  | 'eliminarProducto'

  | 'eliminarReceta'

  | 'detalleProducto'

  | 'detalleReceta'

  | null;

@Component({

  selector: 'app-productos-recetas',

  standalone: true,

  imports: [CommonModule, FormsModule],

  templateUrl: './productos-recetas.html'

})

export class ProductosRecetas implements OnInit {

  private readonly http = inject(HttpClient);

  private readonly api =

    'http\://127.0.0.1:5000/api/productos-recetas';

  private readonly base =

    'http\://127.0.0.1:5000/api';

  archivoImagen: File | null = null;
  vistaPrevia = '';

  seleccionarImagen(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.limpiarImagen();
    const archivo = input.files?.[0];
    if (!archivo) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type) || archivo.size > 5 * 1024 * 1024) {
      this.errorModal = 'Selecciona una imagen JPG, PNG o WEBP de máximo 5 MB.';
      input.value = '';
      return;
    }
    this.errorModal = '';
    this.archivoImagen = archivo;
    this.vistaPrevia = URL.createObjectURL(archivo);
  }

  private limpiarImagen(): void {
    if (this.vistaPrevia) URL.revokeObjectURL(this.vistaPrevia);
    this.vistaPrevia = '';
    this.archivoImagen = null;
  }

  private datosProducto(datos: object): FormData {
    const form = new FormData();
    form.append('datos', JSON.stringify(datos));
    if (this.archivoImagen) form.append('imagen', this.archivoImagen);
    return form;
  }

  private csrf = '';

  productos: Producto[] = [];

  recetas: Receta[] = [];

  materiales: Material[] = [];

  pestanaActiva: Pestana = 'productos';

  modalActivo: Modal = null;

  productoEditando: Producto | null = null;

  recetaEditando: Receta | null = null;

  productoEliminar: Producto | null = null;

  recetaEliminar: Receta | null = null;

  productoDetalle: Producto | null = null;

  recetaDetalle: Receta | null = null;

  ingredientesDetalle: IngredienteDetalle[] = [];

  cargandoDetalle = false;

  errorDetalle = '';

  private consultaDetalleId = 0;

  cargando = false;

  guardando = false;

  mensaje = '';

  error = '';

  errorModal = '';

  buscarProducto = '';

  buscarReceta = '';

  filtroEstado = 'Todos';

  paginaProductos = 1;

  paginaRecetas = 1;

  limiteProductos = 10;

  limiteRecetas = 10;

  readonly limites = [5, 10, 20, 50];

  readonly categoriasAroma = [

    'Florales',

    'Cítricas',

    'Amaderadas',

    'Dulces',

    'Frescas'

  ];

  readonly unidades = ['g', 'kg', 'ml', 'L', 'pza'];

  nuevoProducto = this.productoVacio();

  nuevaReceta = {

    producto_id: null as number | null,

    version: 1,

    descripcion: ''

  };

  recetaSeleccionada: number | null = null;

  productoSeleccionado: number | null = null;

  ingredientes: Ingrediente[] = [

    this.ingredienteVacio()

  ];

  private readonly opciones = {

    withCredentials: true

  };

  ngOnInit(): void {

    this.actualizarListados();

    this.cargarMateriales();

  }

  private productoVacio() {

    return {

      nombre: '',

      aroma: '',

      presentacion: '',

      descripcion: '',

      precio_venta: null as number | null,

      tiempo_quemado: '',

      imagen_url: ''

    };

  }

  private ingredienteVacio(): Ingrediente {

    return {

      material_id: null,

      cantidad_por_vela: null,

      unidad: 'g'

    };

  }

  private obtenerCsrf() {

    if (this.csrf) {

      return of(this.csrf);

    }

    return this.http.get<{ csrf_token?: string }>(

      `${this.base}/auth/csrf`,

      this.opciones

    ).pipe(

      switchMap(respuesta => {

        this.csrf = respuesta.csrf_token || '';

        return of(this.csrf);

      })

    );

  }

  private opcionesEscritura(token: string) {

    return {

      withCredentials: true,

      headers: {

        'X-CSRF-Token': token

      }

    };

  }

  // CONSULTAS

  actualizarListados(): void {

    if (this.cargando) return;

    this.cargando = true;

    this.error = '';

    forkJoin({

      productos: this.http.get<RespuestaApi>(

        `${this.api}/productos`,

        this.opciones

      ),

      recetas: this.http.get<RespuestaApi>(

        `${this.api}/recetas`,

        this.opciones

      )

    }).pipe(

      finalize(() => this.cargando = false)

    ).subscribe({

      next: respuesta => {

        this.productos = Array.isArray(

          respuesta.productos.productos

        ) ? respuesta.productos.productos : [];

        this.recetas = Array.isArray(

          respuesta.recetas.recetas

        ) ? respuesta.recetas.recetas : [];

        this.ajustarPaginas();

      },

      error: err => {

        this.error = this.obtenerMensajeError(err);

      }

    });

  }

  cargarMateriales(): void {

    this.http.get<RespuestaApi>(

      `${this.base}/inventario-mp/materiales`,

      this.opciones

    ).subscribe({

      next: respuesta => {

        this.materiales = Array.isArray(respuesta.materiales)

          ? respuesta.materiales

          : [];

      },

      error: err => {

        this.error = this.obtenerMensajeError(err);

      }

    });

  }

  cambiarPestana(pestana: Pestana): void {

    this.pestanaActiva = pestana;

    this.error = '';

  }

  // INDICADORES

  get totalProductos(): number {

    return this.productos.length;

  }

  get productosActivos(): number {

    return this.productos.filter(

      p => p.estado === 'Activo'

    ).length;

  }

  get productosBorrador(): number {

    return this.productos.filter(

      p => p.estado === 'Borrador'

    ).length;

  }

  get recetasActivas(): number {

    return this.recetas.filter(

      r => Number(r.activa) === 1

    ).length;

  }

  // FILTROS

  get productosFiltrados(): Producto[] {

    const texto = this.buscarProducto.trim().toLowerCase();

    return this.productos.filter(p => {

      const estadoCorrecto =

        this.filtroEstado === 'Todos' ||

        p.estado === this.filtroEstado;

      const textoCorrecto = [

        p.nombre,

        p.aroma,

        p.presentacion,

        p.estado,

        p.categoria_aroma

      ].some(valor =>

        String(valor ?? '').toLowerCase().includes(texto)

      );

      return estadoCorrecto && textoCorrecto;

    });

  }

  get recetasFiltradas(): Receta[] {

    const texto = this.buscarReceta.trim().toLowerCase();

    return this.recetas.filter(r =>

      [

        r.idreceta ?? r.id,

        r.producto,

        r.version,

        r.descripcion

      ].some(valor =>

        String(valor ?? '').toLowerCase().includes(texto)

      )

    );

  }

  // PAGINACIÓN

  get totalPaginasProductos(): number {

    return Math.max(

      1,

      Math.ceil(

        this.productosFiltrados.length / this.limiteProductos

      )

    );

  }

  get totalPaginasRecetas(): number {

    return Math.max(

      1,

      Math.ceil(

        this.recetasFiltradas.length / this.limiteRecetas

      )

    );

  }

  get paginaVisibleProductos(): number {

    return Math.min(

      this.paginaProductos,

      this.totalPaginasProductos

    );

  }

  get paginaVisibleRecetas(): number {

    return Math.min(

      this.paginaRecetas,

      this.totalPaginasRecetas

    );

  }

  get productosPaginados(): Producto[] {

    const inicio =

      (this.paginaVisibleProductos - 1) * this.limiteProductos;

    return this.productosFiltrados.slice(

      inicio,

      inicio + this.limiteProductos

    );

  }

  get recetasPaginadas(): Receta[] {

    const inicio =

      (this.paginaVisibleRecetas - 1) * this.limiteRecetas;

    return this.recetasFiltradas.slice(

      inicio,

      inicio + this.limiteRecetas

    );

  }

  get inicioProductos(): number {

    return this.productosFiltrados.length

      ? (this.paginaVisibleProductos - 1) *

          this.limiteProductos + 1

      : 0;

  }

  get finProductos(): number {

    return Math.min(

      this.paginaVisibleProductos * this.limiteProductos,

      this.productosFiltrados.length

    );

  }

  get inicioRecetas(): number {

    return this.recetasFiltradas.length

      ? (this.paginaVisibleRecetas - 1) *

          this.limiteRecetas + 1

      : 0;

  }

  get finRecetas(): number {

    return Math.min(

      this.paginaVisibleRecetas * this.limiteRecetas,

      this.recetasFiltradas.length

    );

  }

  cambiarBusquedaProductos(valor: string): void {

    this.buscarProducto = valor;

    this.paginaProductos = 1;

  }

  cambiarBusquedaRecetas(valor: string): void {

    this.buscarReceta = valor;

    this.paginaRecetas = 1;

  }

  cambiarLimiteProductos(valor: number): void {

    if (!this.limites.includes(valor)) return;

    this.limiteProductos = valor;

    this.paginaProductos = 1;

  }

  cambiarLimiteRecetas(valor: number): void {

    if (!this.limites.includes(valor)) return;

    this.limiteRecetas = valor;

    this.paginaRecetas = 1;

  }

  anteriorProductos(): void {

    this.paginaProductos = Math.max(

      1,

      this.paginaVisibleProductos - 1

    );

  }

  siguienteProductos(): void {

    this.paginaProductos = Math.min(

      this.totalPaginasProductos,

      this.paginaVisibleProductos + 1

    );

  }

  anteriorRecetas(): void {

    this.paginaRecetas = Math.max(

      1,

      this.paginaVisibleRecetas - 1

    );

  }

  siguienteRecetas(): void {

    this.paginaRecetas = Math.min(

      this.totalPaginasRecetas,

      this.paginaVisibleRecetas + 1

    );

  }

  private ajustarPaginas(): void {

    this.paginaProductos = this.paginaVisibleProductos;

    this.paginaRecetas = this.paginaVisibleRecetas;

  }

  // MODALES

  abrirOperacion(indice: number): void {
    if (this.guardando) return;
    this.limpiarImagen();

    const tipos: Operacion[] = [

      'nueva',

      'crearReceta',

      'ingredientes',

      'activarReceta',

      'publicar'

    ];

    this.modalActivo = tipos[indice] ?? null;

    this.errorModal = '';

    this.nuevoProducto = this.productoVacio();

    this.nuevaReceta = {

      producto_id: null,

      version: 1,

      descripcion: ''

    };

    this.recetaSeleccionada = null;

    this.productoSeleccionado = null;

    this.ingredientes = [this.ingredienteVacio()];

  }

  cerrarModal(): void {
    if (this.guardando) return;
    this.limpiarImagen();

    this.consultaDetalleId++;

    this.productoDetalle = null;

    this.recetaDetalle = null;

    this.ingredientesDetalle = [];

    this.cargandoDetalle = false;

    this.errorDetalle = '';

    this.modalActivo = null;

    this.productoEditando = null;

    this.recetaEditando = null;

    this.productoEliminar = null;

    this.recetaEliminar = null;

    this.errorModal = '';

  }

  agregarIngrediente(): void {

    this.ingredientes.push(this.ingredienteVacio());

  }

  quitarIngrediente(indice: number): void {

    if (this.ingredientes.length > 1) {

      this.ingredientes.splice(indice, 1);

    }

  }

  private ingredientesValidos(): boolean {

    return this.ingredientes.length > 0 &&

      this.ingredientes.every(i =>

        i.material_id != null &&

        i.cantidad_por_vela != null &&

        Number(i.cantidad_por_vela) > 0 &&

        !!i.unidad

      );

  }

  // OPERACIONES HTTP

  private ejecutar(

    metodo: 'POST' | 'PATCH' | 'DELETE',

    ruta: string,

    datos: object | null,

    mensaje: string

  ): void {

    if (this.guardando) return;

    this.guardando = true;

    this.errorModal = '';

    this.obtenerCsrf().pipe(

      switchMap(token => {

        const opciones = this.opcionesEscritura(token);

        if (metodo === 'DELETE') {

          return this.http.delete<RespuestaApi>(

            ruta,

            opciones

          );

        }

        if (metodo === 'PATCH') {

          return this.http.patch<RespuestaApi>(

            ruta,

            datos,

            opciones

          );

        }

        return this.http.post<RespuestaApi>(

          ruta,

          datos,

          opciones

        );

      }),

      finalize(() => this.guardando = false)

    ).subscribe({

      next: respuesta => {

        if (respuesta.exito === false) {

          this.errorModal =

            respuesta.mensaje ||

            respuesta.error ||

            'No se pudo completar la operación.';

          return;

        }

        this.limpiarImagen();
        this.modalActivo = null;

        this.productoEditando = null;

        this.recetaEditando = null;

        this.productoEliminar = null;

        this.recetaEliminar = null;

        this.mensaje = respuesta.mensaje || mensaje;

        this.actualizarListados();

      },

      error: err => {

        if (err.status === 403) {

          this.csrf = '';

        }

        this.errorModal = this.obtenerMensajeError(err);

      }

    });

  }

  // REGISTRAR PRODUCTO

  registrarProducto(): void {

    const p = this.nuevoProducto;

    if (

      !p.nombre.trim() ||

      !p.aroma.trim() ||

      !p.presentacion.trim() ||

      !p.descripcion.trim() ||

      p.precio_venta == null ||

      !Number.isFinite(Number(p.precio_venta)) ||

      Number(p.precio_venta) < 0

    ) {

      this.errorModal =

        'Completa los campos obligatorios con un precio válido.';

      return;

    }

    this.ejecutar(

      'POST',

      `${this.api}/productos`,

      this.datosProducto({

        ...p,

        nombre: p.nombre.trim(),

        aroma: p.aroma.trim(),

        presentacion: p.presentacion.trim(),

        descripcion: p.descripcion.trim(),

        precio_venta: Number(p.precio_venta),

        imagen_url: p.imagen_url || null

      }),

      'Producto registrado correctamente.'

    );

  }

  // CREAR RECETA

  crearReceta(): void {

    if (

      !this.nuevaReceta.producto_id ||

      !Number.isInteger(Number(this.nuevaReceta.version)) ||

      Number(this.nuevaReceta.version) < 1 ||

      !this.ingredientesValidos()

    ) {

      this.errorModal =

        'Selecciona el producto, una versión válida y al menos un ingrediente completo.';

      return;

    }

    this.ejecutar(

      'POST',

      `${this.api}/recetas`,

      {

        ...this.nuevaReceta,

        ingredientes: this.ingredientes.map(i => ({

          material_id: Number(i.material_id),

          cantidad_por_vela: Number(i.cantidad_por_vela),

          unidad: i.unidad

        }))

      },

      'Receta registrada correctamente.'

    );

  }

  // AGREGAR INGREDIENTES

  guardarIngredientes(): void {

    if (

      !this.recetaSeleccionada ||

      !this.ingredientesValidos()

    ) {

      this.errorModal =

        'Selecciona una receta y completa los ingredientes.';

      return;

    }

    this.ejecutar(

      'POST',

      `${this.api}/recetas/${this.recetaSeleccionada}/ingredientes`,

      {

        ingredientes: this.ingredientes.map(i => ({

          material_id: Number(i.material_id),

          cantidad_por_vela: Number(i.cantidad_por_vela),

          unidad: i.unidad

        }))

      },

      'Ingredientes agregados correctamente.'

    );

  }

  // ACTIVAR RECETA

  activarReceta(): void {

    if (!this.recetaSeleccionada) {

      this.errorModal = 'Selecciona una receta.';

      return;

    }

    this.ejecutar(

      'PATCH',

      `${this.api}/recetas/${this.recetaSeleccionada}/vigente`,

      {},

      'Receta activada correctamente.'

    );

  }

  // PUBLICAR PRODUCTO

  publicarProducto(): void {

    if (!this.productoSeleccionado) {

      this.errorModal = 'Selecciona un producto.';

      return;

    }

    this.ejecutar(

      'PATCH',

      `${this.api}/productos/${this.productoSeleccionado}/activar`,

      {},

      'Producto publicado correctamente.'

    );

  }

  // EDITAR PRODUCTO

  editarProducto(p: Producto): void {
    if (this.guardando) return;
    this.limpiarImagen();

    this.productoEditando = {

      ...p,

      categoria_aroma: p.categoria_aroma ?? '',

      tiempo_quemado: p.tiempo_quemado ?? '',

      imagen_url: p.imagen_url ?? null,

      destacado: Number(p.destacado ?? 0)

    };

    this.errorModal = '';

    this.modalActivo = 'producto';

  }

  guardarProducto(): void {

    const p = this.productoEditando;

    if (!p) return;

    const precio = Number(p.precio_venta);

    if (

      !p.nombre?.trim() ||

      !p.aroma?.trim() ||

      !p.presentacion?.trim() ||

      !p.descripcion?.trim() ||

      p.precio_venta == null || p.precio_venta === '' ||

      !Number.isFinite(precio) ||

      precio < 0

    ) {

      this.errorModal = 'Completa los campos obligatorios.';

      return;

    }

    const id = p.idproducto ?? p.id;

    this.ejecutar(

      'PATCH',

      `${this.api}/productos/${id}`,

      this.datosProducto({

        nombre: p.nombre.trim(),

        aroma: p.aroma.trim(),

        categoria_aroma: p.categoria_aroma ?? '',

        presentacion: p.presentacion.trim(),

        descripcion: p.descripcion.trim(),

        imagen_url: p.imagen_url || null,

        precio_venta: precio,

        tiempo_quemado: p.tiempo_quemado ?? '',

        destacado: Number(p.destacado ?? 0),

        estado: p.estado

      }),

      'Producto actualizado correctamente.'

    );

  }

  // EDITAR RECETA

  editarReceta(r: Receta): void {

    this.recetaEditando = {

      ...r,

      descripcion: r.descripcion ?? ''

    };

    this.errorModal = '';

    this.modalActivo = 'receta';

  }

  guardarReceta(): void {

    if (!this.recetaEditando) return;

    const id =

      this.recetaEditando.idreceta ??

      this.recetaEditando.id;

    this.ejecutar(

      'PATCH',

      `${this.api}/recetas/${id}`,

      {

        descripcion: this.recetaEditando.descripcion ?? ''

      },

      'Receta actualizada correctamente.'

    );

  }

  // ELIMINAR PRODUCTO

  eliminarProducto(p: Producto): void {

    this.productoEliminar = p;

    this.errorModal = '';

    this.modalActivo = 'eliminarProducto';

  }

  confirmarEliminarProducto(): void {

    if (!this.productoEliminar) return;

    const id =

      this.productoEliminar.idproducto ??

      this.productoEliminar.id;

    this.ejecutar(

      'DELETE',

      `${this.api}/productos/${id}`,

      null,

      'Producto eliminado correctamente.'

    );

  }

  // ELIMINAR RECETA

  eliminarReceta(r: Receta): void {

    this.recetaEliminar = r;

    this.errorModal = '';

    this.modalActivo = 'eliminarReceta';

  }

  confirmarEliminarReceta(): void {

    if (!this.recetaEliminar) return;

    const id =

      this.recetaEliminar.idreceta ??

      this.recetaEliminar.id;

    this.ejecutar(

      'DELETE',

      `${this.api}/recetas/${id}`,

      null,

      'Receta eliminada correctamente.'

    );

  }

  // DETALLES DE PRODUCTOS Y RECETAS

  verDetalleProducto(p: Producto): void {

    if (this.guardando) return;

    this.consultaDetalleId++;

    this.productoDetalle = { ...p };

    this.recetaDetalle = null;

    this.ingredientesDetalle = [];

    this.errorDetalle = '';

    this.cargandoDetalle = false;

    this.modalActivo = 'detalleProducto';

  }

  get recetasDelProducto(): Receta[] {

    if (!this.productoDetalle) return [];

    const id = this.productoDetalle.idproducto ?? this.productoDetalle.id;

    return this.recetas.filter(r => Number(r.producto_id) === Number(id));

  }

  verDetalleReceta(r: Receta): void {

    if (this.guardando) return;

    const id = r.idreceta ?? r.id;

    const consulta = ++this.consultaDetalleId;

    this.recetaDetalle = { ...r };

    this.ingredientesDetalle = [];

    this.errorDetalle = '';

    this.cargandoDetalle = true;

    this.modalActivo = 'detalleReceta';

    this.http.get<RespuestaDetalleReceta>(`${this.api}/recetas/${id}`, this.opciones)

      .pipe(finalize(() => {

        if (consulta === this.consultaDetalleId) this.cargandoDetalle = false;

      })).subscribe({

        next: respuesta => {

          if (consulta !== this.consultaDetalleId) return;

          if (!respuesta.exito || !respuesta.receta || !Array.isArray(respuesta.ingredientes)) {

            this.errorDetalle = respuesta.mensaje || 'No se pudo consultar la receta.';

            return;

          }

          this.recetaDetalle = respuesta.receta;

          this.ingredientesDetalle = respuesta.ingredientes;

        },

        error: err => {

          if (consulta === this.consultaDetalleId) this.errorDetalle = this.obtenerMensajeError(err);

        }

      });

  }

  regresarDetalleProducto(): void {

    if (this.productoDetalle) this.verDetalleProducto(this.productoDetalle);

  }

  // ERRORES

  obtenerImagen(producto: { imagen_url?: string | null }): string {

    const respaldo = '/imagenes/productos/lume.png';

    const imagen = producto.imagen_url?.trim();

    if (!imagen) return respaldo;

    if (/^https?:\/\//i.test(imagen)) return imagen;

    let ruta = imagen.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^public\//i, '');

    if (!ruta.includes('/')) ruta = 'imagenes/productos/' + ruta;

    return '/' + ruta;

  }

  imagenNoDisponible(event: Event): void {

    const imagen = event.target as HTMLImageElement;

    const respaldo = '/imagenes/productos/lume.png';

    if (imagen.getAttribute('src') !== respaldo) imagen.src = respaldo;

  }

  private obtenerMensajeError(

    err: HttpErrorResponse

  ): string {

    const servidor =

      err.error?.mensaje ||

      err.error?.error;

    if (err.status === 0) {

      return 'No se pudo conectar con Flask.';

    }

    if (err.status === 401) {

      return 'Tu sesión ha expirado.';

    }

    if (err.status === 403) {

      return servidor ||

        'No tienes permisos o falta el token CSRF.';

    }

    if (err.status === 404) {

      return servidor || 'No se encontró el registro.';

    }

    if (err.status === 405) {

      return servidor ||

        'El servidor no permite esta operación.';

    }

    if (err.status === 409) {

      return servidor ||

        'El registro está relacionado con otros datos.';

    }

    return servidor ||

      'No se pudo completar la operación.';

  }

}
