import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = (route, state) => {

  const auth = inject(AuthService);
  const router = inject(Router);

  const rolesPermitidos: number[] =
    route.data['roles'] ?? [];

  const login = router.createUrlTree(
    ['/login'],
    {
      queryParams: {
        returnUrl: state.url
      }
    }
  );

  return auth.consultarSesion().pipe(

    map(respuesta => {

      if (!respuesta.exito || !respuesta.usuario) {
        return login;
      }

      const rol = Number(respuesta.usuario.rol_id);

      if (rolesPermitidos.includes(rol)) {
        return true;
      }

      if (rol === 1) {
        return router.createUrlTree(['/dashboard']);
      }

      if (rol === 4) {
        return router.createUrlTree(['/tienda']);
      }

      return login;

    }),

    catchError(() => of(login))

  );
};