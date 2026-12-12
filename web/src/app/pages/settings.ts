import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/** Settings shell: left sidebar (general | envs | projects) + routed content. */
@Component({
  selector: 'app-settings',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <aside class="menu">
        <a routerLink="/" class="back">← workspace</a>
        <h1>settings</h1>
        <a routerLink="/settings/envs" routerLinkActive="active">envs</a>
        <a routerLink="/settings/projects" routerLinkActive="active">projects</a>
        <a routerLink="/settings/general" routerLinkActive="active">general</a>
      </aside>
      <main class="content">
        <router-outlet />
      </main>
    </div>
  `,
  styles: `
    .shell { display: grid; grid-template-columns: 180px 1fr; min-height: 100vh; }
    .menu { border-right: 1px solid #2c2c2c; background: #181818; padding: 16px 10px; display: flex; flex-direction: column; gap: 4px; }
    .menu .back { margin-bottom: 10px; font-size: 13px; color: #888; }
    .menu h1 { font-size: 16px; margin: 0 8px 12px; }
    .menu a { padding: 6px 10px; border-radius: 4px; color: #bbb; text-decoration: none; }
    .menu a:hover { background: #242424; color: #ddd; }
    .menu a.active { background: #2c3a4d; color: #fff; }
    .content { padding: 20px 28px; min-width: 0; }
  `,
})
export class SettingsShell {}
