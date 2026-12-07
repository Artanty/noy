import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService } from '../services/api.service';
import { DialogsService } from '../services/dialogs.service';
import { NotifyService } from '../services/notify.service';
import { OpenapiImportService } from '../services/openapi-import.service';
import { SyncRow, SyncService } from '../services/sync.service';
import { StateService } from '../services/state.service';
import { TransportService } from '../services/transport.service';
import { Collection, ResponseState, SavedRequest } from '../models';
import { Draft } from '../services/state.service';

@Component({
  selector: 'app-workspace',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="layout">
      <!-- sidebar: collections + env switcher -->
      <aside class="sidebar">
        <div class="side-head">
          <select [ngModel]="state.currentEnvId()" (ngModelChange)="state.setCurrentEnv($event)" class="env-select">
            <option [ngValue]="null">no env</option>
            @for (e of state.envs(); track e.id) {
              <option [ngValue]="e.id">{{ e.name }}</option>
            }
          </select>
          <a routerLink="/envs" class="mini" title="edit envs">⚙</a>
        </div>
        <button class="add" (click)="openNewModal()">＋ new</button>
        @for (c of state.collections(); track c.id) {
          <div class="collection">
            <div class="coll-row">
              <span class="coll-name" (dblclick)="renameCollection(c.id, c.name)">{{ c.name }}</span>
              <span class="row-actions">
                @if (c.source) {
                  <button class="mini" (click)="syncCollection(c)" title="sync against {{ c.source }}/openapi.json">⟳</button>
                }
                <button class="mini" (click)="addRequest(c.id)" title="add request">+</button>
                <button class="mini" (click)="removeCollection(c.id)" title="delete collection">×</button>
              </span>
            </div>
            @for (r of c.requests; track r.id) {
              <button
                class="req"
                [class.selected]="state.selectedId() === r.id"
                (click)="openRequest(r)"
              >
                <span class="mth" [class.post]="r.method === 'POST'">{{ r.method }}</span>
                {{ r.name }}
              </button>
            }
          </div>
        } @empty {
          <p class="empty">no collections yet</p>
        }
      </aside>

      <!-- main: editor + response -->
      <main class="main">
        @if (hasDraft()) {
          <div class="editor">
            <div class="url-bar">
              <select [ngModel]="draft().method" (ngModelChange)="patch('method', $event)" class="method">
                <option>GET</option>
                <option>POST</option>
                <option>PUT</option>
                <option>PATCH</option>
                <option>DELETE</option>
              </select>
              <input
                class="url"
                [attr.placeholder]="'https://…  (' + tpl + ' resolves from the selected env)'"
                [ngModel]="draft().url"
                (ngModelChange)="patch('url', $event)"
              />
              <button class="send" (click)="send()" [disabled]="sending() || !draft().url">
                {{ sending() ? '…' : 'Send' }}
              </button>
              <button class="save" (click)="save()" [disabled]="!draft().url">Save</button>
            </div>
            <div class="tabs">
              <button [class.active]="tab() === 'headers'" (click)="tab.set('headers')">
                Headers @if (headerCount()) { <em> ({{ headerCount() }})</em> }
              </button>
              <button [class.active]="tab() === 'body'" (click)="tab.set('body')">Body</button>
              <span class="spacer"></span>
              <input class="name" placeholder="request name" [ngModel]="draft().name" (ngModelChange)="patch('name', $event)" />
              @if (draft().id !== null) {
                <button class="mini danger" (click)="removeRequest()">delete</button>
              }
            </div>
            @if (tab() === 'headers') {
              <div class="headers">
                @for (h of draft().headers; track $index; let i = $index) {
                  <div class="hrow">
                    <input placeholder="key" [ngModel]="h.key" (ngModelChange)="patchHeader(i, 'key', $event)" />
                    <input placeholder="value" [ngModel]="h.value" (ngModelChange)="patchHeader(i, 'value', $event)" />
                    <button class="mini" (click)="dropHeader(i)">×</button>
                  </div>
                }
                <button class="add" (click)="addHeader()">+ header</button>
              </div>
            } @else {
              <textarea
                class="body"
                [attr.placeholder]="'JSON body (POST only), ' + tpl + ' resolves from the selected env'"
                [ngModel]="draft().body"
                (ngModelChange)="patch('body', $event)"
                [disabled]="draft().method === 'GET' || draft().method === 'DELETE'"
              ></textarea>
            }
          </div>

          @if (response(); as res) {
            <div class="response">
              <div class="res-head">
                <span class="status" [class.ok]="res.status < 400" [class.err]="res.status >= 400 || res.error">
                  {{ res.error ? 'ERR' : res.status }}
                </span>
                <span class="meta">{{ res.via }} · {{ res.elapsedMs }}ms</span>
                <span class="meta">{{ res.body.length }} bytes</span>
              </div>
              @if (res.error) {
                <p class="err-text">{{ res.error }}</p>
              }
              <pre class="res-body">{{ pretty(res.body) }}</pre>
            </div>
          }
        } @else {
          <div class="placeholder">
            <h2>noy@web</h2>
            <p>pick a request on the left, or <button class="link" (click)="state.newRequest()">start a new one</button>.</p>
            @if (!state.collections().length) {
              <p class="hint">setup: point the backend URL in <a routerLink="/settings">settings</a></p>
            }
          </div>
        }
      </main>
    </div>

    <!-- sync diff modal -->
    @if (syncRows(); as rows) {
      <div class="sync-backdrop" (click)="syncRows.set(null)">
        <div class="sync-modal" (click)="$event.stopPropagation()">
          <h3>sync "{{ syncCollectionName() }}"</h3>
          <p class="hint">against {{ syncSource() }}/openapi.json — matched by method + path</p>
          @if (!rows.length) {
            <p class="hint">✓ in sync — saved requests match the live spec.</p>
          }
          @for (row of rows; track row.key) {
            <label class="sync-row" [class.conflict]="row.kind === 'conflict'">
              <input
                type="checkbox"
                [ngModel]="row.checked"
                (ngModelChange)="toggleSyncRow(row)"
                [disabled]="row.kind === 'conflict'"
              />
              <span class="kind {{ row.kind }}">{{ row.kind }}</span>
              <span class="sync-key">{{ row.key }}</span>
              @if (row.kind === 'update' || row.kind === 'conflict') {
                <span class="hint">“{{ row.saved?.name }}” → “{{ row.live?.name }}”</span>
              }
            </label>
          }
          @if (rows.length) {
            <div class="row">
              <button class="primary" (click)="applySync()" [disabled]="applying()">
                {{ applying() ? '…' : 'Apply checked' }}
              </button>
              <button (click)="syncRows.set(null)">Close</button>
            </div>
          }
        </div>
      </div>
    }

    <!-- new modal: create | import (closes on Esc / Cancel only) -->
    @if (newTab(); as tab) {
      <div class="sync-backdrop">
        <div class="sync-modal" (click)="$event.stopPropagation()">
          <div class="tabs new-tabs">
            <button [class.active]="tab === 'create'" (click)="newTab.set('create')">create</button>
            <button [class.active]="tab === 'import'" (click)="newTab.set('import')">import</button>
          </div>
          @if (tab === 'create') {
            <input placeholder="collection name" [value]="newCollName()" (input)="newCollName.set(inputValue($event))" (keydown.enter)="createFromModal()" />
            <div class="row">
              <button class="primary" (click)="createFromModal()" [disabled]="!newCollName().trim()">Create</button>
              <button (click)="newTab.set(null)">Cancel</button>
            </div>
          } @else {
            <input placeholder="backend base URL" [value]="importBase()" (input)="importBase.set(inputValue($event))" (keydown.enter)="importFromModal()" />
            <p class="hint">fetches the backend's /openapi.json — the openapi feat must be mounted there</p>
            <div class="row">
              <button class="primary" (click)="importFromModal()" [disabled]="importing() || !importBase().trim()">
                {{ importing() ? '…' : 'Import' }}
              </button>
              <button (click)="newTab.set(null)">Cancel</button>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 250px 1fr; height: 100vh; }
    .sidebar { border-right: 1px solid #2c2c2c; padding: 10px; overflow-y: auto; background: #181818; }
    .side-head { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; }
    .env-select { flex: 1; }
    .collection { margin: 10px 0 4px; }
    .coll-row { display: flex; justify-content: space-between; align-items: center; }
    .coll-name { font-weight: 600; }
    .req { display: block; width: 100%; text-align: left; padding: 4px 6px; margin: 2px 0; background: none; border: none; color: inherit; font: inherit; cursor: pointer; border-radius: 4px; }
    .req:hover { background: #242424; }
    .req.selected { background: #2c3a4d; }
    .mth { font-size: 10px; color: #6fbf73; margin-right: 6px; }
    .mth.post { color: #e2a33e; }
    .main { display: flex; flex-direction: column; overflow: hidden; }
    .editor { padding: 10px; border-bottom: 1px solid #2c2c2c; }
    .url-bar { display: flex; gap: 6px; margin-bottom: 8px; }
    .url { flex: 1; }
    .send { background: #3d6b3d; border-color: #4d8a4d; }
    .save { background: #2c2c2c; }
    .tabs { display: flex; gap: 4px; align-items: center; margin-bottom: 8px; }
    .tabs button.active { background: #2c3a4d; }
    .spacer { flex: 1; }
    .name { width: 180px; }
    .hrow { display: grid; grid-template-columns: 1fr 2fr auto; gap: 6px; margin: 4px 0; }
    .body { width: 100%; min-height: 140px; resize: vertical; font: inherit; }
    .response { flex: 1; overflow: auto; padding: 10px; }
    .res-head { display: flex; gap: 12px; align-items: baseline; margin-bottom: 6px; }
    .status { font-weight: 700; }
    .status.ok { color: #6fbf73; }
    .status.err { color: #e06060; }
    .meta { color: #888; font-size: 12px; }
    .err-text { color: #e06060; }
    .res-body { white-space: pre-wrap; word-break: break-all; background: #181818; padding: 10px; border: 1px solid #2c2c2c; border-radius: 4px; }
    .placeholder { margin: auto; text-align: center; color: #777; }
    .link { background: none; border: none; color: #4d9fff; cursor: pointer; font: inherit; padding: 0; }
    .hint { font-size: 12px; }
    .empty { color: #666; }
    .sync-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.55); display: flex; align-items: flex-start; justify-content: center; padding-top: 10vh; z-index: 1002; }
    .sync-modal { background: #222; border: 1px solid #3a3a3a; border-radius: 8px; padding: 16px; width: min(680px, 92vw); max-height: 70vh; overflow-y: auto; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.6); }
    .sync-modal h3 { margin: 0 0 4px; }
    .sync-modal input { width: 100%; margin: 10px 0; }
    .sync-modal .row { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
    .sync-row { display: flex; gap: 8px; align-items: baseline; padding: 4px 0; border-bottom: 1px solid #2c2c2c; }
    .sync-row.conflict { opacity: 0.7; }
    .kind { font-size: 11px; min-width: 56px; }
    .kind.add { color: #6fbf73; }
    .kind.remove { color: #e06060; }
    .kind.update { color: #4d9fff; }
    .kind.conflict { color: #e2a33e; }
    .sync-key { font-size: 12px; }
    .primary { background: #2c4a6d; }
  `,
})
export class Workspace {
  readonly state = inject(StateService);
  private readonly api = inject(ApiService);
  private readonly transport = inject(TransportService);
  private readonly notify = inject(NotifyService);
  private readonly dialogs = inject(DialogsService);
  private readonly openapi = inject(OpenapiImportService);
  private readonly sync = inject(SyncService);

  readonly tpl = '{{key}}'; // bound via [attr.placeholder] — a literal {{…}} in the template would parse as interpolation
  readonly tab = signal<'headers' | 'body'>('headers');
  readonly response = signal<ResponseState | null>(null);
  readonly sending = signal(false);
  readonly syncRows = signal<SyncRow[] | null>(null);
  readonly syncCollectionRef = signal<Collection | null>(null);
  readonly applying = signal(false);
  readonly newTab = signal<'create' | 'import' | null>(null);
  readonly importing = signal(false);
  readonly newCollName = signal('');
  readonly importBase = signal('');
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly syncCollectionName = computed(() => this.syncCollectionRef()?.name ?? '');
  readonly syncSource = computed(() => this.syncCollectionRef()?.source ?? '');

  readonly draft = this.state.draft;
  readonly hasDraft = this.state.editing; // editor renders while a request is selected OR newly started
  readonly headerCount = computed(() => this.draft().headers.filter((h) => h.key.trim()).length);

  constructor() {
    this.state.refresh().then(() => this.applyRoute()).catch((e) => this.notify.error(e.message));
    this.route.paramMap.subscribe(() => this.applyRoute());
  }

  /** /c/:cid/r/:rid → open that request; anything else → nothing open. */
  private applyRoute() {
    const rid = Number(this.route.snapshot.paramMap.get('rid'));
    if (!rid) {
      this.state.select(null);
      return;
    }
    for (const c of this.state.collections()) {
      const r = c.requests.find((x) => x.id === rid);
      if (r) return this.state.select(r);
    }
    this.state.select(null); // unknown/deleted id → close the editor
  }

  openRequest(r: SavedRequest) {
    this.response.set(null);
    this.router.navigate(['/c', r.collectionId, 'r', r.id]);
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.newTab() !== null) this.newTab.set(null);
  }

  patch<K extends 'method' | 'url' | 'name' | 'body'>(key: K, value: Draft[K]) {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }
  patchHeader(i: number, key: 'key' | 'value', value: string) {
    this.draft.update((d) => {
      const headers = d.headers.map((h, j) => (j === i ? { ...h, [key]: value } : h));
      return { ...d, headers };
    });
  }
  addHeader() {
    this.draft.update((d) => ({ ...d, headers: [...d.headers, { key: '', value: '' }] }));
  }
  dropHeader(i: number) {
    this.draft.update((d) => ({ ...d, headers: d.headers.filter((_, j) => j !== i) }));
  }

  async send() {
    this.sending.set(true);
    this.response.set(null);
    let secrets: Record<string, string> = {};
    const env = this.state.currentEnv();
    if (env?.vars.some((v) => v.isSecret)) {
      secrets = await this.api.getSecrets().catch((e) => {
        console.warn(e.message);
        return {};
      });
    }
    this.response.set(await this.transport.send(this.draft(), env, secrets));
    this.sending.set(false);
  }

  async save() {
    const d = this.draft();
    try {
      if (d.id !== null) {
        await this.api.updateRequest(d.id, { name: d.name || d.url, method: d.method, url: d.url, headers: d.headers, body: d.body });
        await this.state.refresh();
      } else {
        const collectionId = d.collectionId ?? this.state.collections()[0]?.id;
        if (!collectionId) return this.notify.error('create a collection first');
        const created = await this.api.createRequest(collectionId, { name: d.name || d.url, method: d.method, url: d.url, headers: d.headers, body: d.body });
        await this.state.refresh();
        this.router.navigate(['/c', collectionId, 'r', created.id]);
      }
      this.notify.success('request saved');
    } catch (e) {
      this.notify.error(e instanceof Error ? e.message : String(e));
    }
  }

  async removeRequest() {
    const d = this.draft();
    if (d.id === null) return;
    if (!(await this.dialogs.confirm(`delete "${d.name}"?`))) return;
    await this.api.deleteRequest(d.id).catch((e) => this.notify.error(e.message));
    await this.state.refresh();
    this.router.navigate(['/c', d.collectionId]); // request route → its collection
  }

  /** "＋ new" modal — create | import tabs; closes on Esc/Cancel only. */
  inputValue(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }

  openNewModal() {
    this.newCollName.set('');
    this.importBase.set(this.openapi.defaultBase);
    this.newTab.set('create');
  }

  async createFromModal() {
    const name = this.newCollName().trim();
    if (!name) return;
    this.newTab.set(null);
    await this.api.createCollection(name).catch((e) => this.notify.error(e.message));
    await this.state.refresh();
  }

  async importFromModal() {
    const base = this.importBase().trim();
    if (!base) return;
    this.importing.set(true);
    try {
      const report = await this.openapi.importFromUrl(base);
      await this.state.refresh();
      const quality =
        report.documented >= 0 ? ` (${report.documented}/${report.total} documented)` : '';
      this.notify.success(
        `imported "${report.title}": ${report.total} requests${quality} — add env var ${report.urlVar}`,
      );
      this.newTab.set(null);
    } catch (e) {
      this.notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      this.importing.set(false);
    }
  }

  async syncCollection(c: Collection) {
    if (!c.source) return;
    this.syncCollectionRef.set(c);
    this.syncRows.set(null);
    try {
      this.syncRows.set(await this.sync.diff(c));
    } catch (e) {
      this.syncCollectionRef.set(null);
      this.notify.error(e instanceof Error ? e.message : String(e));
    }
  }

  toggleSyncRow(row: SyncRow) {
    row.checked = !row.checked;
    this.syncRows.update((rows) => (rows ? [...rows] : rows));
  }

  async applySync() {
    const collection = this.syncCollectionRef();
    const rows = this.syncRows();
    if (!collection || !rows) return;
    this.applying.set(true);
    try {
      const counts = await this.sync.apply(collection, rows);
      await this.state.refresh();
      this.syncRows.set(null);
      this.syncCollectionRef.set(null);
      const parts = Object.entries(counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`);
      this.notify.success(parts.length ? `synced: ${parts.join(', ')}` : 'nothing to apply');
    } catch (e) {
      this.notify.error(e instanceof Error ? e.message : String(e));
    } finally {
      this.applying.set(false);
    }
  }

  async renameCollection(id: number, oldName: string) {
    const name = await this.dialogs.prompt('rename collection', oldName);
    if (!name?.trim() || name === oldName) return;
    await this.api.updateCollection(id, { name: name.trim() }).catch((e) => this.notify.error(e.message));
    await this.state.refresh();
  }

  async removeCollection(id: number) {
    if (!(await this.dialogs.confirm('delete collection and all its requests?'))) return;
    const openBelongsToIt = this.state.selected()?.collectionId === id;
    await this.api.deleteCollection(id).catch((e) => this.notify.error(e.message));
    await this.state.refresh();
    if (openBelongsToIt) this.router.navigate(['/']); // close its opened request
  }

  addRequest(collectionId: number) {
    this.state.newRequest(collectionId);
    this.response.set(null);
  }

  pretty(body: string): string {
    try {
      return JSON.stringify(JSON.parse(body), null, 2);
    } catch {
      return body;
    }
  }
}
