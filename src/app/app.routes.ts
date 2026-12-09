import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { AuthService } from './core/services/auth.service';

/** Only the head of Exams & Records manages the team. */
const teamHeadGuard: CanActivateFn = () =>
  inject(AuthService).isTeamHead() || inject(Router).createUrlTree(['/dashboard']);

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
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'results',
        loadComponent: () => import('./features/results/results').then((m) => m.Results),
      },
      {
        path: 'results/:id',
        loadComponent: () => import('./features/results/result-detail').then((m) => m.ResultDetail),
      },
      {
        // Chat with staff and Exams & Records; the DVC's announcements (2026-12-09).
        path: 'messages',
        loadComponent: () => import('./features/messages/messages').then((m) => m.Messages),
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
