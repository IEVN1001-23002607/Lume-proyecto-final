
import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import {
  Router,
  RouterLink,
  ActivatedRoute
} from '@angular/router';

import { HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs';

import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-cliente-login',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink
  ],
  templateUrl: './cliente-login.html'
})
export class ClienteLogin {

  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  correo = '';
  password = '';

  mostrarPassword = false;
  cargando = false;
  error = '';

  get retornoRegistro(): string {

    return this.route.snapshot.queryParamMap
      .get('returnUrl') === '/carrito'
        ? '/carrito'
        : '/tienda';

  }

  iniciarSesion(): void {

    if (this.cargando) return;

    this.error = '';

    const correo = this.correo.trim().toLowerCase();

    if (!correo || !this.password) {

      this.error =
        'Ingresa tu correo y contraseña.';

      return;

    }

    this.cargando = true;

    this.auth.iniciarSesion(
      correo,
      this.password
    )
    .pipe(

      finalize(() => {
        this.cargando = false;
      })

    )
    .subscribe({

      next: respuesta => {

        if (!respuesta.exito || !respuesta.usuario) {

          this.error =
            respuesta.mensaje ||
            'No se pudo iniciar sesión.';

          return;

        }

        this.password = '';

        const rol = Number(
          respuesta.usuario.rol_id
        );

        // ADMINISTRADOR

        if (rol === 1) {

          this.router.navigateByUrl('/inicio');

          return;

        }

        // CLIENTE

        if (rol === 4) {

          const retorno =
            this.route.snapshot.queryParamMap
              .get('returnUrl');

          const permitidas = [
            '/tienda',
            '/carrito',
            '/cliente/mis-pedidos'
          ];

          const destino =
            retorno && permitidas.includes(retorno)
              ? retorno
              : '/tienda';

          this.router.navigateByUrl(destino);

          return;

        }

        this.error =
          'Esta cuenta no tiene un rol permitido.';

      },

      error: (error: unknown) => {

        if (error instanceof HttpErrorResponse) {

          if (error.status === 0) {

            this.error =
              'No fue posible establecer conexión. ' +
              'Intenta nuevamente en unos momentos.';

          } else if (error.status === 500) {

            this.error =
              'No fue posible completar el inicio de sesión.';

          } else {

            this.error =
              error.error?.mensaje ||
              'No se pudo iniciar sesión.';

          }

        } else {

          this.error =
            'Ocurrió un problema al iniciar sesión.';

        }

      }

    });

  }

}
