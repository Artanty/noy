import { Injectable, signal } from '@angular/core';

interface PendingDialog {
  title: string;
  input: boolean;
  value: string;
  resolve: (result: string | boolean | null) => void;
}

/** In-app replacements for browser prompt()/confirm() — modal overlay driven
 * by signals, resolved via Promises. */
@Injectable({ providedIn: 'root' })
export class DialogsService {
  readonly dialog = signal<PendingDialog | null>(null);

  prompt(title: string, value = ''): Promise<string | null> {
    return new Promise((resolve) => {
      this.dialog.set({ title, input: true, value, resolve: resolve as never });
    });
  }

  confirm(title: string): Promise<boolean> {
    return new Promise((resolve) => {
      this.dialog.set({ title, input: false, value: '', resolve: resolve as never });
    });
  }

  settle(result: string | boolean | null) {
    const d = this.dialog();
    this.dialog.set(null);
    d?.resolve(result);
  }
}
