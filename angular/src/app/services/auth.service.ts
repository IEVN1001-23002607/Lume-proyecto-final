import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, switchMap } from 'rxjs';

export interface UsuarioSesion {
  id: number;
  nombre: string;
  correo: string;
  rol_id: number;
  rol: string;
}

export interface RespuestaSesion {
  exito: boolean;
  mensaje?: string;
  usuario?: UsuarioSesion;
}

export interface RespuestaCsrf {
  exito: boolean;
  csrf_token: string;
}

export interface RespuestaLogout {
  exito: boolean;
  mensaje: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {

  private http = inject(HttpClient);

  obtenerCsrf(): Observable<RespuestaCsrf> {
    return this.http.get<RespuestaCsrf>(
      '/api/auth/csrf',
      { withCredentials: true }
    );
  }

  iniciarSesion(
    correo: string,
    password: string
  ): Observable<RespuestaSesion> {

    return this.obtenerCsrf().pipe(
      switchMap(csrf => {

        if (!csrf.exito || !csrf.csrf_token) {
          throw new Error(
            'No se obtuvo el token de seguridad.'
          );
        }

        return this.http.post<RespuestaSesion>(
          '/api/auth/login',
          { correo, password },
          {
            withCredentials: true,
            headers: {
              'X-CSRF-Token': csrf.csrf_token
            }
          }
        );
      })
    );
  }

  consultarSesion(): Observable<RespuestaSesion> {
    return this.http.get<RespuestaSesion>(
      '/api/auth/sesion',
      { withCredentials: true }
    );
  }

  cerrarSesion(): Observable<RespuestaLogout> {

    return this.obtenerCsrf().pipe(
      switchMap(csrf => {

        if (!csrf.exito || !csrf.csrf_token) {
          throw new Error(
            'No se obtuvo el token de seguridad.'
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
      })
    );
  }
}