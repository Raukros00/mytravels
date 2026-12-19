import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { parseLocalDateTime } from '../../../../../core/services/clock.service';
import { deadlineBounds, formatDeadlineLong, toLocalInputValue } from '../../proposal.utils';

let nextId = 0;

/**
 * Campo «Si vota fino a» (#202, anche per riaprire il voto #204): mostra la scadenza scritta per esteso
 * («Domenica 20 dicembre, 21:00») e sopra, trasparente, il selettore nativo di data e ora (`datetime-local`),
 * che su telefono apre la ruota del sistema. Limiti: da qualche minuto da adesso a 90 giorni.
 * Presentazionale: la scadenza la tiene la pagina.
 */
@Component({
  selector: 'app-deadline-field',
  template: `
    <label class="dl__label" [for]="inputId">{{ label() }}</label>
    <span class="dl__box" [class.dl__box--err]="!!error()">
      <span class="material-symbols-outlined dl__icon" aria-hidden="true">schedule</span>
      <span class="dl__text" [class.dl__text--ph]="!value()" aria-hidden="true">{{ text() }}</span>
      <input class="dl__input" type="datetime-local" [id]="inputId"
        [value]="inputValue()" [min]="bounds().min" [max]="bounds().max"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-describedby]="error() ? errorId : null"
        (click)="openPicker($event)" (input)="onInput($event)" (change)="onInput($event)" />
    </span>
    @if (error(); as e) {
      <span class="dl__error" [id]="errorId" role="alert">
        <span class="material-symbols-outlined" aria-hidden="true">error</span>{{ e }}
      </span>
    }
  `,
  styles: [`
    :host { display: flex; flex-direction: column; gap: 8px; }
    .dl__label { font: 700 13px var(--font-sans); color: var(--ink); }
    .dl__box {
      position: relative;
      display: flex;
      align-items: center;
      gap: 10px;
      height: 52px;
      padding: 0 18px;
      border-radius: var(--radius-controllo);
      background: var(--card);
      box-shadow: inset 0 0 0 1.5px var(--lino-500);
      font: 500 16px var(--font-sans);
      color: var(--ink);
    }
    .dl__box:focus-within { box-shadow: inset 0 0 0 2px var(--ink), 0 0 0 4px var(--paprika-100); }
    .dl__box--err, .dl__box--err:focus-within { box-shadow: inset 0 0 0 2px var(--danger); }
    .dl__icon { font-size: 20px; }
    .dl__text { flex-grow: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dl__text--ph { color: var(--ink-muted); }
    /* Il selettore nativo copre tutto il campo: un tocco ovunque lo apre. Testo a 16px: niente zoom su iOS. */
    .dl__input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      border: none;
      font-size: 16px;
      cursor: pointer;
    }
    .dl__error { display: flex; gap: 6px; align-items: flex-start; font: 600 13px/1.4 var(--font-sans); color: var(--danger-ink); }
    .dl__error .material-symbols-outlined { font-size: 18px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeadlineFieldComponent {
  readonly value = input<Date | null>(null);
  /** Ora attuale dell'app (orologio dell'app, simulabile in sviluppo). */
  readonly now = input.required<Date>();
  readonly label = input('Si vota fino a');
  /** Messaggio d'errore già pronto; vuoto = nessuno. */
  readonly error = input<string | null>(null);
  readonly valueChange = output<Date | null>();

  protected readonly inputId = `dl-${++nextId}`;
  protected readonly errorId = `${this.inputId}-error`;
  protected readonly bounds = computed(() => deadlineBounds(this.now()));
  protected readonly inputValue = computed(() => {
    const v = this.value();
    return v ? toLocalInputValue(v) : '';
  });
  protected readonly text = computed(() => {
    const v = this.value();
    return v ? formatDeadlineLong(v, this.now()) : 'Scegli data e ora';
  });

  protected onInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value;
    const date = raw ? parseLocalDateTime(raw) : null;
    const current = this.value();
    if ((date?.getTime() ?? null) === (current?.getTime() ?? null)) return;
    this.valueChange.emit(date);
  }

  /** Su desktop il selettore si apre solo dall'icona: lo si apre al clic su tutto il campo. */
  protected openPicker(event: Event): void {
    const el = event.target as HTMLInputElement & { showPicker?: () => void };
    try {
      el.showPicker?.();
    } catch {
      // Non supportato o non permesso: resta la digitazione da tastiera.
    }
  }
}
