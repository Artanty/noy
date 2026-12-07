import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ExportService } from '../services/export.service';
import { NotifyService } from '../services/notify.service';
import { Env } from '../models';
import { SettingsService, DEFAULT_API_BASE } from '../services/settings.service';
import { StateService } from '../services/state.service';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="page">
      <header class="head">
        <h1>settings</h1>
        <a routerLink="/" class="mini">← workspace</a>
      </header>

      <section class="card">
        <h2>backend</h2>
        <label>
          noy backend URL
          <input
            placeholder="http://188.225.26.46/noy"
            [ngModel]="settings.apiBase()"
            (ngModelChange)="settings.setApiBase($event)"
          />
        </label>
        <p class="hint">base of the noy Flask app — /api CRUD and (by default) /thru live under it. Blank = the built-in default ({{ defaultBase }}).</p>
      </section>

      <section class="card">
        <h2>transport</h2>
        <label class="radio">
          <input type="radio" name="transport" value="thru" [ngModel]="settings.transport()" (ngModelChange)="settings.setTransport($event)" />
          noy thru (default) — requests leave from noy's network
        </label>
        <label class="radio">
          <input type="radio" name="transport" value="web" [ngModel]="settings.transport()" (ngModelChange)="settings.setTransport($event)" />
          web — direct fetch from the browser
        </label>
        <label>
          thru URL override
          <input
            placeholder="{{ settings.apiBase() }}/thru"
            [ngModel]="settings.thruBaseOverride()"
            (ngModelChange)="settings.setThruBaseOverride($event)"
          />
        </label>
      </section>

      <section class="card">
        <h2>secrets</h2>
        <label>
          secrets token
          <input
            type="password"
            placeholder="bearer token for GET /api/secrets"
            [ngModel]="settings.secretsToken()"
            (ngModelChange)="settings.setSecretsToken($event)"
          />
        </label>
        <p class="hint">stored in sessionStorage only. Needed to resolve secret vars and to export secret values.</p>
      </section>

      <section class="card">
        <h2>export to postman</h2>
        <button class="save" (click)="exportCollections()">export collections (v2.1)</button>
        @for (e of state.envs(); track e.id) {
          <button class="save" (click)="exportEnv(e)">export env "{{ e.name }}"</button>
        } @empty {
          <p class="hint">no envs to export</p>
        }
      </section>
    </div>
  `,
  styles: `
    .page { max-width: 620px; margin: 0 auto; padding: 20px; }
    .head { display: flex; justify-content: space-between; align-items: baseline; }
    .card { border: 1px solid #2c2c2c; border-radius: 6px; padding: 14px; margin: 14px 0; }
    .card h2 { font-size: 14px; margin: 0 0 10px; color: #9ab; }
    label { display: block; margin: 8px 0; }
    label input:not([type='radio']):not([type='checkbox']) { display: block; width: 100%; margin-top: 4px; }
    .radio { display: flex; gap: 8px; align-items: center; }
    .hint { color: #777; font-size: 12px; margin: 6px 0 0; }
    button.save { margin: 4px 6px 4px 0; }
  `,
})
export class SettingsPage {
  readonly settings = inject(SettingsService);
  readonly defaultBase = DEFAULT_API_BASE;
  readonly state = inject(StateService);
  private readonly exporter = inject(ExportService);
  private readonly notify = inject(NotifyService);

  constructor() {
    this.state.refresh().catch((e) => this.notify.error(e.message));
  }

  exportCollections() {
    this.exporter
      .exportCollections(this.state.collections())
      .then(() => this.notify.success('collection exported'))
      .catch((e) => this.notify.error(e.message));
  }

  exportEnv(env: Env) {
    this.exporter
      .exportEnv(env)
      .then(() => this.notify.success(`env "${env.name}" exported`))
      .catch((e) => this.notify.error(e.message));
  }
}
