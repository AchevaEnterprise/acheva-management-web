import { payloadInterceptor } from './core/security/payload.interceptor';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { PreloadAllModules, provideRouter, withComponentInputBinding, withPreloading } from '@angular/router';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { errorInterceptor } from './core/interceptors/error.interceptor';
import { liveInterceptor } from './core/interceptors/live.interceptor';
import { routes } from './app.routes';
import { BrandService } from './core/brand/brand.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideAnimationsAsync(),
    provideRouter(routes, withPreloading(PreloadAllModules), withComponentInputBinding()),
    provideHttpClient(
      withInterceptors([
        // First, so a save or a refresh counts once, after any renewed session.
        liveInterceptor,
        errorInterceptor,
        authInterceptor,
        payloadInterceptor,
      ]),
    ),
    // The address's brand (white-label §3) before the first page draws.
    provideAppInitializer(() => inject(BrandService).load()),
  ],
};
