import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../services/api.service';
import { DialogsService } from '../services/dialogs.service';
import { NotifyService } from '../services/notify.service';
import { StateService } from '../services/state.service';

/** Settings → projects: CRUD for the var-ownership projects (envs matrix
 * references them; 'any' is the null default, not a row here). */
@Component({
  selector: 'app-projects',
  imports: [FormsModule],
  template: `
    <section class="card">
      <h2>projects</h2>
      <div class="addrow">
        <input placeholder="new project name" [value]="newName()" (input)="newName.set(inputValue($event))" (keydown.enter)="add()" />
        <button class="save" (click)="add()" [disabled]="!newName().trim() || saving()">add</button>
      </div>
      @for (p of state.projects(); track p.id) {
        <div class="prow">
          <span class="pname">{{ p.name }}</span>
          <span class="pactions">
            <button class="mini" (click)="rename(p.id, p.name)" title="rename">✎</button>
            <button class="mini danger" (click)="remove(p.id, p.name)" title="delete">×</button>
          </span>
        </div>
      } @empty {
        <p class="hint">no projects — vars default to 'any'</p>
      }
      <p class="hint">deleting a project moves its vars back to 'any' (values are kept).</p>
    </section>
  `,
  styles: `
    :host { display: block; max-width: 900px; }
    .card { border: 1px solid #2c2c2c; border-radius: 6px; padding: 14px; margin: 14px 0; }
    .card h2 { font-size: 14px; margin: 0 0 10px; color: #9ab; }
    .addrow { display: flex; gap: 8px; margin-bottom: 10px; }
    .addrow input { flex: 1; }
    .prow { display: flex; justify-content: space-between; align-items: center; padding: 6px 4px; border-bottom: 1px solid #232323; }
    .pname { font-weight: 600; }
    .pactions { display: flex; gap: 4px; }
    .hint { color: #777; font-size: 12px; margin: 8px 0 0; }
  `,
})
export class ProjectsPage {
  readonly state = inject(StateService);
  private readonly api = inject(ApiService);
  private readonly notify = inject(NotifyService);
  private readonly dialogs = inject(DialogsService);
  readonly newName = signal('');
  readonly saving = signal(false);

  constructor() {
    this.state.refresh().catch((e) => this.notify.error(e.message));
  }

  inputValue(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }

  async add() {
    const name = this.newName().trim();
    if (!name) return;
    this.saving.set(true);
    try {
      await this.api.createProject(name);
      this.newName.set('');
      await this.state.refresh();
      this.notify.success(`project "${name}" added`);
    } catch (e) {
      this.notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      this.saving.set(false);
    }
  }

  async rename(id: number, oldName: string) {
    const name = await this.dialogs.prompt('rename project', oldName);
    if (!name?.trim() || name === oldName) return;
    await this.api.updateProject(id, name.trim()).catch((e) => this.notify.error(e.message));
    await this.state.refresh();
  }

  async remove(id: number, name: string) {
    if (!(await this.dialogs.confirm(`delete project "${name}"? its vars move to 'any'`))) return;
    await this.api.deleteProject(id).catch((e) => this.notify.error(e.message));
    await this.state.refresh();
  }
}
