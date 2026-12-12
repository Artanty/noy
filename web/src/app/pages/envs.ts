import { Component, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../services/api.service';
import { StateService } from '../services/state.service';
import { NotifyService } from '../services/notify.service';

/** One matrix row: a var key with a cell per env. Secret values the server
 * redacted stay `null` ("unchanged") until the user types into that cell. */
interface MatrixRow {
  uid: number;
  key: string;
  projectId: number | null; // null = 'any'
  cells: Record<string, { value: string | null; isSecret: boolean }>;
}

/** The envs are a FIXED pair (dev | prod) — no create/delete env UI; the page
 * auto-creates the pair server-side if missing. Editing is a matrix: vars are
 * rows, envs are columns, so one new var gets its value for both at once.
 * Filters (key search / project multi-select / env columns / secret-only) and
 * alphabetical key sorting are view-only — save always writes ALL rows. */
@Component({
  selector: 'app-envs',
  imports: [FormsModule],
  template: `
    <div class="page">
      <header class="head">
        <h1>environments</h1>
      </header>

      <div class="filters">
        <input class="fkey" placeholder="search key…" [value]="keyFilter()" (input)="keyFilter.set(inputValue($event))" />
        <div class="fproj-wrap" #projWrap>
          <button
            type="button"
            class="fproj-btn"
            [class.active]="projectFilter().size > 0"
            (click)="projectMenuOpen.set(!projectMenuOpen())"
            [title]="'filter by project: ' + projectSummary()"
          >
            <span class="fproj-text">project: {{ projectSummary() }}</span>
            <span class="caret">▾</span>
          </button>
          @if (projectMenuOpen()) {
            <div class="fproj-menu">
              <div class="fproj-item" [class.selected]="projectSelected(null)" (click)="toggleProject(null)">
                <span class="check">{{ projectSelected(null) ? '✓' : '' }}</span>
                <span>any</span>
              </div>
              @for (p of state.projects(); track p.id) {
                <div class="fproj-item" [class.selected]="projectSelected(p.id)" (click)="toggleProject(p.id)">
                  <span class="check">{{ projectSelected(p.id) ? '✓' : '' }}</span>
                  <span>{{ p.name }}</span>
                </div>
              }
              @if (projectFilter().size > 0) {
                <div class="fproj-clear" (click)="clearProjectFilter()">clear</div>
              }
            </div>
          }
        </div>
        <label><input type="checkbox" [checked]="envShown('dev')" (change)="toggleEnv('dev')" /> dev</label>
        <label><input type="checkbox" [checked]="envShown('prod')" (change)="toggleEnv('prod')" /> prod</label>
        <label><input type="checkbox" [checked]="secretOnly()" (change)="secretOnly.set(inputChecked($event))" /> secret</label>
      </div>

      <div class="vrow vhead" [style.grid-template-columns]="gridCols()">
        <span class="keyhead" [class.active]="sortDir() !== 'none'" (click)="toggleSort()" title="sort by key (off / asc / desc)">
          key <span class="sort-ind">{{ sortDir() === 'asc' ? '▲' : sortDir() === 'desc' ? '▼' : '⇅' }}</span>
        </span>
        <span>project</span>
        @for (name of shownEnvs(); track name) {
          <span>{{ name }}</span>
        }
        <span>secret</span>
        <span></span>
      </div>
      @for (row of viewRows(); track row.uid) {
        <div class="vrow" [class.secret]="isSecret(row)" [style.grid-template-columns]="gridCols()">
          <input placeholder="key" [value]="row.key" (input)="setKey(row, inputValue($event))" />
          <select [ngModel]="projectValue(row)" (ngModelChange)="setProject(row, $event)">
            <option value="any">any</option>
            @for (p of state.projects(); track p.id) {
              <option [value]="projectOptionValue(p.id)">{{ p.name }}</option>
            }
          </select>
          @for (name of shownEnvs(); track name) {
            <input
              [type]="isSecret(row) ? 'password' : 'text'"
              [attr.placeholder]="cellPlaceholder(row, name)"
              [value]="cellValue(row, name)"
              (input)="setCell(row, name, inputValue($event))"
            />
          }
          <input
            type="checkbox"
            [checked]="isSecret(row)"
            (change)="toggleSecret(row)"
          />
          <button class="mini" (click)="dropRow(row)">×</button>
        </div>
      } @empty {
        <p class="hint">no vars match the filters</p>
      }
      <div class="actions">
        <button class="add" (click)="addRow()">+ var</button>
        <button class="save" (click)="save()" [disabled]="saving()">{{ saving() ? '…' : 'save' }}</button>
      </div>
      <p class="hint">secret cells show •••• when a value exists server-side — type to replace, leave untouched to keep. Filters don't affect save (all rows are written).</p>
    </div>
  `,
  styles: `
    .page { width: 100%; }
    .head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }
    .filters { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 8px 10px; border: 1px solid #2a2a2a; border-radius: 6px; margin-bottom: 10px; }
    .filters label { display: flex; gap: 5px; align-items: center; font-size: 12px; color: #aaa; margin: 0; }
    .fkey { width: 160px; }
    .fproj-wrap { position: relative; }
    .fproj-btn { display: inline-flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 150px; max-width: 260px; font-size: 12px; background: #232323; border: 1px solid #333; color: #bbb; padding: 5px 8px; }
    .fproj-btn.active { border-color: #4d9fff; color: #fff; }
    .fproj-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .caret { color: #777; flex-shrink: 0; }
    .fproj-menu { position: absolute; top: calc(100% + 4px); left: 0; min-width: 100%; max-height: 240px; overflow-y: auto; background: #222; border: 1px solid #3a3a3a; border-radius: 6px; padding: 4px; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.5); z-index: 20; }
    .fproj-item { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 4px; font-size: 12px; cursor: pointer; white-space: nowrap; color: #ccc; }
    .fproj-item:hover { background: #2d2d2d; color: #fff; }
    .fproj-item.selected { background: #243447; color: #fff; }
    .fproj-item .check { width: 12px; color: #4d9fff; text-align: center; flex-shrink: 0; }
    .fproj-clear { margin-top: 4px; padding: 4px 8px; border-top: 1px solid #2f2f2f; font-size: 11px; color: #888; cursor: pointer; text-align: center; }
    .fproj-clear:hover { color: #ddd; }
    .vrow { display: grid; grid-template-columns: minmax(140px, 0.9fr) minmax(100px, 0.5fr) 1.5fr 1.5fr 40px 28px; gap: 6px; align-items: center; margin: 4px 0; }
    .vrow input:not([type='checkbox']), .vrow select { min-width: 0; width: 100%; }
    .vrow.vhead { color: #777; font-size: 12px; }
    .keyhead { cursor: pointer; user-select: none; }
    .keyhead:hover { color: #ddd; }
    .keyhead .sort-ind { opacity: 0.45; }
    .keyhead.active { color: #ddd; }
    .keyhead.active .sort-ind { opacity: 1; color: #4d9fff; }
    .actions { display: flex; gap: 10px; margin-top: 12px; }
    .hint { color: #777; font-size: 12px; margin-top: 10px; }
  `,
})
export class EnvsPage {
  readonly state = inject(StateService);
  private readonly api = inject(ApiService);
  private readonly notify = inject(NotifyService);

  readonly envNames = ['dev', 'prod'];
  readonly rows = signal<MatrixRow[]>([]);
  readonly saving = signal(false);
  private nextUid = 1;

  // view-only filters + sorting
  readonly keyFilter = signal('');
  readonly projectFilter = signal<Set<number | null>>(new Set()); // empty = all
  readonly projectMenuOpen = signal(false);
  readonly projWrap = viewChild<ElementRef<HTMLElement>>('projWrap');
  // last dev/prod column selection persists across visits (noy.hiddenEnvs)
  readonly hiddenEnvs = signal<Set<string>>(readHiddenEnvs());
  readonly secretOnly = signal(false);
  readonly sortDir = signal<'none' | 'asc' | 'desc'>('none');

  readonly projectSummary = computed(() => {
    const sel = this.projectFilter();
    if (!sel.size) return 'all';
    const names: string[] = [];
    if (sel.has(null)) names.push('any');
    for (const p of this.state.projects()) {
      if (sel.has(p.id)) names.push(p.name);
    }
    return names.length <= 2 ? names.join(', ') : `${names.length} selected`;
  });

  readonly shownEnvs = computed(() => this.envNames.filter((n) => !this.hiddenEnvs().has(n)));

  readonly gridCols = computed(() =>
    ['minmax(140px, 0.9fr)', 'minmax(100px, 0.5fr)', ...this.shownEnvs().map(() => 'minmax(0, 1.5fr)'), '40px', '28px'].join(' '),
  );

  readonly viewRows = computed(() => {
    const needle = this.keyFilter().trim().toLowerCase();
    const projects = this.projectFilter();
    let list = this.rows().filter((row) => {
      if (needle && !row.key.toLowerCase().includes(needle)) return false;
      if (projects.size && !projects.has(row.projectId)) return false;
      if (this.secretOnly() && !this.isSecret(row)) return false;
      return true;
    });
    const sort = this.sortDir();
    if (sort !== 'none') {
      const dir = sort === 'asc' ? 1 : -1;
      list = [...list].sort((a, b) => dir * a.key.localeCompare(b.key));
    }
    return list;
  });

  constructor() {
    this.load().catch((e) => this.notify.error(e.message));
  }

  inputValue(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }

  inputChecked(ev: Event): boolean {
    return (ev.target as HTMLInputElement).checked;
  }

  // ── filters ───────────────────────────────────────────────────────────────

  @HostListener('document:click', ['$event'])
  onDocClick(ev: MouseEvent) {
    if (!this.projectMenuOpen()) return;
    const host = this.projWrap()?.nativeElement;
    if (host && !host.contains(ev.target as Node)) this.projectMenuOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.projectMenuOpen()) this.projectMenuOpen.set(false);
  }

  projectSelected(id: number | null): boolean {
    return this.projectFilter().has(id);
  }

  toggleProject(id: number | null) {
    this.projectFilter.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  clearProjectFilter() {
    this.projectFilter.set(new Set());
    this.projectMenuOpen.set(false);
  }

  envShown(name: string): boolean {
    return !this.hiddenEnvs().has(name);
  }

  toggleEnv(name: string) {
    this.hiddenEnvs.update((set) => {
      const next = new Set(set);
      if (next.has(name)) next.delete(name);
      else if (next.size < this.envNames.length - 1) next.add(name); // keep ≥1 column
      else return set;
      localStorage.setItem('noy.hiddenEnvs', JSON.stringify([...next]));
      return next;
    });
  }

  toggleSort() {
    this.sortDir.update((d) => (d === 'none' ? 'asc' : d === 'asc' ? 'desc' : 'none'));
  }

  // ── load / save ───────────────────────────────────────────────────────────

  private async load() {
    // refresh FIRST: on a direct /envs visit the root state may be empty and
    // every env would look missing (createEnv then 409s on the existing pair)
    await this.state.refresh();
    const existing = new Map(this.state.envs().map((e) => [e.name, e]));
    let changed = false;
    for (const name of this.envNames) {
      if (!existing.has(name)) {
        await this.api.createEnv(name);
        changed = true;
      }
    }
    if (changed) await this.state.refresh();
    const envs = new Map(this.state.envs().map((e) => [e.name, e]));

    const byKey = new Map<string, MatrixRow>();
    for (const name of this.envNames) {
      for (const v of envs.get(name)?.vars ?? []) {
        let row = byKey.get(v.key);
        if (!row) {
          row = { uid: this.nextUid++, key: v.key, projectId: v.projectId ?? null, cells: {} };
          byKey.set(v.key, row);
        }
        row.cells[name] = {
          // null = secret value redacted server-side → "unchanged" on save
          value: v.isSecret ? null : (v.value ?? ''),
          isSecret: v.isSecret,
        };
      }
    }
    this.rows.set([...byKey.values()].sort((a, b) => a.key.localeCompare(b.key)));
  }

  // ── cell helpers (edit by row REFERENCE — filters reorder the view) ────────

  cellValue(row: MatrixRow, env: string): string {
    return row.cells[env]?.value ?? '';
  }

  cellPlaceholder(row: MatrixRow, env: string): string {
    const cell = row.cells[env];
    return cell?.isSecret && cell.value === null ? '••••' : 'value';
  }

  isSecret(row: MatrixRow): boolean {
    return Object.values(row.cells).some((c) => c.isSecret);
  }

  projectValue(row: MatrixRow): string {
    return row.projectId === null ? 'any' : String(row.projectId);
  }

  projectOptionValue(id: number): string {
    return String(id);
  }

  private updateRow(row: MatrixRow, patch: (r: MatrixRow) => MatrixRow) {
    this.rows.update((rows) => rows.map((r) => (r === row ? patch(r) : r)));
  }

  setProject(row: MatrixRow, value: string) {
    const projectId = value === 'any' ? null : Number(value);
    this.updateRow(row, (r) => ({ ...r, projectId }));
  }

  setKey(row: MatrixRow, key: string) {
    this.updateRow(row, (r) => ({ ...r, key }));
  }

  setCell(row: MatrixRow, env: string, value: string) {
    this.updateRow(row, (r) => {
      const prev = r.cells[env] ?? { value: '', isSecret: this.isSecret(r) };
      return { ...r, cells: { ...r.cells, [env]: { ...prev, value } } };
    });
  }

  toggleSecret(row: MatrixRow) {
    this.updateRow(row, (r) => {
      const secret = !this.isSecret(r);
      const cells: MatrixRow['cells'] = {};
      for (const [env, cell] of Object.entries(r.cells)) {
        cells[env] = { ...cell, isSecret: secret };
      }
      return { ...r, cells };
    });
  }

  addRow() {
    const cells: MatrixRow['cells'] = {};
    for (const name of this.envNames) cells[name] = { value: '', isSecret: false };
    this.rows.update((rows) => [...rows, { uid: this.nextUid++, key: '', projectId: null, cells }]);
  }

  dropRow(row: MatrixRow) {
    this.rows.update((rows) => rows.filter((r) => r !== row));
  }

  async save() {
    const rows = this.rows();
    if (rows.some((r) => !r.key.trim())) {
      return this.notify.error('every var needs a key');
    }
    this.saving.set(true);
    try {
      const envs = new Map(this.state.envs().map((e) => [e.name, e]));
      for (const name of this.envNames) {
        const env = envs.get(name);
        if (!env) continue;
        await this.api.putEnvVars(
          env.id,
          rows.map((r) => ({
            key: r.key.trim(),
            // null (untouched redacted secret) round-trips as "keep stored value"
            value: r.cells[name]?.value ?? null,
            isSecret: r.cells[name]?.isSecret ?? false,
            projectId: r.projectId,
          })),
        );
      }
      await this.state.refresh();
      await this.load(); // re-redact secret cells from the server response
      this.notify.success('envs saved');
    } catch (e) {
      this.notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      this.saving.set(false);
    }
  }
}

/** Restore the persisted hidden-env columns; invalid/missing data = both shown. */
function readHiddenEnvs(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem('noy.hiddenEnvs') ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((n) => n === 'dev' || n === 'prod') : []);
  } catch {
    return new Set();
  }
}
