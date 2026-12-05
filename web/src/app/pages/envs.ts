import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../services/api.service';
import { DialogsService } from '../services/dialogs.service';
import { NotifyService } from '../services/notify.service';
import { StateService } from '../services/state.service';
import { EnvVar } from '../models';

/** Env editor: key/value rows per env, rows flagged secret. Secret values are
 * redacted server-side — a secret input left untouched round-trips null and
 * keeps the stored value; typing a new value overwrites it. */
@Component({
  selector: 'app-envs',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="page">
      <header class="head">
        <h1>environments</h1>
        <a routerLink="/" class="mini">← workspace</a>
      </header>
      <button class="add" (click)="addEnv()">+ env</button>
      @for (e of state.envs(); track e.id) {
        <section class="env">
          <div class="env-head">
            <input class="env-name" [ngModel]="e.name" (ngModelChange)="renameEnv(e.id, $event)" />
            <button class="mini" (click)="addVar(e.id)">+ var</button>
            <button class="mini danger" (click)="removeEnv(e.id)">delete env</button>
          </div>
          <div class="vrow vhead">
            <span>key</span><span>value</span><span>secret</span><span></span>
          </div>
          @for (v of editing()[e.id]; track $index; let i = $index) {
            <div class="vrow" [class.secret]="v.isSecret">
              <input placeholder="key" [ngModel]="v.key" (ngModelChange)="patchVar(e.id, i, 'key', $event)" />
              <input
                [type]="v.isSecret ? 'password' : 'text'"
                placeholder="{{ v.isSecret ? '•••• (unchanged)' : 'value' }}"
                [ngModel]="v.value ?? ''"
                (ngModelChange)="patchVarValue(e.id, i, $event)"
              />
              <input type="checkbox" [ngModel]="v.isSecret" (ngModelChange)="patchVar(e.id, i, 'isSecret', $event)" />
              <button class="mini" (click)="dropVar(e.id, i)">×</button>
            </div>
          }
          <button class="save" (click)="save(e.id)">save</button>
        </section>
      } @empty {
        <p class="empty">no envs yet — add one (dev, prod, …)</p>
      }
    </div>
  `,
  styles: `
    .page { max-width: 760px; margin: 0 auto; padding: 20px; }
    .head { display: flex; justify-content: space-between; align-items: baseline; }
    .env { border: 1px solid #2c2c2c; border-radius: 6px; padding: 10px; margin: 14px 0; }
    .env-head { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
    .env-name { width: 200px; font-weight: 600; }
    .vrow { display: grid; grid-template-columns: 1fr 2fr 40px 28px; gap: 6px; align-items: center; margin: 4px 0; }
    .vrow.vhead { color: #777; font-size: 12px; }
    .empty { color: #666; }
  `,
})
export class EnvsPage {
  readonly state = inject(StateService);
  private readonly api = inject(ApiService);
  private readonly notify = inject(NotifyService);
  private readonly dialogs = inject(DialogsService);

  /** Local editable copies keyed by env id (secret value=null means unchanged). */
  readonly editing = signal<Record<number, EnvVar[]>>({});

  constructor() {
    this.state.refresh().then(() => this.reset()).catch((e) => this.notify.error(e.message));
  }

  private reset() {
    const out: Record<number, EnvVar[]> = {};
    for (const e of this.state.envs()) {
      out[e.id] = e.vars.map((v) => ({ ...v, value: v.isSecret ? null : v.value }));
    }
    this.editing.set(out);
  }

  patchVar(envId: number, i: number, key: 'key', value: string): void;
  patchVar(envId: number, i: number, key: 'isSecret', value: boolean): void;
  patchVar(envId: number, i: number, key: 'key' | 'isSecret', value: string | boolean) {
    this.editing.update((m) => {
      const rows = [...(m[envId] ?? [])];
      rows[i] = { ...rows[i], [key]: value };
      return { ...m, [envId]: rows };
    });
  }

  patchVarValue(envId: number, i: number, value: string) {
    this.editing.update((m) => {
      const rows = [...(m[envId] ?? [])];
      rows[i] = { ...rows[i], value };
      return { ...m, [envId]: rows };
    });
  }

  addVar(envId: number) {
    this.editing.update((m) => ({ ...m, [envId]: [...(m[envId] ?? []), { key: '', value: '', isSecret: false }] }));
  }

  dropVar(envId: number, i: number) {
    this.editing.update((m) => ({ ...m, [envId]: (m[envId] ?? []).filter((_, j) => j !== i) }));
  }

  async save(envId: number) {
    try {
      await this.api.putEnvVars(envId, this.editing()[envId] ?? []);
      await this.state.refresh();
      this.reset();
      this.notify.success('env saved');
    } catch (e) {
      this.notify.error(e instanceof Error ? e.message : String(e));
    }
  }

  async addEnv() {
    const name = await this.dialogs.prompt('new env name (dev, prod, …)');
    if (!name?.trim()) return;
    await this.api.createEnv(name.trim()).catch((e) => this.notify.error(e.message));
    await this.state.refresh();
    this.reset();
  }

  async renameEnv(id: number, name: string) {
    if (!name.trim()) return;
    await this.api.renameEnv(id, name.trim()).catch((e) => this.notify.error(e.message));
    await this.state.refresh();
  }

  async removeEnv(id: number) {
    if (!(await this.dialogs.confirm('delete env and all its vars?'))) return;
    await this.api.deleteEnv(id).catch((e) => this.notify.error(e.message));
    await this.state.refresh();
    this.reset();
  }
}
