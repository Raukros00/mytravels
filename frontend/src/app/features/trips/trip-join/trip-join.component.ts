import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { TripCodePreview } from '../../../core/models/trip-code.model';
import { I18nService } from '../../../core/services/i18n.service';
import { LiveTripService, LiveTripSummary } from '../../../core/services/live-trip.service';
import { ToastService } from '../../../core/services/toast.service';
import { TripCodeService } from '../../../core/services/trip-code.service';
import {
  TRIP_CODE_LENGTH, cleanTripCodeInput, invalidTripCodeChars, normalizeTripCode,
} from '../../../core/utils/trip-code.utils';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { SkeletonComponent } from '../../../shared/components/skeleton/skeleton.component';
import { CodeEntryComponent } from './components/code-entry/code-entry.component';
import { CodePreviewComponent, PreviewStatus } from './components/code-preview/code-preview.component';
import { TripCodeError, findOverlappingTrip, parseTripCodeError } from './trip-join.utils';

/** Blocco dopo 5 tentativi sbagliati, come sul backend (10 minuti). */
const LOCKOUT_SECONDS = 600;

/** Schermata mostrata: inserimento (anche mentre si verifica), errore, caricamento dell'anteprima, anteprima. */
type Mode = 'entry' | 'error' | 'loading' | 'preview';

/** Anteprima già caricata dall'inserimento, passata con la navigazione per non richiederla di nuovo. */
interface NavState {
  tripCode?: { code: string; preview: TripCodePreview };
}

/**
 * «Unisciti con un codice» (#207).
 * - `/join`: 6 caselle e «Continua» (design F_Codice); gli errori del server restano qui (F_Codice_Errore).
 * - `/join/<codice>`: anteprima «Ti hanno invitato» (F_Codice_Anteprima), anche aprendo il link senza digitare nulla.
 * Entrare significa **inviare una richiesta** al gruppo del viaggio, che un admin approva (decisione su #206):
 * la schermata lo dice prima e dopo l'invio.
 */
