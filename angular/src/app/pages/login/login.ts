
import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import {
  HttpClient,
  HttpErrorResponse
} from '@angular/common/http';

import {
  Router,
  RouterLink
} from '@angular/router';

import {
  finalize,
  switchMap,
  throwError
} from 'rxjs';


interface RespuestaCsrf {
  exito: boolean;
  csrf_token: string;
}

interface RespuestaLogin {
  exito: boolean;
  mensaje: string;
  usuario?: {
    id: number;
    nombre: string;
    correo: string;
    rol_id: number;
    rol: string;
  };
}


@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink
  ],
  templateUrl: './login.html'
})
export class LoginComponent {

  correo = '';
  password = '';

  mostrarPassword = false;
  cargando = false;
  error = '';

  constructor(
    private http: HttpClient,
    private router: Router
  ) {}


  iniciarSesion(): void {

    if (this.cargando) {
      return;
    }

    this.error = '';

    const correo = this.correo.trim().toLowerCase();
    const password = this.password;

    if (!correo || !password) {
      this.error = 'Ingresa tu correo y contraseña.';
      return;
    }

    this.cargando = true;

    this.http.get<RespuestaCsrf>(
      '/api/auth/csrf'
    ).pipe(

      switchMap((respuesta) => {

        if (
          !respuesta.exito ||
          !respuesta.csrf_token
        ) {
          return throwError(() =>
            new Error(
              'Flask no devolvió un token CSRF válido.'
            )
          );
        }

        return this.http.post<RespuestaLogin>(
          '/api/auth/login',
          {
            correo,
            password
          },
          {
            headers: {
              'X-CSRF-Token': respuesta.csrf_token
            }
          }
        );
      }),

      finalize(() => {
        this.cargando = false;
      })

    ).subscribe({

      next: (respuesta) => {

        if (!respuesta.exito || !respuesta.usuario) {
          this.error =
            respuesta.mensaje ||
            'No se pudo iniciar sesión.';
          return;
        }

        const rol = respuesta.usuario.rol_id;

        this.password = '';

        if ([1, 2, 3].includes(rol)) {

          this.router.navigateByUrl('/dashboard');

        } else if (rol === 4) {

          this.router.navigateByUrl('/tienda');

        } else {

          this.error =
            'Tu cuenta no tiene un rol válido.';
        }
      },

      error: (error: unknown) => {

        console.error(
          'Error al iniciar sesión:',
          error
        );

        if (!(error instanceof HttpErrorResponse)) {
          this.error =
            error instanceof Error
              ? error.message
              : 'Error inesperado de autenticación.';
          return;
        }

        if (error.status === 0) {

          this.error =
            'No se pudo conectar con Flask. ' +
            'Verifica que esté encendido.';

        } else if (error.status === 400) {

          this.error =
            error.error?.mensaje ||
            'Revisa los datos ingresados.';

        } else if (error.status === 401) {

          this.error =
            'Correo o contraseña incorrectos.';

        } else if (error.status === 403) {

          this.error =
            error.error?.mensaje ||
            'No tienes permiso para acceder.';

        } else if (error.status === 404) {

          this.error =
            'No se encontró la ruta de autenticación.';

        } else if (error.status === 500) {

          this.error =
            'Flask presentó un error interno. ' +
            'Revisa la terminal del servidor.';

        } else {

          this.error =
            error.error?.mensaje ||
            'No se pudo iniciar sesión.';
        }
      }
    });
  }
}
