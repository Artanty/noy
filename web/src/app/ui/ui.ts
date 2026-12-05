import { Component, inject } from '@angular/core';
import { DialogsService } from '../services/dialogs.service';
import { NotifyService } from '../services/notify.service';

/** Toast stack + modal dialog overlay, rendered once from the app shell. */
@Component({
  selector: 'app-ui-overlay',
  template: `
    <div class="toasts">
      @for (t of notify.toasts(); track t.id) {
        <div class="toast" [class.error]="t.kind === 'error'" [class.success]="t.kind === 'success'">
          <span>{{ t.text }}</span>
          <button class="mini" (click)="notify.dismiss(t.id)">×</button>
        </div>
      }
    </div>

    @if (dialogs.dialog(); as d) {
      <div class="backdrop" (click)="cancel()">
        <div class="modal" (click)="$event.stopPropagation()">
          <p>{{ d.title }}</p>
          @if (d.input) {
            <input #inputEl [value]="d.value" (keydown.enter)="settle(inputEl.value)" (keydown.escape)="cancel()" />
            <div class="row">
              <button class="primary" (click)="settle(inputEl.value)">OK</button>
              <button (click)="cancel()">Cancel</button>
            </div>
          } @else {
            <div class="row">
              <button class="primary" (click)="settle(true)">Yes</button>
              <button (click)="cancel()">No</button>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: `
    .toasts { position: fixed; right: 14px; bottom: 14px; display: flex; flex-direction: column; gap: 8px; z-index: 1000; max-width: 420px; }
    .toast { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: 6px; background: #2c2c2c; border: 1px solid #444; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.5); }
    .toast.error { border-color: #7a3030; }
    .toast.success { border-color: #3d6b3d; }
    .toast button { background: none; border: none; color: #999; }
    .backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.55); display: flex; align-items: flex-start; justify-content: center; padding-top: 18vh; z-index: 1001; }
    .modal { background: #222; border: 1px solid #3a3a3a; border-radius: 8px; padding: 16px; width: min(420px, 90vw); box-shadow: 0 8px 30px rgba(0, 0, 0, 0.6); }
    .modal p { margin: 0 0 12px; }
    .modal input { width: 100%; margin-bottom: 12px; }
    .row { display: flex; gap: 8px; justify-content: flex-end; }
    .primary { background: #2c4a6d; }
  `,
})
export class UiOverlay {
  readonly notify = inject(NotifyService);
  readonly dialogs = inject(DialogsService);

  settle(result: string | boolean) {
    this.dialogs.settle(result);
  }

  cancel() {
    this.dialogs.settle(null);
  }
}
