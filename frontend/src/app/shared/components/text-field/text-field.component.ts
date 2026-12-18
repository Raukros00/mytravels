import { ChangeDetectionStrategy, Component, computed, forwardRef, input, model, output, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

export type TextFieldType = 'text' | 'search' | 'email' | 'password' | 'tel' | 'url' | 'number';

let nextId = 0;

/**
 * Campo di testo e di ricerca Mercato (#190).
 * - Con i reactive forms: `<app-text-field label="Destinazione" formControlName="destination" />`.
 * - Con i signals: `<app-text-field label="Cerca" type="search" [(value)]="query" />`.
 * `type="search"` mostra la lente e il bordo paprika. L'errore va sotto il campo, legato con `aria-describedby`.
 * Il testo è sempre ≥16px, così iOS non ingrandisce la pagina.
 */
@Component({
  selector: 'app-text-field',
  templateUrl: './text-field.component.html',
  styleUrl: './text-field.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => TextFieldComponent), multi: true }],
  host: { class: 'mtf', '[class.mtf--search]': "type() === 'search'" },
})
export class TextFieldComponent implements ControlValueAccessor {
  readonly label = input.required<string>();
  /** Nasconde l'etichetta alla vista (resta per i lettori di schermo): tipico per la ricerca. */
  readonly hideLabel = input(false);
  readonly type = input<TextFieldType>('text');
  readonly placeholder = input('');
  readonly hint = input('');
  /** Messaggio d'errore già tradotto; vuoto = nessun errore. */
  readonly error = input('');
  readonly name = input<string | null>(null);
  readonly autocomplete = input<string | null>(null);
  readonly inputmode = input<string | null>(null);
  readonly required = input(false);
  readonly maxlength = input<number | null>(null);
  /** Disabilitato da template; con i reactive forms vale `control.disable()`. */
  readonly disabledInput = input(false, { alias: 'disabled' });

  readonly value = model('');
  readonly blurred = output<void>();
  /** Invio nel campo (es. ricerca). */
  readonly submitted = output<string>();

  protected readonly inputId = `mtf-${++nextId}`;
  protected readonly hintId = `${this.inputId}-hint`;
  protected readonly errorId = `${this.inputId}-error`;
  private readonly disabledByForm = signal(false);
  protected readonly isDisabled = computed(() => this.disabledInput() || this.disabledByForm());
  protected readonly describedBy = computed(() => {
    const ids = [this.error() ? this.errorId : '', this.hint() ? this.hintId : ''].filter(Boolean);
    return ids.length ? ids.join(' ') : null;
  });

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  protected onInput(event: Event): void {
    const v = (event.target as HTMLInputElement).value;
    this.value.set(v);
    this.onChange(v);
  }

  protected onBlur(): void {
    this.onTouched();
    this.blurred.emit();
  }

  protected onEnter(): void {
    this.submitted.emit(this.value());
  }

  writeValue(value: unknown): void {
    this.value.set(value == null ? '' : String(value));
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabledByForm.set(isDisabled);
  }
}
