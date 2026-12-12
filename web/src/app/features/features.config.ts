// Frontend feature-slot config (same pattern as safe@web). FOR NOW a local
// constant — later this can be served by the backend, so flipping/moving
// features needs no app rebuild. Rows: which feature fills which slot, from
// where, at which version.
export interface FeatureRow {
  slot: string;
  id: string;
  element: string;
  baseUrl: string;
  version: string;
  namespace: string;
}

// NOTE: ngx-env inlines ONLY the bracket form process.env['KEY'] (dot syntax stays
// literal and throws "process is not defined" in the browser).
const FEAT_URL = `${process.env['FEAT_URL'] || 'https://feat.twc1.net'}`.replace(/\/+$/, '');

export { FEAT_URL };

export const FEATURE_ROWS: FeatureRow[] = [
  // app-version: <deploy-info> badge (feat version-display). Data comes as direct
  // attrs from App (build-time TAG_VERSION/COMMIT); the shell polls the feat
  // manifest and hot-swaps its renderer, so the pin below is just the bootstrap.
  { slot: 'app-version', id: 'version-display', element: 'deploy-info', baseUrl: FEAT_URL, version: 'v5', namespace: 'js-web' },
  // workspace-header: button-type features next to the settings gear (none yet).
  // Example (redeploy button riding noy@back's req recipe, like safe@web):
  //   { slot: 'workspace-header', id: 'redeploy', element: 'redeploy-button', baseUrl: FEAT_URL, version: 'v1', namespace: 'js-web' },
];
