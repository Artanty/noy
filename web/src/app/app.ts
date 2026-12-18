import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UiOverlay } from './ui/ui';
import { FeatureSlotComponent } from './features/feature-slot.component';
import { FEAT_URL } from './features/features.config';



@Component({
  imports: [RouterOutlet, UiOverlay, FeatureSlotComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  // <deploy-info> direct attrs (precedence: direct > src > defaults).
  // TAG_VERSION/COMMIT are serf-injected build-time rows — absent locally, and
  // the badge stays silent on dev versions (0.0.0.x) by design.
  readonly deployInfoAttrs: Record<string, string> = {
    version: process.env['TAG_VERSION'] || '0.0.0.0',
    project: 'noy',
    repo: 'Artanty/noy',
    manifest: `${FEAT_URL}/manifest.json`,
    ...(process.env['COMMIT'] ? { commit: process.env['COMMIT'] } : {}),
  };
}
