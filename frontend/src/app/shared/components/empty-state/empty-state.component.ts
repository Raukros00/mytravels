import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button.component';

/**
 * Stato vuoto.
 *
 * `variant="mercato"` (#190): cornice tratteggiata, la rotta disegnata, una frase sola e la strada per
 * riempirlo (bottone primario con `actionLabel`; altri bottoni o link si proiettano sotto).
 * Senza `variant` resta identico a prima.
 */
@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [ButtonComponent],
  templateUrl: './empty-state.component.html',
  styleUrl: './empty-state.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyStateComponent {
  readonly variant = input<'classic' | 'mercato'>('classic');
  readonly icon = input('🗺️');
  readonly materialIcon = input('');
  readonly title = input('Nessun elemento trovato');
  readonly description = input( 'Inizia creando il tuo primo itinerario o aggiungendo nuovi dettagli.');
  readonly actionLabel = input('');
  readonly actionIcon = input('');
  readonly actionMaterialIcon = input('add');
  readonly action = output<void>();
}
