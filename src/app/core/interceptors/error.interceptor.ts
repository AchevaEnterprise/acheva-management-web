import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, NEVER, switchMap, throwError } from 'rxjs';
import { FeaturesService } from '../features/features.service';
import { openPageFeatures } from '../features/page-feature';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';

const NO_RETRY = [
  '/auth/management/login',
  '/auth/management/complete-profile',
  '/auth/management/refresh-token',
  '/auth/device-code/',
  '/auth/logout',
  '/auth/management/forgot-password',
  '/auth/management/reset-password',
];

/**
 * A 401 that ends the session for good (white-label §7): the university was
 * closed, or this office's part of Acheva switched off there. Renewing could
 * only be refused again, so the account is signed out and reads why.
 */
const FINAL_SESSION_CODES: ReadonlySet<string> = new Set(['UNIVERSITY_CLOSED', 'FEATURE_OFF']);
let lastFinalSignOut = 0;
let lastFeatureOff = 0;

const codeOf = (err: HttpErrorResponse): string | undefined =>
  (err.error as { code?: string } | null)?.code;
const messageOf = (err: HttpErrorResponse): string | undefined => {
  const message = (err.error as { message?: unknown } | null)?.message;
  return typeof message === 'string' ? message : undefined;
};

/**
 * A 401 means the access token lapsed or the account was switched off.
 * Renew once and retry; if renewal is refused, the session is over.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const toast = inject(ToastService);
  const router = inject(Router);
  const features = inject(FeaturesService);

  /** Signed out for good, once, with the API's reason. */
  const endSession = (err: HttpErrorResponse): void => {
    const now = Date.now();
    if (now - lastFinalSignOut < 5000) return;
    lastFinalSignOut = now;
    auth.signOut();
    toast.error(messageOf(err) ?? 'Your session has ended. Please sign in again.');
  };

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      // A feature the university switched off (white-label §7): the menu
      // learns at once. A page of that feature cannot work, so it is left
      // and the person reads why; an action they took says why too. A
      // refused READ from anywhere else stays quiet. The page being left
      // hears nothing more (NEVER), or its own "could not load" toast would
      // replace the reason; the reason goes up a task later, so it also
      // outlasts the failure toast of an action on a page that stays.
      if (err.status === 403 && codeOf(err) === 'FEATURE_OFF') {
        features.refresh().subscribe();
        const feature = (err.error as { feature?: string } | null)?.feature ?? '';
        const onItsPage = openPageFeatures(router).has(feature);
        const isRead = req.method === 'GET' || req.method === 'HEAD';
        const now = Date.now();
        if ((onItsPage || !isRead) && now - lastFeatureOff > 3000 && !req.url.includes('/auth/')) {
          lastFeatureOff = now;
          const message = messageOf(err) ?? 'This is not available at your university.';
          setTimeout(() => toast.error(message));
        }
        if (onItsPage) {
          void router.navigate([auth.isDepartmentOffice() ? '/profile' : '/dashboard']);
          return NEVER;
        }
        return throwError(() => err);
      }

      if (err.status !== 401 || NO_RETRY.some((path) => req.url.includes(path))) {
        if (err.status === 401 && req.url.includes('/refresh-token') && FINAL_SESSION_CODES.has(codeOf(err) ?? '')) {
          endSession(err);
        }
        return throwError(() => err);
      }
      // Closed, or switched off at the university: renewing cannot help.
      if (FINAL_SESSION_CODES.has(codeOf(err) ?? '')) {
        endSession(err);
        return throwError(() => err);
      }
      // A DVC whose office Acheva handed to a new holder (2026-12-08): the
      // server will not renew this session. Sign out; signing in again goes
      // to the details page.
      if (codeOf(err) === 'PROFILE_UPDATE_REQUIRED') {
        auth.signOut();
        return throwError(() => err);
      }
      let renewal;
      try {
        renewal = auth.renew();
      } catch {
        auth.signOut();
        return throwError(() => err);
      }
      return renewal.pipe(
        switchMap((token) => next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))),
        catchError((retryError: HttpErrorResponse) => {
          if (FINAL_SESSION_CODES.has(codeOf(retryError) ?? '') && retryError.status === 401) {
            endSession(retryError);
            return throwError(() => retryError);
          }
          if (retryError.status === 401 || req.url.includes('/refresh-token') || retryError.url?.includes('/refresh-token')) {
            auth.signOut();
          }
          return throwError(() => retryError);
        }),
      );
    }),
  );
};
