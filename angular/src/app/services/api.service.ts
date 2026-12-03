
import { Injectable, inject } from '@angular/core';
import { switchMap } from 'rxjs';
import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders,
} from '@angular/common/http';

import { Observable } from 'rxjs';

export type ApiRespuesta = Record<string, any>;

@Injectable({
  providedIn: 'root'
})
export class Api {

  private readonly http = inject(HttpClient);

  // Utilizamos el proxy de Angular.
  // Todas las solicitudes pasan por /api.
  private readonly baseUrl = '/api';

  // ==========================================
  // CONSTRUIR URL
  // ==========================================

  private url(ruta: string): string {

    const rutaLimpia = ruta
      .trim()
      .replace(/^\/+/, '');

    // Evita duplicar /api
    const rutaFinal = rutaLimpia.startsWith('api/')
      ? rutaLimpia.substring(4)
      : rutaLimpia;

    return `${this.baseUrl}/${rutaFinal}`;
  }

  // ==========================================
  // GET - CONSULTAR
  // ==========================================

  get(ruta: string): Observable<ApiRespuesta> {

    return this.http.get<ApiRespuesta>(
      this.url(ruta),
      {
        withCredentials: true
      }
    );
  }

  // ==========================================
  // POST - REGISTRAR
  // ==========================================

  post(
    ruta: string,
    datos: unknown
  ): Observable<ApiRespuesta> {

    return this.http.post<ApiRespuesta>(
      this.url(ruta),
      datos,
      {
        withCredentials: true
      }
    );
  }

  // ==========================================
  // PUT - ACTUALIZAR
  // ==========================================

  put(
    ruta: string,
    datos: unknown
  ): Observable<ApiRespuesta> {

    return this.http.put<ApiRespuesta>(
      this.url(ruta),
      datos,
      {
        withCredentials: true
      }
    );
  }

  // ==========================================
  // PATCH - MODIFICAR
  // ==========================================

  
patch(
  ruta: string,
  datos: unknown
): Observable<ApiRespuesta> {

  return this.http.get<{
    exito: boolean;
    csrf_token: string;
  }>(
    this.url('auth/csrf'),
    {
      withCredentials: true
    }
  ).pipe(

    switchMap(respuesta => {

      const headers = new HttpHeaders({
        'X-CSRF-Token': respuesta.csrf_token
      });

      return this.http.patch<ApiRespuesta>(
        this.url(ruta),
        datos,
        {
          headers,
          withCredentials: true
        }
      );
    })
  );
}

  // ==========================================
  // DELETE - ELIMINAR
  // ==========================================

  delete(ruta: string): Observable<ApiRespuesta> {

    return this.http.delete<ApiRespuesta>(
      this.url(ruta),
      {
        withCredentials: true
      }
    );
  }

  // ==========================================
  // OBTENER LISTAS
  // ==========================================

  obtenerLista<T>(
    respuesta: ApiRespuesta,
    clave: string
  ): T[] {

    const datos = respuesta[clave];

    return Array.isArray(datos)
      ? datos as T[]
      : [];
  }

  // ==========================================
  // MANEJO DE ERRORES
  // ==========================================

  obtenerError(error: unknown): string {

    if (error instanceof HttpErrorResponse) {

      const respuesta = error.error;

      if (
        respuesta &&
        typeof respuesta === 'object' &&
        typeof respuesta.mensaje === 'string'
      ) {
        return respuesta.mensaje;
      }

      if (error.status === 0) {
        return 'No se pudo conectar con Flask. Verifica que el servidor esté encendido.';
      }

      if (error.status === 400) {
        return 'Los datos enviados no son válidos.';
      }

      if (error.status === 401) {
        return 'Tu sesión no está activa. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permisos para realizar esta operación.';
      }

      if (error.status === 404) {
        return 'La ruta solicitada no existe en Flask.';
      }

      if (error.status === 405) {
        return 'Operación no permitida en esta ruta.';
      }

      if (error.status === 409) {
        return 'Existe un conflicto con los datos registrados.';
      }

      if (error.status === 500) {
        return 'Ocurrió un error interno en Flask.';
      }

      return `Error HTTP ${error.status}`;
    }

    return 'Ocurrió un error inesperado.';
  }
}
