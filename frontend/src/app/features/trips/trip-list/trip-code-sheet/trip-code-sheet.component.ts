import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../shared/components/button/button.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TextFieldComponent } from '../../../../shared/components/text-field/text-field.component';

/**
 * «Ho un codice» dal primo accesso (#194): foglio con il codice d'invito del gruppo. Emette il codice
 * (maiuscolo, senza spazi); chi lo apre porta alla pagina dell'invito (`/join/:code`).
 * Le schermate del codice di un viaggio sono della #207.
 */
@Component({
  selector: 'app-trip-code-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalComponent, TextFieldComponent],
  template: `
    <app-modal variant="sheet" [title]="'trips.home.code_title' | translate" [isOpen]="isOpen()" (close)="close.emit()">
      <p class="tcs__info">{{ 'trips.home.code_info' | translate }}</p>
      <app-text-field [label]="'trips.home.code_label' | translate" [placeholder]="'trips.home.code_placeholder' | translate"
        name="inviteCode" autocomplete="off" [maxlength]="32" [(value)]="value" (submitted)="submit()" />
      <button app-button [block]="true" modal-footer type="button" [disabled]="!code()" (click)="submit()">
        {{ 'trips.home.code_submit' | translate }}
      </button>
    </app-modal>
  `,
  styles: `.tcs__info { margin: 0 0 var(--space-4); font: 500 14px/1.45 var(--font-sans); color: var(--ink-body); }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TripCodeSheetComponent {
  readonly isOpen = input(false);
  readonly close = output<void>();
  readonly submitted = output<string>();

  protected readonly value = signal('');
  protected readonly code = computed(() => this.value().replace(/\s+/g, '').toUpperCase());

  protected submit(): void {
    const code = this.code();
    if (!code) return;
    this.value.set('');
    this.submitted.emit(code);
  }
}
