import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { ChipComponent } from '../../../../../shared/components/chip/chip.component';
import { IconButtonComponent } from '../../../../../shared/components/icon-button/icon-button.component';
import { TagComponent } from '../../../../../shared/components/tag/tag.component';
import {
  CalendarMonth, RangePick, dateRangeError, dayLabel, dayMonth, dayNumber, dayRole, formatLongRange, isMonthBefore, monthGrid,
  monthOf, monthTitle, pickDay, shiftMonth, stayLength,
} from '../../trip-create.utils';

const WEEKDAYS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

/**
 * Passo 2 «Quando?» (#196): calendario con partenza e ritorno, riepilogo «4 giorni, 3 notti» ed errore per le date
 * non valide (ritorno prima della partenza; i giorni passati non si possono toccare).
 * «Più o meno» e «Non so ancora» restano spenti («In arrivo») finché l'app non gestisce i viaggi senza date.
 * Presentazionale: l'intervallo lo tiene la pagina.
 */
@Component({
  selector: 'app-create-when',
  imports: [ChipComponent, IconButtonComponent, TagComponent],
  templateUrl: './create-when.component.html',
  styleUrl: './create-when.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateWhenComponent {
  readonly range = input.required<RangePick>();
  /** Oggi, `yyyy-mm-dd` (dall'orologio dell'app). */
  readonly today = input.required<string>();
  /** Dentro un foglio (es. «Aggiungi delle date» di «Proponi al gruppo», #202): senza titolo né modi di scelta. */
  readonly embedded = input(false);
  readonly rangeChange = output<RangePick>();

  protected readonly weekdays = WEEKDAYS;
  /** Partenza scelta, altrimenti oggi: cambia solo quando cambia la partenza (scegliere il ritorno non sposta il mese). */
  private readonly anchor = computed(() => this.range().start ?? this.today());
  /** Mese visibile: quello della partenza scelta, altrimenti il mese corrente. */
  protected readonly month = linkedSignal<string, CalendarMonth>({ source: this.anchor, computation: iso => monthOf(iso) });
  protected readonly title = computed(() => monthTitle(this.month()));
  protected readonly canGoBack = computed(() => isMonthBefore(monthOf(this.today()), this.month()));
  protected readonly cells = computed(() => {
    const range = this.range();
    return monthGrid(this.month(), this.today()).map(c => c && {
      ...c,
      role: dayRole(range, c.iso),
      label: dayLabel(c.iso),
    });
  });

  protected readonly summary = computed(() => {
    const { start, end } = this.range();
    if (!start || !end) return null;
    return `${formatLongRange(start, end)} · ${stayLength(start, end)}`;
  });

  /** Messaggio d'errore, come nel design «Quando · errore». */
  protected readonly error = computed(() => {
    const { start, invalidEnd } = this.range();
    if (start && invalidEnd) {
      return `Hai scelto il ritorno prima della partenza (${dayMonth(start)}). Tocca la data di ritorno, dopo il ${dayNumber(start)}.`;
    }
    if (dateRangeError(start, this.range().end, this.today()) === 'past') {
      return 'La partenza è già passata: scegli un giorno da oggi in poi.';
    }
    return null;
  });

  /** Suggerimento sotto il calendario mentre si sceglie. */
  protected readonly hint = computed(() => {
    const { start, end, invalidEnd } = this.range();
    if (invalidEnd) return null;
    if (!start) return 'Tocca il giorno della partenza.';
    if (!end) return `Partenza ${formatLongRange(start, null).toLocaleLowerCase('it-IT')}: ora tocca il giorno del ritorno.`;
    return null;
  });

  protected prevMonth(): void {
    if (this.canGoBack()) this.month.update(m => shiftMonth(m, -1));
  }

  protected nextMonth(): void {
    this.month.update(m => shiftMonth(m, 1));
  }

  protected pick(iso: string, past: boolean): void {
    if (past) return;
    this.rangeChange.emit(pickDay(this.range(), iso));
  }
}
