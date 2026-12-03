import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import {
  Router,
  RouterLink,
  ActivatedRoute
} from '@angular/router';

import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

import {
  finalize,
  switchMap
} from 'rxjs';

import {
  AuthService
} from '../../services/auth.service';

interface RespuestaRegistro {
  exito: boolean;
  mensaje: string;
  idcliente?: number;
  usuario_id?: number;
}

@Component({
  selector: 'app-cliente-registro',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink
  ],
  templateUrl: './cliente-registro.html'
})
export class ClienteRegistro {

  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  nombre = '';
  apellidos = '';
  correo = '';
  telefono = '';

  password = '';
  confirmarPassword = '';

  mostrarPassword = false;
  cargando = false;

  error = '';
  mensaje = '';

  get retorno(): string {

    return this.route.snapshot.queryParamMap
      .get('returnUrl') === '/carrito'
        ? '/carrito'
        : '/tienda';

  }

  registrar(): void {

    if (this.cargando) return;

    this.error = '';
    this.mensaje = '';

    const nombre = this.nombre.trim();
    const apellidos = this.apellidos.trim();
    const correo = this.correo.trim().toLowerCase();
    const telefono = this.telefono.trim();

    if (
      !nombre ||
      !apellidos ||
      !correo ||
      !this.password ||
      !this.confirmarPassword
    ) {

      this.error =
        'Completa todos los campos obligatorios.';

      return;
    }

    if (`${nombre} ${apellidos}`.length > 150) {

      this.error =
        'El nombre completo es demasiado largo.';

      return;
    }

    if (
      correo.length > 150 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)
    ) {

      this.error =
        'Ingresa un correo electrónico válido.';

      return;
    }

    if (telefono.length > 30) {

      this.error =
        'El teléfono es demasiado largo.';

      return;
    }

    if (this.password.length < 8) {

      this.error =
        'La contraseña debe tener al menos 8 caracteres.';

      return;
    }

    if (this.password !== this.confirmarPassword) {

      this.error =
        'Las contraseñas no coinciden.';

      return;
    }

    this.cargando = true;

    this.auth.obtenerCsrf().pipe(

      switchMap(csrf => {

        if (!csrf.exito || !csrf.csrf_token) {

          throw new Error(
            'No se obtuvo el token de seguridad.'
          );

        }

        return this.http.post<RespuestaRegistro>(
          '/api/clientes',
          {
            nombre,
            apellidos,
            correo,
            telefono,
            password: this.password
          },
          {
            withCredentials: true,
            headers: {
              'X-CSRF-Token': csrf.csrf_token
            }
          }
        );

      }),

      finalize(() => {
        this.cargando = false;
      })

    ).subscribe({

      next: respuesta => {

        if (!respuesta.exito) {

          this.error =
            respuesta.mensaje ||
            'No se pudo crear la cuenta.';

          return;
        }

        this.password = '';
        this.confirmarPassword = '';

        this.router.navigate(
          ['/login'],
          {
            queryParams: {
              returnUrl: this.retorno
            }
          }
        );

      },

      error: (error: unknown) => {

        if (error instanceof HttpErrorResponse) {

          if (error.status === 0) {

            this.error =
              'No se pudo conectar con Flask.';

          } else if (error.status === 409) {

            this.error =
              'Este correo ya está registrado.';

          } else {

            this.error =
              error.error?.mensaje ||
              'No se pudo crear la cuenta.';

          }

        } else {

          this.error =
            error instanceof Error
              ? error.message
              : 'Ocurrió un error inesperado.';

        }

      }

    });
  }
}