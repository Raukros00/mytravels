import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TripCodePreview } from '../../../../../core/models/trip-code.model';
import { BannerComponent } from '../../../../../shared/components/banner/banner.component';
import { UserAvatarComponent } from '../../../../../shared/components/user-avatar/user-avatar.component';
import { JoinLang, permissionKeys, shortDay, shortRange } from '../../trip-join.utils';

/** Stato dell'anteprima: da decidere, richiesta appena inviata, già nel gruppo. */
export type PreviewStatus = 'idle' | 'sent' | 'member';

/** Viaggio dell'utente nelle stesse date (avviso, non blocca). */
export interface OverlapInfo {
  startDate: string;
  endDate: string;
}

const isImageIcon = (icon?: string | null): boolean =>
  !!icon && (icon.startsWith('data:') || icon.startsWith('http'));

/**
 * Anteprima «Ti hanno invitato» (#207, design F_Codice_Anteprima): chi invita, viaggio, date e persone,
 * cosa si potrà fare, avvisi (approvazione, date sovrapposte, richiesta inviata o già membro).
 * Presentazionale: i dati arrivano dalla pagina, i bottoni stanno nel piè della pagina.
 */
@Component({
  selector: 'app-code-preview',
  imports: [TranslatePipe, BannerComponent, UserAvatarComponent],
  templateUrl: './code-preview.component.html',
  styleUrl: './code-preview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodePreviewComponent {
  readonly preview = input.required<TripCodePreview>();
  readonly status = input<PreviewStatus>('idle');
  readonly overlap = input<OverlapInfo | null>(null);
  readonly lang = input<JoinLang>('it');
  /** Errore nell'invio della richiesta (già tradotto). */
  readonly joinError = input('');

  protected readonly dates = computed(() => shortRange(this.preview().startDate, this.preview().endDate, this.lang()));
  protected readonly permissions = computed(() => permissionKeys(this.preview().permissions));
  protected readonly groupIconIsImage = computed(() => isImageIcon(this.preview().group.icon));
  protected readonly overlapStart = computed(() => {
    const o = this.overlap();
    return o ? shortDay(o.startDate, this.lang()) : '';
  });
  protected readonly overlapEnd = computed(() => {
    const o = this.overlap();
    return o ? shortDay(o.endDate, this.lang()) : '';
  });
  protected readonly titleKey = computed(() => {
    switch (this.status()) {
      case 'sent': return 'join.sent_title';
      case 'member': return 'join.member_title';
      default: return 'join.preview_title';
    }
  });
}
