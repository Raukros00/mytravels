import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AvatarGroupComponent } from '../../../../../shared/components/avatar-group/avatar-group.component';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { IconButtonComponent } from '../../../../../shared/components/icon-button/icon-button.component';
import { AvatarUser } from '../../../../../shared/components/user-avatar/user-avatar.component';
import { departureCountdown, formatLongRange, ticketDay } from '../../trip-create.utils';

/** Primi passi dopo la creazione: aprono il viaggio nella sezione giusta (#227; le cose da vedere sono in Piano). */
const FIRST_STEPS = [
  { tab: 'piano', icon: 'add_location_alt', tone: 'crema', title: 'Aggiungi la prima tappa', meta: 'Un posto da vedere o un\'esperienza' },
  { tab: 'food', icon: 'restaurant', tone: 'food', title: 'Chiedi dove mangiare', meta: 'Il gruppo propone, voi votate' },
  { tab: 'spese', icon: 'savings', tone: 'tint', title: 'Decidete il budget', meta: 'Quanto a testa e le spese comuni' },
] as const;

/**
 * Schermata finale «Si parte per…!» (#198): biglietto con date, giorni alla partenza (calcolati) e persone,
 * primi passi e «Apri il viaggio». Presentazionale: i dati arrivano dalla pagina.
 */
@Component({
  selector: 'app-create-done',
  imports: [RouterLink, AvatarGroupComponent, ButtonComponent, IconButtonComponent],
  templateUrl: './create-done.component.html',
  styleUrl: './create-done.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateDoneComponent {
  readonly tripId = input.required<string>();
  readonly title = input.required<string>();
  readonly destination = input.required<string>();
  readonly startDate = input.required<string>();
  readonly endDate = input.required<string>();
  readonly today = input.required<string>();
  /** Frase sotto il titolo (dove lo trovano gli altri, a chi è partito l'invito). */
  readonly message = input('');
  readonly people = input<readonly AvatarUser[]>([]);
  /** «4 invitati · 1 in attesa». */
  readonly peopleText = input('');
  /** C'è un link da condividere (codice del gruppo noto). */
  readonly canShare = input(false);
  readonly share = output<void>();
  readonly closed = output<void>();

  protected readonly steps = FIRST_STEPS;
  protected readonly start = computed(() => ticketDay(this.startDate()));
  protected readonly end = computed(() => ticketDay(this.endDate()));
  protected readonly countdown = computed(() => departureCountdown(this.today(), this.startDate()));
  protected readonly ticketLabel = computed(() =>
    `${this.title()}, ${formatLongRange(this.startDate(), this.endDate()).toLocaleLowerCase('it-IT')}`);
}
