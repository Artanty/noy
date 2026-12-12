export interface ReqHeader {
  key: string;
  value: string;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface SavedRequest {
  id: number;
  collectionId: number;
  name: string;
  method: HttpMethod;
  url: string;
  headers: ReqHeader[];
  body: string;
  pos: number;
  /** Spec summary as last imported/synced — distinguishes user renames
   * (conflict) from backend renames (update) during sync. */
  specName?: string | null;
}

export interface Collection {
  id: number;
  name: string;
  pos: number;
  /** OpenAPI-import origin (backend base URL); set = sync is available. */
  source?: string | null;
  requests: SavedRequest[];
}

export interface EnvVar {
  id?: number;
  key: string;
  value: string | null; // null = secret value redacted server-side ("unchanged" on save)
  isSecret: boolean;
  projectId?: number | null; // null = 'any'
}

export interface Project {
  id: number;
  name: string;
}

export interface Env {
  id: number;
  name: string;
  vars: EnvVar[];
}

export interface ResponseState {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
  elapsedMs: number;
  via: 'thru' | 'web';
  error?: string;
}
