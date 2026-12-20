import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { TripPoll } from '../../../../../core/models/trip-poll.model';
import { optionName } from '../../../trip-polls/trip-poll.utils';
import { initials } from '../../../../../shared/utils/ui.utils';

/** Persona citata nel voto: chi propone, chi manca. */
export interface PollPerson {
  id: string;
  name: string;
}

/**
 * Voto del pasto (#232, backend #235) in stile Mercato: «Cena di stasera · si chiude alle 18 · mancano 2 voti»,
 * le proposte con chi le ha fatte e i voti, **Vota** / **Ritira il voto**. Chiuso in pareggio: chi l'ha creato sceglie.
 * Presentazionale: testi già pronti negli input, azioni come output.
 */
@Component({
  selector: 'app-trip-meal-poll',
  imports: [TranslatePipe, ButtonComponent],
  templateUrl: './trip-meal-poll.component.html',
  styleUrl: './trip-meal-poll.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripMealPollComponent {
  readonly poll = input.required<TripPoll>();
  /** «Cena di stasera». */
  readonly heading = input.required<string>();
  /** «Si chiude alle 18 · mancano 2 voti» (aperto) o «Pareggio: scegli tu» (chiuso). */
  readonly meta = input('');
  readonly people = input<readonly PollPerson[]>([]);
  readonly currentUserId = input<string | undefined>(undefined);
  readonly busy = input(false);

  readonly vote = output<string>();
  readonly withdraw = output<void>();
  readonly remind = output<void>();
  readonly closePoll = output<void>();
  readonly choose = output<string>();
  readonly removeOption = output<string>();

  protected readonly open = computed(() => this.poll().status === 'open');
  protected readonly toChoose = computed(() => this.poll().status === 'closed' && this.poll().canManage);
  private readonly names = computed(() => new Map(this.people().map(p => [p.id, p.name])));

  protected readonly options = computed(() => {
    const me = this.currentUserId();
    const poll = this.poll();
    return poll.options.map(o => {
      const proposer = o.proposedBy ? this.names().get(o.proposedBy) ?? null : null;
      return {
        ...o,
        name: optionName(o),
        proposerName: o.proposedBy === me ? null : proposer,
        byMe: !!me && o.proposedBy === me,
        initials: initials(proposer),
        canRemove: this.open() && (poll.canManage || (!!me && o.proposedBy === me))
      };
    });
  });
}
