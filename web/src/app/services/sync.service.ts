import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Collection, HttpMethod, SavedRequest } from '../models';
import { OpenApiSpec, specEntries, specToRequest, urlVarForSpec } from './openapi-import.service';

export type SyncKind = 'add' | 'remove' | 'update' | 'conflict';

export interface SyncRow {
  kind: SyncKind;
  key: string; // "METHOD /path/{param}" — the natural operation identity
  method: HttpMethod;
  path: string;
  saved?: SavedRequest;
  live?: { name: string; url: string; body: string; headers: { key: string; value: string }[] };
  /** pre-checked state: add/update default on, remove/conflict off */
  checked: boolean;
}

/**
 * Syncs a saved (imported) collection against its source backend's live
 * OpenAPI spec (spec: feat/back/spec/openapi.md). Matching key = (method,
 * path template) — no injected ids; a moved endpoint IS a remove+add.
 * User-modified saved requests surface as conflicts and are never clobbered.
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly api = inject(ApiService);

  /** Diff saved collection vs live spec (no writes). */
  async diff(collection: Collection): Promise<SyncRow[]> {
    const spec: OpenApiSpec = await fetchableSpec(collection.source!);
    const urlVar = urlVarForSpec(spec);
    const live = new Map<string, SyncRow['live'] & { method: string; path: string }>();
    for (const [method, path, op] of specEntries(spec)) {
      const req = specToRequest(method, path, op, urlVar);
      live.set(rowKey(method, path), {
        method,
        path,
        name: req.name,
        url: req.url,
        body: req.body,
        headers: req.headers,
      });
    }

    const rows: SyncRow[] = [];
    const matched = new Set<string>();
    for (const r of collection.requests) {
      const key = savedKey(r);
      const l = live.get(key);
      if (!l) {
        rows.push({ kind: 'remove', key, method: r.method, path: pathOf(r), saved: r, checked: false });
        continue;
      }
      matched.add(key);
      // specName = the summary as last written by import/sync. name ≠ specName
      // means the USER renamed it → conflict (never clobbered). name = specName
      // but ≠ live summary means the BACKEND renamed it → update.
      const specName = r.specName ?? l.name;
      const userRenamed = r.name !== specName;
      if (userRenamed) {
        rows.push({ kind: 'conflict', key, method: r.method, path: pathOf(r), saved: r, live: l, checked: false });
      } else if (r.name !== l.name || (r.body ?? '') !== (l.body ?? '') || headerDiff(r.headers, l.headers)) {
        rows.push({ kind: 'update', key, method: r.method, path: pathOf(r), saved: r, live: l, checked: true });
      }
    }
    for (const [key, l] of live) {
      if (!matched.has(key)) {
        rows.push({ kind: 'add', key, method: l.method.toUpperCase() as HttpMethod, path: l.path, live: l, checked: true });
      }
    }
    rows.sort((a, b) => a.key.localeCompare(b.key));
    return rows;
  }

  /** Apply checked rows. Returns per-kind counts. */
  async apply(collection: Collection, rows: SyncRow[]): Promise<Record<SyncKind, number>> {
    const counts = { add: 0, remove: 0, update: 0, conflict: 0 } as Record<SyncKind, number>;
    for (const row of rows) {
      if (!row.checked) continue;
      if (row.kind === 'add' && row.live) {
        await this.api.createRequest(collection.id, {
          name: row.live.name,
          method: row.method,
          url: row.live.url,
          headers: row.live.headers,
          body: row.live.body,
          specName: row.live.name,
        });
        counts.add++;
      } else if (row.kind === 'remove' && row.saved) {
        await this.api.deleteRequest(row.saved.id);
        counts.remove++;
      } else if (row.kind === 'update' && row.saved && row.live) {
        await this.api.updateRequest(row.saved.id, {
          name: row.live.name,
          method: row.method,
          url: row.live.url,
          headers: row.live.headers,
          body: row.live.body,
          specName: row.live.name,
        });
        counts.update++;
      }
    }
    return counts;
  }
}

/** "PUT /api/envs/{eid}/vars" — canonical (method, path-template) identity. */
function rowKey(method: string, path: string): string {
  return `${method.toUpperCase()} ${path}`;
}

/** Saved urls are "{{<var>}}<path>" — strip ANY placeholder prefix (legacy
 * collections used {{base_url}}, newer ones {{<title>_base_url}}). */
function pathOf(r: SavedRequest): string {
  return r.url.replace(/^\{\{[a-z0-9_]+\}\}/i, '');
}

function savedKey(r: SavedRequest): string {
  return rowKey(r.method, pathOf(r));
}

/** Import writes headers only from x-noy-auth; a header-row mismatch = update. */
function headerDiff(
  saved: { key: string; value: string }[] | undefined,
  live: { key: string; value: string }[] | undefined,
): boolean {
  const a = (saved ?? []).filter((h) => h.key.trim()).map((h) => `${h.key}: ${h.value}`);
  const b = (live ?? []).filter((h) => h.key.trim()).map((h) => `${h.key}: ${h.value}`);
  return a.join('\n') !== b.join('\n');
}

/** Re-exported helper so SyncService callers can fetch specs with import's error handling. */
export async function fetchableSpec(source: string): Promise<OpenApiSpec> {
  const root = source.replace(/\/+$/, '');
  const res = await fetch(`${root}/openapi.json`);
  if (!res.ok) throw new Error(`openapi.json: ${res.status} ${res.statusText}`);
  const spec = (await res.json()) as OpenApiSpec;
  if (!spec.paths || typeof spec.paths !== 'object') {
    throw new Error('not an OpenAPI document (no paths) — is the openapi feat mounted there?');
  }
  return spec;
}
