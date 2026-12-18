import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { AvatarGroupComponent } from '../../../../../shared/components/avatar-group/avatar-group.component';
import { AvatarUser } from '../../../../../shared/components/user-avatar/user-avatar.component';
import { TITLE_MAX, WizardStep } from '../../trip-wizard.model';

/** Riga del riepilogo: titolo, sottotitolo e passo a cui porta «Modifica». */
export interface SummaryRow {
  step: WizardStep;
  icon: string;
  title: string;
  meta: string;
}

/**
 * Passo 4 «Come lo chiamiamo?» (#198): nome del viaggio con il contatore dei caratteri e riepilogo di meta, date e
 * persone, ognuno con «Modifica» che torna al suo passo. Presentazionale: i dati li tiene la pagina.
 */
@Component({
  selector: 'app-create-summary',
  imports: [AvatarGroupComponent],
  templateUrl: './create-summary.component.html',
  styleUrl: './create-summary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateSummaryComponent {
  readonly title = input.required<string>();
  /** Messaggio d'errore sotto il nome (già tradotto); vuoto = nessun errore. */
  readonly titleError = input('');
  /** Righe di meta e date. */
  readonly rows = input<readonly SummaryRow[]>([]);
  /** Chi viene: frase, dettaglio e avatar. */
  readonly who = input('');
  readonly whoMeta = input('');
  readonly people = input<readonly AvatarUser[]>([]);
  /** Avviso sotto il riepilogo (es. chi riceve l'invito); vuoto = nessun avviso. */
  readonly note = input('');
  readonly titleChange = output<string>();
  /** Invio nel campo del nome: «Crea il viaggio». */
  readonly submitted = output<void>();
  readonly edit = output<WizardStep>();

  protected readonly max = TITLE_MAX;
  protected readonly count = computed(() => this.title().length);

  protected onInput(event: Event): void {
    this.titleChange.emit((event.target as HTMLInputElement).value);
  }
}
