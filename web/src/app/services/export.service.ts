import { Injectable, inject } from '@angular/core';
import { Collection, Env } from '../models';
import { ApiService } from './api.service';
import { varMap } from './transport.service';

/** Postman export: one collection v2.1 file (all collections flattened) and
 * one environment file per env. Secret values are included only when the
 * secrets token is set and valid; otherwise exported empty. */
@Injectable({ providedIn: 'root' })
export class ExportService {
  private readonly api = inject(ApiService);

  async exportCollections(collections: Collection[]): Promise<void> {
    const doc = {
      info: {
        name: 'noy workspace',
        _postman_id: crypto.randomUUID(),
        description: 'Exported from noy@web',
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      item: collections.map((c) => ({
        name: c.name,
        item: c.requests.map((r) => ({
          name: r.name,
          request: {
            method: r.method,
            header: (r.headers ?? [])
              .filter((h) => h.key.trim())
              .map((h) => ({ key: h.key, value: h.value })),
            ...(r.method === 'POST' && r.body
              ? {
                  body: {
                    mode: 'raw',
                    raw: r.body,
                    options: { raw: { language: 'json' } },
                  },
                }
              : {}),
            url: { raw: r.url },
          },
        })),
      })),
    };
    download(`noy-collections.postman_collection.json`, JSON.stringify(doc, null, 2));
  }

  async exportEnv(env: Env): Promise<void> {
    let secrets: Record<string, string> = {};
    try {
      secrets = await this.api.getSecrets();
    } catch {
      // no token / invalid token -> secrets export with empty values
    }
    const vars = varMap(env, secrets);
    const doc = {
      name: env.name,
      values: env.vars.map((v) => ({
        key: v.key,
        value: v.isSecret ? (vars[v.key] ?? '') : (v.value ?? ''),
        enabled: true,
      })),
      _postman_variable_scope: 'environment',
    };
    download(`noy-${env.name}.postman_environment.json`, JSON.stringify(doc, null, 2));
  }
}

function download(filename: string, text: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
