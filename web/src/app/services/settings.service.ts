import { Injectable, computed, signal } from '@angular/core';

export type Transport = 'thru' | 'web';

/** Default noy backend (VDS prod, behind nginx /noy). Bare-IP host → plain http. */
export const DEFAULT_API_BASE = 'http://188.225.26.46/noy';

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
    this.apiBase.set(v);
    localStorage.setItem('noy.apiBase', v);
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
