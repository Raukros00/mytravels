import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { GeoPoint } from '../../../../../core/models/trip.model';
import { ButtonComponent } from '../../../../../shared/components/button/button.component';
import { PoiLocateComponent } from '../../../../../shared/components/poi-autocomplete/poi-locate.component';
import { TimelineItem } from '../../trip-detail.utils';
import { circleTime } from '../trip-itinerary/trip-itinerary.utils';

/**
 * Tappa dell'Itinerario in stile Mercato (#248): cerchio e pillola come nel design. Il cerchio è il segno
 * «Fatta» (un tocco = fatta / di nuovo da fare, come nella guida Oggi) e mostra l'orario; la pillola ha il nome e
 * una riga di dettaglio (pasto o categoria · prenotato per N · spostamento dalla tappa prima). Un tocco sulla
 * pillola apre, come le righe del Piano (#238) e le tappe «da decidere», i dettagli e il menu delle azioni:
 * ordine (#101), indicazioni, orario, sposta (#112), modifica (#179), rimetti tra le idee. Gli avvisi
 * (sovrapposizione, posizione mancante con «Trova / Scegli sulla mappa» #178) restano sempre visibili.
 * Presentazionale.
 */
@Component({
  selector: 'app-trip-stop-row',
  imports: [TranslatePipe, ButtonComponent, PoiLocateComponent],
  templateUrl: './trip-stop-row.component.html',
  styleUrl: './trip-stop-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.tsr--done]': '!!item().isCompleted',
    '[class.tsr--skipped]': '!!item().isSkipped',
  },
})
export class TripStopRowComponent {
  readonly item = input.required<TimelineItem>();
  /** Riga di dettaglio già composta («Pranzo · prenotato per 4»). */
  readonly meta = input('');
  /** Spostamento dalla tappa prima («870 m · ~14 min a piedi»), se noto. */
  readonly leg = input<string | null>(null);
  readonly legWalk = input(false);
  readonly expanded = input(false);
  readonly first = input(false);
  readonly last = input(false);
  /** Con il mouse si riordina anche trascinando: compare la maniglia. */
  readonly dragHandle = input(false);
  readonly navigationUrl = input('');
  /** Destinazione del viaggio: "Trova sulla mappa" preferisce i luoghi vicini. */
  readonly near = input<GeoPoint | null>(null);

  readonly toggle = output<void>();
  readonly toggleDone = output<void>();
  readonly moveUp = output<void>();
  readonly moveDown = output<void>();
  readonly editTime = output<void>();
  readonly moveItem = output<void>();
  readonly editItem = output<void>();
  readonly unassign = output<void>();
  readonly located = output<GeoPoint>();

  protected readonly panelId = computed(() => `tsr-panel-${this.item().type}-${this.item().id}`);
  protected readonly time = computed(() => circleTime(this.item().timeLabel));
  /** Testo da cercare sulla mappa: l'indirizzo, o il nome se manca. */
  protected readonly locateQuery = computed(() => this.item().address?.trim() || this.item().name);
}
