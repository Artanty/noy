import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { SettingsService } from './settings.service';
import { ReqHeader } from '../models';

export interface OpenApiOperation {
  summary?: string;
  requestBody?: { content?: Record<string, { example?: unknown }> };
  'x-noy-auth'?: { header: string; template: string };
}
export type OpenApiSpecPaths = Record<string, Record<string, OpenApiOperation>>;
export interface OpenApiSpec {
  info?: { title?: string };
  paths?: OpenApiSpecPaths;
}

export interface ImportReport {
  title: string;
  total: number;
  documented: number;
}

/** Maps one spec operation to the noy@web request shape (shared by import and
 * sync — spec: feat/back/spec/openapi.md). URLs are {{base_url}}-relative so
 * the env switcher drives the target; x-noy-auth pre-creates the auth header
 * as a {{var}} template (secrets never travel in the spec). */
export function specToRequest(method: string, path: string, op: OpenApiOperation | undefined): {
  name: string;
  method: string;
  url: string;
  headers: ReqHeader[];
  body: string;
  specName: string;
} {
  const example = op?.requestBody?.content?.['application/json']?.example;
  const auth = op?.['x-noy-auth'];
  const specName = op?.summary || `${method.toUpperCase()} ${path}`;
  return {
    name: specName,
    method: method.toUpperCase(),
    url: `{{base_url}}${path}`,
    headers: auth?.header ? [{ key: auth.header, value: auth.template }] : [],
    body: example === undefined ? '' : JSON.stringify(example, null, 2),
    specName,
  };
}

/** Imports a project's runtime-generated OpenAPI spec (feat openapi,
 * spec: feat/back/spec/openapi.md) into noy@web as a collection. */
@Injectable({ providedIn: 'root' })
export class OpenapiImportService {
  private readonly api = inject(ApiService);
  private readonly settings = inject(SettingsService);

  /** Dialog default: the backend the app is currently pointed at. */
  get defaultBase(): string {
    return this.settings.apiBase();
  }

  async fetchSpec(base: string): Promise<OpenApiSpec> {
    const root = base.replace(/\/+$/, '');
    const res = await fetch(`${root}/openapi.json`);
    if (!res.ok) throw new Error(`openapi.json: ${res.status} ${res.statusText}`);
    const spec = (await res.json()) as OpenApiSpec;
    if (!spec.paths || typeof spec.paths !== 'object') {
      throw new Error('not an OpenAPI document (no paths) — is the openapi feat mounted there?');
    }
    return spec;
  }

  async importFromUrl(base: string): Promise<ImportReport> {
    const root = base.replace(/\/+$/, '');
    const spec = await this.fetchSpec(root);
    let documented = -1;
    try {
      const v = await (await fetch(`${root}/openapi/validate`)).json();
      documented = typeof v.documented === 'number' ? v.documented : -1;
    } catch {
      /* older feature version or unreachable — skip */
    }
    const entries = specEntries(spec);
    const collection = await this.api.createCollection(spec.info?.title?.trim() || root, root);
    for (const [method, path, op] of entries) {
      await this.api.createRequest(collection.id, specToRequest(method, path, op));
    }
    return { title: collection.name, total: entries.length, documented };
  }
}

export function specEntries(spec: OpenApiSpec): [string, string, OpenApiOperation | undefined][] {
  const methods = new Set(['get', 'post', 'put', 'patch', 'delete']);
  const out: [string, string, OpenApiOperation | undefined][] = [];
  for (const [path, ops] of Object.entries(spec.paths ?? {})) {
    for (const [method, op] of Object.entries(ops)) {
      if (methods.has(method)) out.push([method, path, op]);
    }
  }
  return out;
}
