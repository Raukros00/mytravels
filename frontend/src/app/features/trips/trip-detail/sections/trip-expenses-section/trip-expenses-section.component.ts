import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BudgetCategory, Trip, TripExpense } from '../../../../../core/models/trip.model';
import { I18nService } from '../../../../../core/services/i18n.service';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { TileComponent } from '../../../../../shared/components/tile/tile.component';
import { ListRowComponent } from '../../../../../shared/components/list-row/list-row.component';
import { ProgressBarComponent } from '../../../../../shared/components/progress-bar/progress-bar.component';
import { TagKind } from '../../../../../shared/components/tag/tag.component';
import { TripPaymentsStore } from '../../data-access/trip-payments.store';
import { TripTeamStore } from '../../data-access/trip-team.store';
import { DebtItem, TripDebtListComponent } from '../../components/trip-debt-list/trip-debt-list.component';
import { ExpenseItem, TripExpenseListComponent } from '../../components/trip-expense-list/trip-expense-list.component';
import { TripBudgetComponent } from '../../components/trip-budget/trip-budget.component';
import {
  ExpenseMember,
  FORMER_MEMBER_NAME,
  Transfer,
  computeBalances,
  expenseImpact,
  getCategoryInfo,
  isSettlement,
  simplifyDebts,
  totalSpent
} from '../../components/trip-expenses-tab/trip-expenses.utils';
import { allSplitEqually, categoryShare, debtReason, debtRows, expensesNewestFirst, formatMoney, myBalance, perPerson } from '../../trip-spese.utils';

const TAGS: Record<BudgetCategory, TagKind> = {
  food: 'food', transport: 'transport', accommodation: 'stay', activities: 'activity', other: 'expense'
};

/**
 * Sezione Spese del viaggio (#233) in stile Mercato: saldo personale con «Chiedi i soldi», totali (in tutto, a testa,
 * quota del cibo, budget), «Chi deve a chi» con «Ricorda» (#237) e «Segna come pagato», «Tutte le spese».
 * Gli importi sono quelli dell'app (stesso calcolo del server); aggiunta, modifica ed eliminazione restano alle
 * modali della pagina (output).
 */
