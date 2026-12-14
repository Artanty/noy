import { Injectable, computed, signal } from '@angular/core';

export type Transport = 'thru' | 'web';

/** Default noy backend: build-time .env row PRJ_NOY_API_URL (safe api v2
 * naming; inlined by @ngx-env/builder — bracket notation is required for the
 * inliner to see it), same pattern as safe@web. sslip host → https: the bare-IP
 * http:// URL is blocked as mixed content now that the SPA is served over https. */
export const DEFAULT_API_BASE = process.env['PRJ_NOY_API_URL'] || 'https://188-225-26-46.sslip.io/noy';

/** Runtime client settings — persisted in localStorage (secrets token in
 * sessionStorage only). The app is deployed to a separate origin from the
 * noy backend, so the API base is a setting, not a build-time constant. */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  readonly apiBase = signal<string>(localStorage.getItem('noy.apiBase') ?? DEFAULT_API_BASE);
  readonly transport = signal<Transport>(
    (localStorage.getItem('noy.transport') as Transport) ?? 'thru',
  );
  readonly thruBaseOverride = signal<string>(localStorage.getItem('noy.thruBase') ?? '');

  readonly secretsToken = signal<string>(sessionStorage.getItem('noy.secretsToken') ?? '');

  readonly thruBase = computed(
    () => this.thruBaseOverride() || `${this.apiBase()}/thru`,
  );

  setApiBase(v: string) {
    // blank = revert to the baked .env default (remove the override, don't store '')
    const value = v.trim();
    if (value) {
      this.apiBase.set(value);
      localStorage.setItem('noy.apiBase', value);
    } else {
      this.apiBase.set(DEFAULT_API_BASE);
      localStorage.removeItem('noy.apiBase');
    }
  }

  setTransport(v: Transport) {
    this.transport.set(v);
    localStorage.setItem('noy.transport', v);
  }

  setThruBaseOverride(v: string) {
    this.thruBaseOverride.set(v);
    localStorage.setItem('noy.thruBase', v);
  }

  setSecretsToken(v: string) {
    this.secretsToken.set(v);
    if (v) sessionStorage.setItem('noy.secretsToken', v);
    else sessionStorage.removeItem('noy.secretsToken');
  }
}
