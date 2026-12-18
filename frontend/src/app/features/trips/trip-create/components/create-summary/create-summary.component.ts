import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TITLE_MAX } from '../../trip-wizard.model';

/**
 * Passo 4 «Come lo chiamiamo?»: nome del viaggio con il contatore dei caratteri.
 * Presentazionale: il nome lo tiene la pagina.
 */
@Component({
  selector: 'app-create-summary',
  templateUrl: './create-summary.component.html',
  styleUrl: './create-summary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateSummaryComponent {
  readonly title = input.required<string>();
  /** Messaggio d'errore sotto il nome (già tradotto); vuoto = nessun errore. */
  readonly titleError = input('');
  readonly titleChange = output<string>();

  protected readonly max = TITLE_MAX;
  protected readonly count = computed(() => this.title().length);

  protected onInput(event: Event): void {
    this.titleChange.emit((event.target as HTMLInputElement).value);
  }
}
