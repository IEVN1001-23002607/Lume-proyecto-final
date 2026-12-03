import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
export type ApiRespuesta=Record<string,unknown>;
@Injectable({providedIn:'root'})
export class LumeApiService {
 private http=inject(HttpClient);private api=environment.apiUrl;
 get(path:string):Observable<ApiRespuesta>{return this.http.get<ApiRespuesta>(`${this.api}/${path}`)}
 post(path:string,data:unknown):Observable<ApiRespuesta>{return this.http.post<ApiRespuesta>(`${this.api}/${path}`,data)}
 put(path:string,data:unknown):Observable<ApiRespuesta>{return this.http.put<ApiRespuesta>(`${this.api}/${path}`,data)}
 patch(path:string,data:unknown):Observable<ApiRespuesta>{return this.http.patch<ApiRespuesta>(`${this.api}/${path}`,data)}
 delete(path:string):Observable<ApiRespuesta>{return this.http.delete<ApiRespuesta>(`${this.api}/${path}`)}
 rows(r:ApiRespuesta):Record<string,unknown>[] {for(const k of ['registros','proveedores','compras','materiales','productos','clientes','pedidos','datos','resultados']){const x=r[k];if(Array.isArray(x))return x as Record<string,unknown>[];}return []}
 error(e:HttpErrorResponse):string{const d=e.error as Record<string,unknown>|null;return typeof d?.['mensaje']==='string'?d['mensaje'] as string:`Error HTTP ${e.status||0}. Revisa Flask, CORS y la URL del endpoint.`}
}
