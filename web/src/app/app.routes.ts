import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/workspace').then((m) => m.Workspace) },
  { path: 'c/:cid', loadComponent: () => import('./pages/workspace').then((m) => m.Workspace) },
  { path: 'c/:cid/r/:rid', loadComponent: () => import('./pages/workspace').then((m) => m.Workspace) },
  { path: 'envs', loadComponent: () => import('./pages/envs').then((m) => m.EnvsPage) },
  { path: 'settings', loadComponent: () => import('./pages/settings').then((m) => m.SettingsPage) },
  { path: '**', redirectTo: '' },
];
