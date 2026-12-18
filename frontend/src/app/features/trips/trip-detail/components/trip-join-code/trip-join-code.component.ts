import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { TripJoinCode } from '../../../../../core/models/trip-code.model';
import { I18nService } from '../../../../../core/services/i18n.service';
import { ToastService } from '../../../../../core/services/toast.service';
import { TripCodeService } from '../../../../../core/services/trip-code.service';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';

type Confirm = 'regenerate' | 'revoke' | null;

/**
 * Codice per unirsi al viaggio (#207), nel dettaglio del viaggio. Il design delle schermate del codice non prevede
 * dove l'admin lo genera: questa è la voce minima, da rivedere quando ci sarà il design.
 * - Gli admin del gruppo generano, rigenerano (il vecchio smette di valere) e disattivano il codice.
 * - Gli altri membri vedono il codice attivo e lo condividono; senza codice la sezione non compare.
 * Rigenera e Disattiva chiedono conferma. Ha i suoi dati (come `app-offline-banner`): la pagina passa solo il viaggio.
 */
@Component({
  selector: 'app-trip-join-code',
  imports: [TranslatePipe, ButtonComponent],
  templateUrl: './trip-join-code.component.html',
  styleUrl: './trip-join-code.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripJoinCodeComponent {
  private readonly codes = inject(TripCodeService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly lang = inject(I18nService).currentLang;

  readonly tripId = input.required<string>();
  readonly isAdmin = input(false);

  protected readonly current = signal<TripJoinCode | null>(null);
  protected readonly busy = signal(false);
  protected readonly confirm = signal<Confirm>(null);

  protected readonly active = computed(() => {
    const c = this.current();
    return c?.code && !c.expired ? c.code : null;
  });
  /** «NAP 7K2»: più facile da dettare. */
  protected readonly spaced = computed(() => {
    const code = this.active();
    return code ? `${code.slice(0, 3)} ${code.slice(3)}` : '';
  });
  protected readonly expiresOn = computed(() => {
    const at = this.current()?.expiresAt;
    if (!at) return '';
    return new Date(at).toLocaleDateString(this.lang() === 'en' ? 'en-GB' : 'it-IT', { day: 'numeric', month: 'long' });
  });
  /** I membri non admin vedono la sezione solo se c'è un codice da condividere. */
  protected readonly visible = computed(() => this.current() !== null && (this.isAdmin() || !!this.active()));

  constructor() {
    effect(() => {
      const id = this.tripId();
      untracked(() => this.load(id));
    });
  }

  protected generate(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.codes.regenerate(this.tripId()).subscribe({
      next: code => {
        this.busy.set(false);
        this.confirm.set(null);
        this.current.set(code);
        this.toast.success(this.translate.instant('join.manage.generated'));
      },
      error: err => this.failed(err),
    });
  }

  protected revoke(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.codes.revoke(this.tripId()).subscribe({
      next: () => {
        this.busy.set(false);
        this.confirm.set(null);
        this.current.set({ code: null, createdAt: null, expiresAt: null, expired: false });
        this.toast.success(this.translate.instant('join.manage.revoked'));
      },
      error: err => this.failed(err),
    });
  }

  protected copy(what: 'link' | 'code'): void {
    const code = this.active();
    if (!code) return;
    const text = what === 'link' ? this.codes.link(code) : code;
    const fail = () => this.toast.error(this.translate.instant('join.manage.copy_error'));
    try {
      navigator.clipboard.writeText(text).then(
        () => this.toast.success(this.translate.instant(what === 'link' ? 'join.manage.copied_link' : 'join.manage.copied_code')),
        fail,
      );
    } catch {
      fail();
    }
  }

  private load(tripId: string): void {
    this.current.set(null);
    this.confirm.set(null);
    this.codes.current(tripId).subscribe({
      next: code => this.current.set(code),
      // Sezione accessoria: se non si carica (offline, viaggio non sincronizzato) semplicemente non compare.
      error: err => console.warn('Codice del viaggio non caricato:', err?.status),
    });
  }

  private failed(err: { status?: number; error?: { message?: string } }): void {
    this.busy.set(false);
    console.warn('Gestione del codice del viaggio non riuscita:', err?.status);
    this.toast.error(err?.error?.message || this.translate.instant('join.manage.error'));
  }
}