@Component({
  selector: 'app-trip-join',
  imports: [TranslatePipe, ButtonComponent, IconButtonComponent, SkeletonComponent, CodeEntryComponent, CodePreviewComponent],
  templateUrl: './trip-join.component.html',
  styleUrl: './trip-join.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mercato' },
})
export class TripJoinComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly codes = inject(TripCodeService);
  private readonly liveTrips = inject(LiveTripService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly lang = inject(I18nService).currentLang;

  private readonly entry = viewChild(CodeEntryComponent);

  /** Codice nell'URL (`/join/<codice>`), normalizzato; vuoto su `/join`. */
  private readonly routeCode = toSignal(this.route.paramMap.pipe(map(p => normalizeTripCode(p.get('code')))), {
    initialValue: normalizeTripCode(this.route.snapshot.paramMap.get('code')),
  });
  /** Si è arrivati all'anteprima dalle caselle: «Indietro» torna lì. */
  private readonly fromEntry = signal(false);

  protected readonly mode = signal<Mode>('entry');
  protected readonly code = signal('');
  protected readonly checking = signal(false);
  protected readonly error = signal<TripCodeError | null>(null);
  protected readonly preview = signal<TripCodePreview | null>(null);
  protected readonly status = signal<PreviewStatus>('idle');
  protected readonly joining = signal(false);
  protected readonly joinError = signal('');
  /** Fine del blocco per troppi tentativi (ms, ora reale): fino ad allora non si chiama il server. */
  private readonly lockedUntil = signal(0);
  private readonly myTrips = signal<LiveTripSummary[]>([]);

  /** Viaggio dell'utente nelle stesse date (non per chi è già membro: è il suo viaggio). */
  protected readonly overlap = computed(() => {
    const p = this.preview();
    if (!p || p.isMember) return null;
    return findOverlappingTrip(this.myTrips(), p.startDate, p.endDate, p.tripId);
  });

  /** Chiave del testo che spiega perché «Continua» è spento (vuota = si può verificare il codice). */
  protected readonly blockedReason = computed(() => {
    const code = this.code();
    if (code.length < TRIP_CODE_LENGTH) return 'join.entry_need_all';
    if (invalidTripCodeChars(code).length) return 'join.entry_bad_chars';
    return '';
  });

  constructor() {
    effect(() => {
      const code = this.routeCode();
      untracked(() => this.openRoute(code));
    });
  }

  protected setCode(value: string): void {
    this.code.set(cleanTripCodeInput(value));
    // Si corregge il codice: l'errore precedente non vale più.
    if (this.mode() === 'error') this.mode.set('entry');
    this.error.set(null);
  }

  /** «Continua»: verifica il codice e, se esiste, apre l'anteprima. */
  protected check(): void {
    if (this.checking() || this.blockedReason()) return;
    const code = this.code();
    const wait = Math.ceil((this.lockedUntil() - Date.now()) / 1000);
    if (wait > 0) {
      this.showError({ kind: 'locked', attemptsLeft: null, retryAfterSeconds: wait });
      return;
    }
    this.checking.set(true);
    this.codes.preview(code).subscribe({
      next: preview => {
        this.checking.set(false);
        const state: NavState = { tripCode: { code, preview } };
        this.router.navigate(['/join', code], { state });
      },
      error: err => {
        this.checking.set(false);
        this.showError(parseTripCodeError(err));
      },
    });
  }

  /** «Riprova»: caselle vuote, pronte per un altro codice. */
  protected retry(): void {
    if (this.routeCode()) {
      this.router.navigate(['/join']);
      return;
    }
    this.error.set(null);
    this.code.set('');
    this.mode.set('entry');
    afterNextRender(() => this.entry()?.focus(), { injector: this.injector });
  }

  /** «Chiedi di unirti»: invia la richiesta di accesso al gruppo del viaggio. */
  protected join(): void {
    const p = this.preview();
    if (!p || this.joining()) return;
    this.joining.set(true);
    this.joinError.set('');
    this.codes.join(this.routeCode()).subscribe({
      next: res => {
        this.joining.set(false);
        if (res.status === 'member') {
          this.router.navigate(['/trips', res.tripId]);
          return;
        }
        const sent: TripCodePreview = { ...p, requestStatus: 'pending' };
        this.preview.set(sent);
        this.status.set('sent');
        // Il browser conserva lo stato della navigazione anche ricaricando: va aggiornato, altrimenti
        // dopo un ricaricamento si rivedrebbe l'anteprima di prima, senza la richiesta.
        const state = (history.state ?? {}) as NavState;
        if (state.tripCode?.code === this.routeCode()) {
          history.replaceState({ ...state, tripCode: { code: this.routeCode(), preview: sent } }, '');
        }
        this.focusTitle();
      },
      error: err => {
        this.joining.set(false);
        const parsed = parseTripCodeError(err);
        console.warn('Richiesta con il codice di viaggio non inviata:', err?.status);
        if (parsed.kind === 'invalid' || parsed.kind === 'expired' || parsed.kind === 'locked') {
          // Il codice nel frattempo è scaduto, è stato rigenerato o si è superato il limite.
          this.showError(parsed);
          return;
        }
        this.joinError.set(this.translate.instant(parsed.kind === 'offline' ? 'join.error_offline' : 'join.join_error'));
      },
    });
  }

  protected back(): void {
    if (this.mode() === 'preview' && this.fromEntry()) this.router.navigate(['/join']);
    else this.router.navigate(['/trips']);
  }

  protected notNow(): void {
    this.router.navigate(['/trips']);
  }

  protected openTrip(): void {
    const p = this.preview();
    if (p) this.router.navigate(['/trips', p.tripId]);
  }

  private openRoute(code: string): void {
    this.error.set(null);
    this.joinError.set('');
    this.status.set('idle');
    if (!code) {
      this.preview.set(null);
      this.code.set('');
      this.mode.set('entry');
      afterNextRender(() => this.entry()?.focus(), { injector: this.injector });
      return;
    }
    this.code.set(cleanTripCodeInput(code));
    const state = (history.state ?? {}) as NavState;
    if (state.tripCode?.code === code) {
      this.fromEntry.set(true);
      this.showPreview(state.tripCode.preview);
      return;
    }
    this.mode.set('loading');
    this.codes.preview(code).subscribe({
      next: preview => this.showPreview(preview),
      error: err => this.showError(parseTripCodeError(err)),
    });
  }

  private showPreview(preview: TripCodePreview): void {
    this.preview.set(preview);
    this.status.set(preview.isMember ? 'member' : preview.requestStatus === 'pending' ? 'sent' : 'idle');
    this.mode.set('preview');
    this.focusTitle();
    if (!preview.isMember) {
      // Avviso «hai già un viaggio nelle stesse date»: dai viaggi dell'utente, se il server risponde.
      this.liveTrips.refresh().subscribe(list => this.myTrips.set(list));
    }
  }

  private showError(error: TripCodeError): void {
    if (error.kind === 'locked') {
      this.lockedUntil.set(Date.now() + (error.retryAfterSeconds ?? LOCKOUT_SECONDS) * 1000);
    } else if (error.attemptsLeft === 0) {
      // Finiti i tentativi: il prossimo sarebbe bloccato, quindi lo si dice senza chiamare il server.
      this.lockedUntil.set(Date.now() + LOCKOUT_SECONDS * 1000);
    } else if (error.kind === 'offline' || error.kind === 'generic') {
      console.warn('Codice di viaggio non verificato:', error.kind);
    }
    this.error.set(error);
    this.preview.set(null);
    this.mode.set('error');
    this.focusTitle();
  }

  /** Dopo un cambio di schermata si riparte dall'alto e il lettore di schermo legge il titolo. */
  private focusTitle(): void {
    afterNextRender(() => {
      window.scrollTo({ top: 0 });
      this.host.nativeElement.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    }, { injector: this.injector });
  }
}
