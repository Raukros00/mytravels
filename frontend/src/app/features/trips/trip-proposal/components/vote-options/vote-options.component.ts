import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ProgressBarComponent } from '../../../../../shared/components/progress-bar/progress-bar.component';

let nextId = 0;

/** Una riga della votazione, già pronta da mostrare. */
export interface VoteOptionVm {
  id: string;
  label: string;
  /** Riga secondaria facoltativa (es. la nazione della meta). */
  sub: string;
  votes: number;
  /** Larghezza della barra, 0–100. */
  percent: number;
  /** L'utente l'ha votata. */
  mine: boolean;
  /** Vincente (votazione chiusa o decisa). */
  winner: boolean;
  /** Si può toccare (voto o scelta nel pareggio). */
  selectable: boolean;
  /** Scelta nella selezione in corso. */
  selected: boolean;
  /** Nomi di chi l'ha votata («Vedi chi ha votato cosa»); vuoto = non mostrati. */
  voters: string;
}

/**
 * Sezione «Dove» o «Quando» della votazione (#203, #204): un titolo con l'eventuale stato a destra
 * («Pareggio», «Deciso insieme») e le opzioni con il conteggio e la barra. Il proprio voto ha il filo scuro e
 * «il tuo voto»; la vincente decisa è in basilico. Con `selectable` le righe diventano bottoni a scelta singola
 * (`aria-pressed`). Presentazionale: la scelta la tiene la pagina.
 */
@Component({
  selector: 'app-vote-options',
  imports: [NgTemplateOutlet, ProgressBarComponent],
  templateUrl: './vote-options.component.html',
  styleUrl: './vote-options.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoteOptionsComponent {
  readonly heading = input.required<string>();
  readonly options = input.required<readonly VoteOptionVm[]>();
  /** Testo a destra del titolo (es. «Pareggio»); con `decided` è il bollino basilico «Deciso insieme». */
  readonly status = input('');
  readonly decided = input(false);
  /** Etichetta «· scelta» accanto alla vincente (votazione decisa). */
  readonly markWinner = input(false);
  /** Righe spente (es. offline o durante il salvataggio). */
  readonly disabled = input(false);
  readonly picked = output<string>();

  protected readonly headingId = `vo-${++nextId}`;
}
