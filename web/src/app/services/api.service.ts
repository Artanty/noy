import { Injectable, inject } from '@angular/core';
import { Collection, Env, EnvVar, Project, SavedRequest } from '../models';
import { SettingsService } from './settings.service';

/** Thin fetch wrapper over the noy /api CRUD. Plain fetch (not HttpClient):
 * the base URL is a runtime setting and requests need custom error shapes. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly settings = inject(SettingsService);

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    const base = this.settings.apiBase().replace(/\/+$/, '');
    if (!base) {
      // without this guard the fetch goes to our own origin and the SPA's
      // index.html (200, HTML) comes back — res.json() then dies with
      // "Unexpected token '<'"
      throw new Error('backend URL is not set — configure it in settings');
    }
    const res = await fetch(`${base}/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
    if (!res.ok) {
      let detail = res.statusText;
      try {
        detail = (await res.json()).error ?? detail;
      } catch {
        /* keep statusText */
      }
      throw new Error(`${res.status}: ${detail}`);
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new Error(`${base}/api${path} returned non-JSON (is the backend URL correct?)`);
    }
  }

  // collections
  listCollections() {
    return this.call<Collection[]>('/collections');
  }
  createCollection(name: string, source?: string) {
    return this.call<Collection>('/collections', {
      method: 'POST',
      body: JSON.stringify(source ? { name, source } : { name }),
    });
  }
  updateCollection(id: number, body: { name?: string; source?: string | null }) {
    return this.call<{ id: number }>(`/collections/${id}`, { method: 'PUT', body: JSON.stringify(body) });
  }
  deleteCollection(id: number) {
    return this.call(`/collections/${id}`, { method: 'DELETE' });
  }

  // requests
  createRequest(collectionId: number, body: object) {
    return this.call<SavedRequest>(`/collections/${collectionId}/requests`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }
  updateRequest(id: number, body: object) {
    return this.call<SavedRequest>(`/requests/${id}`, { method: 'PUT', body: JSON.stringify(body) });
  }
  deleteRequest(id: number) {
    return this.call(`/requests/${id}`, { method: 'DELETE' });
  }

  // envs
  listEnvs() {
    return this.call<Env[]>('/envs');
  }

  // projects
  listProjects() {
    return this.call<Project[]>('/projects');
  }
  createProject(name: string) {
    return this.call<Project>('/projects', { method: 'POST', body: JSON.stringify({ name }) });
  }
  updateProject(id: number, name: string) {
    return this.call<{ id: number }>(`/projects/${id}`, { method: 'PUT', body: JSON.stringify({ name }) });
  }
  deleteProject(id: number) {
    return this.call(`/projects/${id}`, { method: 'DELETE' });
  }
  createEnv(name: string) {
    return this.call<Env>('/envs', { method: 'POST', body: JSON.stringify({ name }) });
  }
  renameEnv(id: number, name: string) {
    return this.call<{ id: number }>(`/envs/${id}`, { method: 'PUT', body: JSON.stringify({ name }) });
  }
  deleteEnv(id: number) {
    return this.call(`/envs/${id}`, { method: 'DELETE' });
  }
  putEnvVars(id: number, vars: EnvVar[]) {
    return this.call<Env>(`/envs/${id}/vars`, { method: 'PUT', body: JSON.stringify({ vars }) });
  }

  // secrets (bearer-token gated)
  async getSecrets(): Promise<Record<string, string>> {
    const token = this.settings.secretsToken();
    if (!token) throw new Error('no secrets token');
    const base = this.settings.apiBase().replace(/\/+$/, '');
    if (!base) throw new Error('backend URL is not set — configure it in settings');
    const res = await fetch(`${base}/api/secrets`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`secrets: ${res.status} ${res.statusText}`);
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error('secrets: non-JSON response (is the backend URL correct?)');
    }
  }
}
