import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Group } from '../../../../../core/models/group.model';
import { TripPoll } from '../../../../../core/models/trip-poll.model';
import { ClockService } from '../../../../../core/services/clock.service';
import { I18nService } from '../../../../../core/services/i18n.service';
import { todayIso } from '../../../../../core/utils/date.utils';
import { AvatarGroupComponent } from '../../../../../shared/components/avatar-group/avatar-group.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { ListRowComponent } from '../../../../../shared/components/list-row/list-row.component';
import { UserAvatarComponent } from '../../../../../shared/components/user-avatar/user-avatar.component';
import { TripPollsStore } from '../../../trip-polls/data-access/trip-polls.store';
import { deadlineInfo, optionName } from '../../../trip-polls/trip-poll.utils';
import { TripTeamStore } from '../../data-access/trip-team.store';
import { DecisionItem, TripDecisionsComponent } from '../../components/trip-decisions/trip-decisions.component';
import { TripRulesComponent } from '../../components/trip-rules/trip-rules.component';
import { TripJoinCodeComponent } from '../../components/trip-join-code/trip-join-code.component';
import { TripRulesChange } from '../../models/trip-team.model';
import { mealPollTitleKey } from '../../trip-food.utils';
import { I18nText, crewRoleTexts, groupMetaTexts, openDecisions } from '../../trip-gruppo.utils';

/**
 * Sezione Gruppo del viaggio (#234) in stile Mercato: il gruppo («insieme dal 2023 · 6 viaggi · 61 posti provati»),
 * chi c'è con il ruolo nel viaggio (#237), «Invita qualcuno» (codice del viaggio, #207), le decisioni aperte (#235)
 * e le regole del viaggio (#237). Contenitore: legge gli store e passa i dati ai presentazionali.
 */
@Component({
  selector: 'app-trip-crew-section',
  imports: [RouterLink, TranslatePipe, AvatarGroupComponent, ButtonComponent, ListRowComponent, UserAvatarComponent,
    TripDecisionsComponent, TripRulesComponent, TripJoinCodeComponent],
  templateUrl: './trip-crew-section.component.html',
  styleUrl: './trip-crew-section.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripCrewSectionComponent {
  private readonly team = inject(TripTeamStore);
  private readonly polls = inject(TripPollsStore);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly translate = inject(TranslateService);

  readonly tripId = input.required<string>();
  readonly group = input<Group | null>(null);
  readonly currentUserId = input<string | undefined>(undefined);
  /** Admin del gruppo: genera e revoca il codice per unirsi (#207). */
  readonly isAdmin = input(false);
  readonly foodLink = input<readonly unknown[]>([]);

  protected readonly inviteOpen = signal(false);

  constructor() {
    effect(() => {
      const id = this.tripId();
      const groupId = this.group()?.id ?? null;
      untracked(() => {
        this.team.load(id, groupId);
        this.polls.load(id);
      });
    });
  }

  protected readonly members = computed(() => this.group()?.members ?? []);
  protected readonly rules = this.team.rules;
  protected readonly saving = this.team.saving;
  protected readonly pollBusy = this.polls.isSaving;

  protected readonly groupMeta = computed(() => {
    this.i18n.currentLang();
    const stats = this.team.stats();
    return this.join(groupMetaTexts(this.group()?.createdAt, stats));
  });

  protected readonly people = computed(() => {
    this.i18n.currentLang();
    const crew = new Map((this.team.crew()?.members ?? []).map(c => [c.memberId, c]));
    const me = this.currentUserId();
    return this.members().map(m => ({
      member: m,
      name: m.id === me ? `${m.name} · ${this.translate.instant('trip.group.you')}` : m.name,
      roles: this.join(crewRoleTexts(crew.get(m.id), m.role))
    }));
  });

  private readonly tripPolls = computed(() => this.polls.polls(this.tripId()));
  protected readonly waitingForMe = computed(() => this.tripPolls().filter(p => p.status === 'open' && !p.myOptionId).length);

  protected readonly decisions = computed<DecisionItem[]>(() => {
    this.i18n.currentLang();
    const today = todayIso(this.clock.now());
    return openDecisions(this.tripPolls()).map(p => ({
      pollId: p.id,
      kind: p.kind,
      title: this.pollTitle(p, today),
      meta: this.pollMeta(p, today),
      waitingForMe: p.status === 'open' && !p.myOptionId,
      mode: p.kind === 'meal' ? 'link' : p.status === 'open' ? 'vote' : 'choose',
      options: p.options.map(o => ({ id: o.id, name: optionName(o), mine: o.mine }))
    }));
  });

  protected vote(e: { pollId: string; optionId: string | null }): void {
    this.polls.vote(this.tripId(), e.pollId, e.optionId);
  }

  protected choose(e: { pollId: string; optionId: string }): void {
    this.polls.choose(this.tripId(), e.pollId, e.optionId);
  }

  protected changeRules(change: TripRulesChange): void {
    this.team.updateRules(this.tripId(), change);
  }

  private pollTitle(p: TripPoll, today: string): string {
    if (p.kind === 'meal') return this.translate.instant(mealPollTitleKey(p, today), { day: p.day });
    return p.title ?? '';
  }

  /** «3 proposte · si chiude alle 18», «2 voti su 4 · hai votato», «Pareggio: scegli tu». */
  private pollMeta(p: TripPoll, today: string): string {
    const t = (key: string, params?: Record<string, unknown>) => this.translate.instant(key, params);
    if (p.status !== 'open') return t('trip.food.poll.tied');
    const parts: string[] = [];
    if (p.kind === 'meal') {
      parts.push(t(p.options.length === 1 ? 'trip.crew.decisions.proposals_one' : 'trip.crew.decisions.proposals_other', { count: p.options.length }));
    } else {
      parts.push(t('trip.crew.decisions.votes', { voted: p.votedCount, total: p.eligibleVoters }));
    }
    const info = deadlineInfo(p.deadline, today);
    if (info) {
      parts.push(info.when === 'today' ? t('trip.food.poll.closes_at', { time: info.time })
        : t('trip.food.poll.closes_on', {
          date: new Date(info.date + 'T12:00:00').toLocaleDateString(this.i18n.currentLang() === 'en' ? 'en-GB' : 'it-IT', { weekday: 'short', day: 'numeric' }),
          time: info.time
        }));
    }
    if (p.myOptionId) parts.push(t('trip.crew.decisions.voted'));
    return parts.join(' · ');
  }

  private join(texts: I18nText[]): string {
    return texts.map(x => this.translate.instant(x.key, x.params)).join(' · ');
  }
}
