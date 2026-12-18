import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { cleanTripCodeInput, tripCodeSlots } from '../../../../../core/utils/trip-code.utils';
import { BannerComponent } from '../../../../../shared/components/banner/banner.component';
import { TripCodeError, retryMinutes } from '../../trip-join.utils';

/**
 * Inserimento del codice (#207, design F_Codice e F_Codice_Errore): titolo, 6 caselle e avvisi.
 * Le caselle sono il disegno di un unico campo vero (trasparente sopra di loro): incolla, tastiera del telefono,
 * correttore e lettori di schermo funzionano come su un campo normale. Presentazionale: il codice arriva dalla pagina.
 */
@Component({
  selector: 'app-code-entry',
  imports: [TranslatePipe, BannerComponent],
  templateUrl: './code-entry.component.html',
  styleUrl: './code-entry.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodeEntryComponent {
  /** Codice già pulito (maiuscolo, solo lettere e cifre, massimo 6). */
  readonly code = input('');
  /** Errore del server: caselle rosse e messaggio. */
  readonly error = input<TripCodeError | null>(null);
  /** Id del testo che spiega perché «Continua» è spento, per `aria-describedby`. */
  readonly describedBy = input<string | null>(null);
  readonly codeChange = output<string>();
  /** Invio dalla tastiera con il codice completo. */
  readonly submitted = output<void>();

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  protected readonly focused = signal(false);

  protected readonly slots = computed(() => tripCodeSlots(this.code()));
  /** Casella in cui finirà il prossimo carattere (l'ultima se il codice è completo). */
  protected readonly activeSlot = computed(() => Math.min(this.code().length, this.slots().length - 1));

  protected readonly errorKey = computed(() => {
    const e = this.error();
    return e ? `join.error_${e.kind}` : '';
  });
  protected readonly errorMinutes = computed(() => retryMinutes(this.error()?.retryAfterSeconds));
  /** Sotto l'errore: tentativi rimasti se il server li dice, altrimenti la regola dei 5 tentativi. */
  protected readonly attemptsLeft = computed(() => {
    const e = this.error();
    return e && (e.kind === 'invalid' || e.kind === 'expired') ? e.attemptsLeft : null;
  });
  protected readonly showAttemptsHint = computed(() => {
    const kind = this.error()?.kind;
    return kind === 'invalid' || kind === 'expired';
  });

  protected onInput(event: Event): void {
    const el = event.target as HTMLInputElement;
    const clean = cleanTripCodeInput(el.value);
    // Il campo mostra sempre il valore pulito: spazi, trattini e caratteri in più spariscono anche se incollati.
    if (el.value !== clean) el.value = clean;
    this.codeChange.emit(clean);
  }

  /** Porta il cursore sul campo (dopo «Riprova» o al primo ingresso). */
  focus(): void {
    this.field()?.nativeElement.focus({ preventScroll: true });
  }
}
