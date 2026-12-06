import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';

interface OpenApiOperation {
  summary?: string;
}
interface OpenApiSpec {
  info?: { title?: string };
  paths?: Record<string, Record<string, OpenApiOperation>>;
}

export interface ImportReport {
  title: string;
  total: number;
  documented: number;
}

/** Imports a project's runtime-generated OpenAPI spec (feat openapi,
 * spec: feat/back/spec/openapi.md) into noy@web as a collection. URLs become
 * {{base_url}}<path> so the env switcher (dev/prod) drives the target. */
@Injectable({ providedIn: 'root' })
export class OpenapiImportService {
  private readonly api = inject(ApiService);

  async importFromUrl(base: string): Promise<ImportReport> {
    const root = base.replace(/\/+$/, '');
    const specRes = await fetch(`${root}/openapi.json`);
    if (!specRes.ok) throw new Error(`openapi.json: ${specRes.status} ${specRes.statusText}`);
    const spec = (await specRes.json()) as OpenApiSpec;
    if (!spec.paths || typeof spec.paths !== 'object') {
      throw new Error('not an OpenAPI document (no paths) — is the openapi feat mounted there?');
    }
    // optional quality check; absence of /openapi/validate is not fatal
    let documented = -1;
    try {
      const v = await (await fetch(`${root}/openapi/validate`)).json();
      documented = typeof v.documented === 'number' ? v.documented : -1;
    } catch {
      /* older feature version or unreachable — skip */
    }

    const title = spec.info?.title?.trim() || root;
    const collection = await this.api.createCollection(title);
    const methods = new Set(['get', 'post', 'put', 'patch', 'delete']);
    let total = 0;
    for (const [path, ops] of Object.entries(spec.paths)) {
      for (const [method, op] of Object.entries(ops)) {
        if (!methods.has(method)) continue;
        total++;
        await this.api.createRequest(collection.id, {
          name: op?.summary || `${method.toUpperCase()} ${path}`,
          method: method.toUpperCase() === 'GET' ? 'GET' : 'POST',
          url: `{{base_url}}${path}`,
          headers: [],
          body: '',
        });
      }
    }
    return { title, total, documented };
  }
}
