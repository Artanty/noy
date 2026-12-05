import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UiOverlay } from './ui/ui';

@Component({
  imports: [RouterOutlet, UiOverlay],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {}
