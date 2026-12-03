import { Injectable } from '@angular/core';

export type CategoriaProducto =
  | 'Florales'
  | 'Cítricas'
  | 'Amaderadas'
  | 'Dulces'
  | 'Frescas';

export interface Producto {
  id: number;
  nombre: string;
  categoria: CategoriaProducto;
  aroma: string;
  peso: string;
  precio: number;
  descripcion: string;
  imagen: string;
  stockDisponible: number;
}

export interface CartItem {
  producto: Producto;
  cantidad: number;
}

@Injectable({
  providedIn: 'root'
})
export class LumeDataService {

  private readonly claveCarrito = 'lume_carrito';

  productos: Producto[] = [];
  cart: CartItem[] = [];

  codigoPromo = '';
  codigoIngresado = '';
  descuentoAplicado = 0;

  constructor() {
    this.recuperarCarrito();
  }

  private guardarCarrito(): void {

    try {

      localStorage.setItem(
        this.claveCarrito,
        JSON.stringify(this.cart)
      );

    } catch (error) {

      console.error(
        'No se pudo guardar el carrito:',
        error
      );

    }
  }

  private recuperarCarrito(): void {

    try {

      const guardado = localStorage.getItem(
        this.claveCarrito
      );

      if (!guardado) return;

      const items = JSON.parse(guardado);

      if (!Array.isArray(items)) return;

      this.cart = items.filter(
        (item: CartItem) =>
          item &&
          item.producto &&
          Number.isInteger(item.producto.id) &&
          item.producto.id > 0 &&
          Number.isFinite(item.producto.precio) &&
          item.producto.precio > 0 &&
          Number.isInteger(item.cantidad) &&
          item.cantidad > 0 &&
          Number.isInteger(item.producto.stockDisponible) &&
          item.cantidad <= item.producto.stockDisponible
      );

    } catch {

      this.cart = [];

    }
  }

  get cartCount(): number {

    return this.cart.reduce(
      (total, item) => total + item.cantidad,
      0
    );

  }

  get subtotalCart(): number {

    return this.cart.reduce(
      (total, item) =>
        total + item.producto.precio * item.cantidad,
      0
    );

  }

  get descuentoCart(): number {

    return this.subtotalCart * this.descuentoAplicado;

  }

  get totalCart(): number {

    return Math.max(
      0,
      this.subtotalCart - this.descuentoCart
    );

  }

  addToCart(producto: Producto): boolean {

    if (
      !Number.isInteger(producto.id) ||
      producto.id <= 0 ||
      !Number.isFinite(producto.precio) ||
      producto.precio <= 0 ||
      !Number.isInteger(producto.stockDisponible) ||
      producto.stockDisponible <= 0
    ) {
      return false;
    }

    const existente = this.cart.find(
      item => item.producto.id === producto.id
    );

    if (existente) {

      existente.producto = producto;

      if (existente.cantidad >= producto.stockDisponible) {
        return false;
      }

      existente.cantidad++;

    } else {

      this.cart.push({
        producto,
        cantidad: 1
      });

    }

    this.guardarCarrito();

    return true;
  }

  updateQuantity(
    idProducto: number,
    cambio: number
  ): void {

    if (!Number.isInteger(cambio)) return;

    const item = this.cart.find(
      elemento => elemento.producto.id === idProducto
    );

    if (!item) return;

    const nuevaCantidad = item.cantidad + cambio;

    if (nuevaCantidad <= 0) {

      this.removeFromCart(idProducto);

      return;
    }

    if (
      nuevaCantidad > item.producto.stockDisponible
    ) {
      return;
    }

    item.cantidad = nuevaCantidad;

    this.guardarCarrito();

  }

  removeFromCart(idProducto: number): void {

    this.cart = this.cart.filter(
      item => item.producto.id !== idProducto
    );

    this.guardarCarrito();

  }

  vaciarCarrito(): void {

    this.cart = [];
    this.descuentoAplicado = 0;
    this.codigoIngresado = '';
    this.codigoPromo = '';

    this.guardarCarrito();

  }

  actualizarCatalogo(productos: Producto[]): void {

    this.productos = productos;

    this.cart = this.cart.map(
      (item): CartItem | null => {

        const actualizado = productos.find(
          producto => producto.id === item.producto.id
        );

        if (
          !actualizado ||
          actualizado.stockDisponible <= 0
        ) {
          return null;
        }

        return {
          producto: actualizado,
          cantidad: Math.min(
            item.cantidad,
            actualizado.stockDisponible
          )
        };

      }
    ).filter(
      (item): item is CartItem => item !== null
    );

    this.guardarCarrito();

  }

  applyCoupon(codigo: string): boolean {

    this.codigoIngresado = codigo.trim();
    this.descuentoAplicado = 0;

    return false;

  }

}