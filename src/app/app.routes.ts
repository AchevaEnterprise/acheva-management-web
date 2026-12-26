import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { featureGuard } from './core/guards/feature.guard';
import { AuthService } from './core/services/auth.service';

/** Only the head of Exams & Records manages the team. */
const teamHeadGuard: CanActivateFn = () =>
  inject(AuthService).isTeamHead() || inject(Router).createUrlTree(['/dashboard']);

/**
 * The DVC's and Exams & Records' pages. A Department Office (2026-12-13) is
 * sent to its own home; the API refuses it these routes regardless.
 */
const sheetOfficesGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return !auth.isDepartmentOffice() || inject(Router).createUrlTree([auth.homeRoute()]);
};

/** Old results: a Department Office (2026-12-13) and Exams & Records (2026-12-21). */
const departmentOfficeGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isDepartmentOffice() || auth.isRecords() || inject(Router).createUrlTree([auth.homeRoute()]);
};

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  {
    path: 'register',
    loadComponent: () => import('./features/auth/register/register').then((m) => m.Register),
  },
  {
    // Forgot password (2026-12-24): a link by email, then a new password from it.
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/auth/forgot-password/forgot-password').then((m) => m.ForgotPassword),
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./features/auth/reset-password/reset-password').then((m) => m.ResetPassword),
  },
  {
    // A sign-in held for the holder's details (2026-12-08) — no session yet.
    path: 'complete-profile',
    loadComponent: () =>
      import('./features/auth/complete-profile/complete-profile').then((m) => m.CompleteProfile),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/layout').then((m) => m.Layout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () => inject(AuthService).homeRoute().slice(1),
      },
      {
        path: 'dashboard',
        canActivate: [sheetOfficesGuard],
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'results',
        canActivate: [sheetOfficesGuard],
        loadComponent: () => import('./features/results/results').then((m) => m.Results),
      },
      {
        path: 'results/:id',
        canActivate: [sheetOfficesGuard],
        loadComponent: () => import('./features/results/result-detail').then((m) => m.ResultDetail),
      },
      {
        // Chat with staff and Exams & Records; the DVC's announcements (2026-12-09).
        path: 'messages',
        canActivate: [sheetOfficesGuard, featureGuard],
        data: { feature: 'messaging' },
        loadComponent: () => import('./features/messages/messages').then((m) => m.Messages),
      },
      {
        // Old results: sets, levels, uploads — a Department Office's own
        // department (2026-12-13), any department for Exams & Records (2026-12-21).
        path: 'old-results',
        canActivate: [departmentOfficeGuard, featureGuard],
        data: { feature: 'old-results' },
        loadComponent: () =>
          import('./features/old-results/old-results').then((m) => m.OldResults),
      },
      {
        path: 'old-results/sets/:id',
        canActivate: [departmentOfficeGuard, featureGuard],
        data: { feature: 'old-results' },
        loadComponent: () =>
          import('./features/old-results/old-results-set').then((m) => m.OldResultsSet),
      },
      {
        path: 'old-results/sheets/:id',
        canActivate: [departmentOfficeGuard, featureGuard],
        data: { feature: 'old-results' },
        loadComponent: () =>
          import('./features/old-results/old-results-sheet').then((m) => m.OldResultsSheet),
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
      },
      {
        path: 'team',
        canActivate: [teamHeadGuard],
        loadComponent: () => import('./features/team/team').then((m) => m.Team),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
