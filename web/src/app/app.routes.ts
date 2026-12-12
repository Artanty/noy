import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/workspace').then((m) => m.Workspace) },
  { path: 'c/:cid', loadComponent: () => import('./pages/workspace').then((m) => m.Workspace) },
  { path: 'c/:cid/r/:rid', loadComponent: () => import('./pages/workspace').then((m) => m.Workspace) },
  {
    path: 'settings',
    loadComponent: () => import('./pages/settings').then((m) => m.SettingsShell),
    children: [
      { path: '', redirectTo: 'envs', pathMatch: 'full' },
      { path: 'envs', loadComponent: () => import('./pages/envs').then((m) => m.EnvsPage) },
      { path: 'general', loadComponent: () => import('./pages/settings-general').then((m) => m.SettingsGeneralPage) },
      { path: 'projects', loadComponent: () => import('./pages/projects').then((m) => m.ProjectsPage) },
    ],
  },
  { path: 'envs', redirectTo: 'settings/envs' },
  { path: '**', redirectTo: '' },
];
