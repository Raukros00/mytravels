import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalComponent } from '../../../../../shared/components/modal/modal.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { MEAL_DEFAULT_TIMES } from '../../../../../core/utils/day-schedule.utils';
import { tripDayDate } from '../../../../../core/utils/live-day.utils';
import { localDeadlineIso } from '../../trip-food.utils';

export interface ProposeValue {
  day: number;
  meal: string;
  startTime: string | null;
  deadline: string | null;
}

/** Voto del pasto già aperto (giorno e pasto): la proposta si aggiunge lì. */
export interface OpenMealSlot {
  day: number;
  meal: string;
}

const MEALS = ['breakfast', 'lunch', 'aperitivo', 'dinner', 'snack'] as const;

/**
 * «Proponi al gruppo» (#232, backend #235): sceglie giorno e pasto del voto in cui proporre il posto. Se per quel
 * pasto c'è già un voto aperto la proposta si aggiunge, altrimenti si apre il voto: la chiusura è automatica (regole
 * del viaggio, #237) oppure, quando il server lo chiede, una scadenza indicata qui.
 */
@Component({
  selector: 'app-trip-propose-modal',
  imports: [TranslatePipe, ModalComponent, ButtonComponent],
  templateUrl: './trip-propose-modal.component.html',
  styleUrl: './trip-propose-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripProposeModalComponent {
  readonly isOpen = input(false);
  readonly placeName = input('');
  readonly days = input<readonly number[]>([]);
  readonly startDate = input<string | undefined>(undefined);
  readonly initialDay = input(1);
  readonly initialMeal = input('dinner');
  readonly openSlots = input<readonly OpenMealSlot[]>([]);
  /** Il server non può chiudere il voto da solo: la scadenza diventa obbligatoria. */
  readonly needDeadline = input(false);
  readonly busy = input(false);
  readonly locale = input('it-IT');

  readonly closed = output<void>();
  readonly confirmed = output<ProposeValue>();

  protected readonly meals = MEALS;
  protected readonly day = signal(1);
  protected readonly meal = signal('dinner');
  protected readonly startTime = signal('');
  protected readonly deadline = signal('');

  protected readonly joinsOpen = computed(() => this.openSlots().some(s => s.day === this.day() && s.meal === this.meal()));
  protected readonly deadlineMissing = computed(() => this.needDeadline() && !this.joinsOpen() && !this.deadlineIso());
  private readonly deadlineIso = computed(() => {
    const [date, time] = this.deadline().split('T');
    return date && time ? localDeadlineIso(date, time.slice(0, 5)) : null;
  });

  constructor() {
    // All'apertura si riparte dai valori del posto.
    effect(() => {
      if (!this.isOpen()) return;
      const day = this.initialDay();
      const meal = this.initialMeal();
      untracked(() => {
        this.day.set(day);
        this.setMeal(meal);
        this.deadline.set('');
      });
    });
  }

  protected dayLabel(d: number): string {
    const start = this.startDate();
    if (!start) return '';
    const date = new Date(tripDayDate(start, d) + 'T12:00:00');
    return date.toLocaleDateString(this.locale(), { weekday: 'short', day: 'numeric', month: 'short' });
  }

  protected setDay(value: string): void {
    this.day.set(Number(value) || 1);
  }

  protected setMeal(value: string): void {
    this.meal.set(value);
    this.startTime.set(MEAL_DEFAULT_TIMES[value]?.start ?? '');
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected confirm(): void {
    if (this.deadlineMissing()) return;
    this.confirmed.emit({
      day: this.day(),
      meal: this.meal(),
      startTime: this.startTime() || null,
      deadline: this.deadlineIso()
    });
  }
}