@Component({
  selector: 'app-trip-expenses-section',
  imports: [TranslatePipe, ButtonComponent, TileComponent, ListRowComponent, ProgressBarComponent, TripDebtListComponent, TripExpenseListComponent, TripBudgetComponent],
  templateUrl: './trip-expenses-section.component.html',
  styleUrl: './trip-expenses-section.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripExpensesSectionComponent {
  private readonly payments = inject(TripPaymentsStore);
  private readonly team = inject(TripTeamStore);
  private readonly i18n = inject(I18nService);
  private readonly translate = inject(TranslateService);

  readonly trip = input.required<Trip>();
  /** Membri del gruppo più gli ex membri ancora presenti nelle spese. */
  readonly members = input<readonly ExpenseMember[]>([]);
  readonly currentUserId = input<string | undefined>(undefined);

  readonly addExpense = output<void>();
  readonly editExpense = output<TripExpense>();
  readonly deleteExpense = output<string>();
  readonly settle = output<Transfer>();

  constructor() {
    // Saldi del server (chi si può ricordare) all'apertura e dopo ogni cambio delle spese.
    effect(() => {
      const id = this.trip().id;
      void this.trip().expenses;
      untracked(() => {
        this.payments.load(id);
        // Regola «Dividi le spese in parti uguali» (#234) pronta per la modale delle spese.
        this.team.loadRules(id);
      });
    });
  }

  private readonly locale = computed(() => this.i18n.currentLang() === 'en' ? 'en-GB' : 'it-IT');
  protected readonly currency = computed(() => this.trip().currency || 'EUR');
  protected readonly expenses = computed(() => this.trip().expenses ?? []);
  private readonly transfers = computed(() => simplifyDebts(computeBalances(this.expenses())));
  protected readonly busy = this.payments.busy;
  private readonly memberMap = computed(() => new Map(this.members().map(m => [m.id, m])));

  protected readonly money = (amount: number) => formatMoney(amount, this.currency(), this.locale());

  protected readonly mine = computed(() => myBalance(this.transfers(), this.currentUserId()));
  /** «Chiedi i soldi»: almeno un debitore che si può ricordare ora (dice il server). */
  protected readonly canAsk = computed(() => {
    const me = this.currentUserId();
    return !!this.payments.balances()?.debts.some(d => d.to === me && d.canRemind);
  });

  protected readonly spent = computed(() => totalSpent(this.expenses()));
  protected readonly perPerson = computed(() => perPerson(this.expenses(), this.members().filter(m => !m.former).length));
  protected readonly food = computed(() => categoryShare(this.expenses(), 'food'));
  protected readonly budget = computed(() => this.trip().budgetEstimate || 0);
  protected readonly budgetPercent = computed(() => this.budget() > 0 ? Math.min(100, (this.spent() / this.budget()) * 100) : 0);
  protected readonly realCount = computed(() => this.expenses().filter(e => !isSettlement(e)).length);
  protected readonly equalSplit = computed(() => allSplitEqually(this.expenses()));
  protected readonly showDebts = computed(() => this.members().filter(m => !m.former).length > 1 || this.expenses().length > 0);

  protected readonly debts = computed<DebtItem[]>(() => {
    this.i18n.currentLang();
    const me = this.currentUserId();
    const balances = this.payments.balances();
    return debtRows(this.transfers(), this.members(), me).map(row => {
      if (row.kind === 'even') {
        const m = this.member(row.member);
        return {
          key: `even-${row.member}`, kind: 'even', user: m, debtorName: m.name, transfer: null, remind: 'none',
          text: row.member === me ? this.t('trip.expenses.you_even') : this.t('trip.expenses.even', { name: m.name }),
          meta: this.t('trip.expenses.even_meta')
        };
      }
      const from = this.member(row.from);
      const to = this.member(row.to);
      const amount = this.money(row.amount);
      const text = row.kind === 'owed-me' ? this.t('trip.expenses.owes_you', { name: from.name, amount })
        : row.kind === 'i-owe' ? this.t('trip.expenses.you_owe', { name: to.name, amount })
          : this.t('trip.expenses.owes', { from: from.name, to: to.name, amount });
      const reason = debtReason(this.expenses(), row.from, row.to);
      const debt = balances?.debts.find(d => d.from === row.from && d.to === row.to) ?? null;
      const remind: DebtItem['remind'] = row.kind !== 'owed-me' || !debt || from.former ? 'none'
        : debt.canRemind ? 'can' : debt.lastReminderAt ? 'done' : 'none';
      return {
        key: `${row.from}>${row.to}`, kind: row.kind, text, user: row.kind === 'owed-me' ? from : row.kind === 'i-owe' ? to : from,
        meta: reason.join(this.t('trip.expenses.and')), remind, debtorName: from.name,
        transfer: { from: row.from, to: row.to, amount: row.amount }
      };
    });
  });

  protected readonly items = computed<ExpenseItem[]>(() => {
    this.i18n.currentLang();
    const me = this.currentUserId();
    const locale = this.locale();
    return expensesNewestFirst(this.expenses()).map(e => {
      const settlement = isSettlement(e);
      const info = getCategoryInfo(e.category);
      const date = new Date(e.date + 'T12:00:00').toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
      const payer = e.paidBy === me ? this.t('trip.expenses.paid_by_you') : this.t('trip.expenses.paid_by', { name: this.member(e.paidBy).name });
      const impact = me && !settlement ? expenseImpact(e, me) : { kind: 'none' as const, amount: 0 };
      const toName = e.splitAmong[0] === me ? this.t('trip.expenses.to_you') : this.member(e.splitAmong[0] ?? '').name;
      return {
        expense: e,
        title: settlement ? this.t('trip.expenses.settlement', { to: toName }) : e.title,
        icon: settlement ? 'handshake' : info.icon,
        tag: TAGS[e.category] ?? 'expense',
        category: this.t(`trip.expenses.categories.${info.key}`),
        meta: `${date} · ${payer}`,
        amount: this.money(e.amount),
        impact: impact.kind === 'owe' ? this.t('trip.expenses.impact_owe', { amount: this.money(impact.amount) })
          : impact.kind === 'receive' ? this.t('trip.expenses.impact_receive', { amount: this.money(impact.amount) })
            : impact.kind === 'self' ? this.t('trip.expenses.impact_self') : '',
        impactKind: impact.kind,
        settlement
      };
    });
  });

  protected askMoney(): void {
    this.payments.remindAll(this.trip().id);
  }

  protected remind(item: DebtItem): void {
    if (item.transfer) this.payments.remind(this.trip().id, item.transfer.from, item.debtorName);
  }

  protected confirmDelete(e: TripExpense): void {
    const title = isSettlement(e) ? this.t('trip.expenses.settlement_short') : e.title;
    if (confirm(this.t('trip.expenses.delete_confirm', { title }))) this.deleteExpense.emit(e.id);
  }

  private member(id: string): ExpenseMember {
    return this.memberMap().get(id) ?? { id, name: FORMER_MEMBER_NAME, avatar: '👤', color: '', former: true };
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }
}
