import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';

export interface TabBarItem {
  /** Voce-pulsante: non naviga, emette `itemClick` con il suo `id` (es. Profilo che apre un pannello). */
  action?: boolean;
  /** Nome accessibile, se diverso dall'etichetta visibile. */
  ariaLabel?: string;
  /** Identificativo stabile (per il `track`). */
  id: string;
  /** Etichetta visibile, già tradotta. */
  label: string;
  /** Icona Material Symbols. */
  icon: string;
  link: string | readonly unknown[];
  /** Attiva solo sull'URL esatto. */
  exact?: boolean;
  /** Forza lo stato attivo (altrimenti lo decide la rotta). */
  current?: boolean;
  /** Pallino «nuovo» sull'icona (es. notifiche non lette). */
  dot?: boolean;
  /** Testo accessibile aggiuntivo per il pallino (es. «Notifiche non lette»). */
  dotLabel?: string;
}

export interface TabBarFab {
  /** Etichetta accessibile del «+», già tradotta. */
  label: string;
  icon?: string;
  /** Rotta del «+»; senza link il «+» è un bottone che emette `fabClick`. */
  link?: string | readonly unknown[];
}

/**
 * Barra di navigazione Mercato (#190): pillola bianca flottante in basso, voce attiva in un cerchio
 * paprika chiaro, «+» pieno paprika incastrato al centro. Solo mobile: su desktop le stesse sezioni
 * diventano un controllo segmentato sotto il titolo.
 * Il viaggio è il contesto: dentro un viaggio le sue sezioni, fuori Viaggi, Esplora, Gruppi e Profilo (mai insieme).
 */
@Component({
  selector: 'app-tab-bar',
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive],
  templateUrl: './tab-bar.component.html',
  styleUrl: './tab-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.mtb--static]': '!fixed()' },
})
export class TabBarComponent {
  readonly items = input.required<readonly TabBarItem[]>();
  /** Nome accessibile della navigazione (es. «Navigazione principale», «Sezioni del viaggio»). */
  readonly label = input.required<string>();
  readonly fab = input<TabBarFab | null>(null);
  /** Fissata in basso con le aree sicure (default) o nel flusso della pagina. */
  readonly fixed = input(true);
  readonly fabClick = output<void>();
  /** Tocco su una voce con `action`: l'`id` della voce. */
  readonly itemClick = output<string>();

  /** Il «+» sta al centro: metà delle voci prima, metà dopo. */
  protected readonly before = computed(() => this.items().slice(0, Math.ceil(this.items().length / 2)));
  protected readonly after = computed(() => this.items().slice(Math.ceil(this.items().length / 2)));
}
