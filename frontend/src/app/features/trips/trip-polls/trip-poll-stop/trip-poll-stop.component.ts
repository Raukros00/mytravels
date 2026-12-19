import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TripPoll } from '../../../../core/models/trip-poll.model';
import { deadlineInfo, optionName, pollTime } from '../trip-poll.utils';

/**
 * Tappa «da decidere» (#230, #231) nell'elenco delle tappe di Oggi e dell'Itinerario: un voto del pasto (#235) con
 * orario, «3 proposte · votate entro le 18:00» o il proprio voto; un tocco apre le proposte per votare o ritirare
 * il voto. Presentazionale: il voto lo salva chi la usa.
 */
@Component({
  selector: 'li[app-trip-poll-stop]',
  imports: [TranslatePipe],
  templateUrl: './trip-poll-stop.component.html',
  styleUrl: './trip-poll-stop.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'tps',
    'data-cy': 'poll-stop',
    '[attr.data-poll-id]': 'poll().id',
    '[class.tps--open]': 'expanded()'
  }
})
export class TripPollStopComponent {
  readonly poll = input.required<TripPoll>();
  /** Oggi (`yyyy-MM-dd`, dall'orologio dell'app) per dire «entro le 18:00» o la data. */
  readonly today = input.required<string>();
  readonly saving = input(false);
  /** Vota un'opzione; null ritira il voto. */
  readonly vote = output<string | null>();

  protected readonly expanded = signal(false);

  protected readonly time = computed(() => pollTime(this.poll()));
  /** «votate entro le 18:00» (oggi) o «entro il 15/11 alle 18:00». */
  protected readonly deadline = computed(() => {
    const d = this.poll().status === 'open' ? deadlineInfo(this.poll().deadline, this.today()) : null;
    if (!d) return null;
    const [, month, day] = d.date.split('-');
    return {
      key: d.when === 'today' ? 'trip.polls.deadline_today' : 'trip.polls.deadline_later',
      params: { time: d.time, date: `${day}/${month}` }
    };
  });
  protected readonly myChoice = computed(() => {
    const p = this.poll();
    const mine = p.options.find(o => o.id === p.myOptionId);
    return mine ? optionName(mine) : null;
  });
  protected readonly options = computed(() => this.poll().options.map(o => ({ ...o, name: optionName(o) })));
  protected readonly panelId = computed(() => `poll-${this.poll().id}`);

  protected toggle(): void {
    this.expanded.update(v => !v);
  }

  /** Apre le proposte (dal riepilogo «voti che aspettano te»). */
  open(): void {
    this.expanded.set(true);
  }
}
