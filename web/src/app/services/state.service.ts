import { Injectable, computed, inject, signal } from '@angular/core';
import { Collection, Env, HttpMethod, Project, ReqHeader, SavedRequest } from '../models';
import { ApiService } from './api.service';

export interface Draft {
  id: number | null; // null = not saved yet
  collectionId: number | null;
  name: string;
  method: HttpMethod;
  url: string;
  headers: ReqHeader[];
  body: string;
}

/** App store: collections + envs from the API, the selected request and env. */
@Injectable({ providedIn: 'root' })
export class StateService {
  private readonly api = inject(ApiService);

  readonly collections = signal<Collection[]>([]);
  readonly envs = signal<Env[]>([]);
  readonly projects = signal<Project[]>([]);
  readonly currentEnvId = signal<number | null>(
    (Number(localStorage.getItem('noy.envId')) || null) || null,
  );
  readonly selectedId = signal<number | null>(null);
  readonly draft = signal<Draft>(emptyDraft());
  /** true while a request is open for editing (selected OR newly started). */
  readonly editing = signal(false);

  readonly currentEnv = computed(() =>
    this.envs().find((e) => e.id === this.currentEnvId()) ?? null,
  );
  readonly selected = computed<SavedRequest | null>(() => {
    const id = this.selectedId();
    for (const c of this.collections()) {
      const r = c.requests.find((x) => x.id === id);
      if (r) return r;
    }
    return null;
  });

  setCurrentEnv(id: number | null) {
    this.currentEnvId.set(id);
    if (id) localStorage.setItem('noy.envId', String(id));
    else localStorage.removeItem('noy.envId');
  }

  async refresh() {
    const [cols, envs, projects] = await Promise.all([
      this.api.listCollections(),
      this.api.listEnvs(),
      this.api.listProjects(),
    ]);
    this.collections.set(cols);
    this.envs.set(envs);
    this.projects.set(projects);
    if (this.currentEnvId() && !envs.some((e) => e.id === this.currentEnvId())) {
      this.setCurrentEnv(null);
    }
  }

  select(r: SavedRequest | null) {
    this.selectedId.set(r?.id ?? null);
    this.editing.set(r !== null);
    this.draft.set(
      r
        ? {
            id: r.id,
            collectionId: r.collectionId,
            name: r.name,
            method: r.method,
            url: r.url,
            headers: r.headers.length ? [...r.headers] : [{ key: '', value: '' }],
            body: r.body ?? '',
          }
        : emptyDraft(),
    );
  }

  newRequest(collectionId: number | null = null) {
    this.selectedId.set(null);
    this.editing.set(true);
    this.draft.set({ ...emptyDraft(), collectionId });
  }
}

export function emptyDraft(): Draft {
  return {
    id: null,
    collectionId: null,
    name: '',
    method: 'GET',
    url: '',
    headers: [{ key: '', value: '' }],
    body: '',
  };
}
