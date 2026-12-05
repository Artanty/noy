export interface ReqHeader {
  key: string;
  value: string;
}

export type HttpMethod = 'GET' | 'POST';

export interface SavedRequest {
  id: number;
  collectionId: number;
  name: string;
  method: HttpMethod;
  url: string;
  headers: ReqHeader[];
  body: string;
  pos: number;
}

export interface Collection {
  id: number;
  name: string;
  pos: number;
  requests: SavedRequest[];
}

export interface EnvVar {
  id?: number;
  key: string;
  value: string | null; // null = secret value redacted server-side ("unchanged" on save)
  isSecret: boolean;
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
