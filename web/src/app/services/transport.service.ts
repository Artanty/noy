import { Injectable, inject } from '@angular/core';
import { Env, ReqHeader, ResponseState } from '../models';
import { SettingsService } from './settings.service';
import { Draft } from './state.service';

/** Sends a request: default transport is the noy /thru pass-through (the call
 * leaves from noy's network, not the browser's — the UI stays "natural", the
 * conversion to thru format happens here). 'web' = plain direct fetch. */
@Injectable({ providedIn: 'root' })
export class TransportService {
  private readonly settings = inject(SettingsService);

  async send(draft: Draft, env: Env | null, secrets: Record<string, string> = {}): Promise<ResponseState> {
    const vars = varMap(env, secrets);
    const url = substitute(draft.url, vars);
    const headers = draft.headers
      .filter((h) => h.key.trim())
      .map((h) => ({ key: h.key, value: substitute(h.value, vars) }) as ReqHeader);
    const withBody = draft.method !== 'GET'; // POST/PUT/PATCH carry the body (DELETE ignores it)
    const body = withBody ? substitute(draft.body, vars) : '';
    const started = performance.now();
    const via = this.settings.transport();
    try {
      const res =
        via === 'thru'
          ? await fetch(this.settings.thruBase(), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                target: url,
                targetMethod: draft.method,
                ...(headers.length ? { targetHeaders: headerRecord(headers) } : {}),
                ...(body ? { targetBody: body } : {}),
              }),
            })
          : await fetch(url, {
              method: draft.method,
              headers: body
                ? { ...headerRecord(headers), 'Content-Type': 'application/json' }
                : headerRecord(headers),
              body: withBody && body ? body : undefined,
            });
      const text = await res.text();
      return {
        status: res.status,
        statusText: res.statusText,
        headers: [...res.headers.entries()],
        body: text,
        elapsedMs: Math.round(performance.now() - started),
        via,
      };
    } catch (err) {
      return {
        status: 0,
        statusText: '',
        headers: [],
        body: '',
        elapsedMs: Math.round(performance.now() - started),
        via,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}

/** Merge plain vars + secret values (fetched separately) into {{key}} map. */
export function varMap(env: Env | null, secrets: Record<string, string> = {}): Record<string, string> {
  const map: Record<string, string> = {};
  if (!env) return map;
  for (const v of env.vars) {
    map[v.key] = v.isSecret ? (secrets[`${env.id}:${v.key}`] ?? '') : (v.value ?? '');
  }
  return map;
}

/** {{key}} -> value. Unknown keys stay verbatim (visible in the response). */
export function substitute(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (all, key) => (key in vars ? vars[key] : all));
}

function headerRecord(headers: ReqHeader[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const h of headers) out[h.key] = h.value;
  return out;
}
