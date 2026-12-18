import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** Tono del banner: sempre con icona e testo, mai solo colore. */
export type BannerTone = 'info' | 'success' | 'warning' | 'error';

const ICONS: Record<BannerTone, string> = {
  info: 'info',
  success: 'check_circle',
  warning: 'schedule',
  error: 'error',
};

/**
 * Banner informativo o d'errore Mercato (#190), dentro la pagina (non flottante come il toast):
 * `<app-banner tone="info" actionLabel="Riprova" (action)="retry()">Sei offline. Vedi i dati salvati alle 15:42.</app-banner>`.
 * Il testo arriva per proiezione, già tradotto. Gli errori sono annunciati subito (`role="alert"`), gli altri con `role="status"`.
 */
@Component({
  selector: 'app-banner',
  template: `
    <span class="material-symbols-outlined mbn__icon" aria-hidden="true">{{ iconName() }}</span>
    <span class="mbn__text"><ng-content /></span>
    @if (actionLabel()) {
      <button type="button" class="mbn__action" (click)="action.emit()">{{ actionLabel() }}</button>
    }
  `,
  styleUrl: './banner.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'mbn',
    '[class]': "'mbn--' + tone()",
    '[attr.role]': "tone() === 'error' ? 'alert' : 'status'",
  },
})
export class BannerComponent {
  readonly tone = input<BannerTone>('info');
  /** Icona Material Symbols al posto di quella del tono. */
  readonly icon = input('');
  readonly actionLabel = input('');
  readonly action = output<void>();

  protected readonly iconName = computed(() => this.icon() || ICONS[this.tone()]);
}
