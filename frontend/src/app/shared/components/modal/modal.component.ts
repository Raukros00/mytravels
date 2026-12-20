import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, input, output, viewChild } from '@angular/core';

/**
 * Aspetto della modale:
 * - `classic` (default): la modale attuale, identica a prima;
 * - `sheet`: foglio dal basso Mercato (#190), con maniglia, raggio 32 in alto e aree sicure; su desktop al centro;
 * - `dialog`: dialogo Mercato centrato, per conferme brevi (titolo, una frase, bottoni impilati nel piè).
 * Nelle varianti Mercato i bottoni del piè vanno messi uno per uno con l'attributo `modal-footer`
 * (es. `<button app-button block modal-footer>`): vengono impilati a tutta larghezza. Il focus entra nel
 * pannello all'apertura, resta dentro con Tab e torna all'elemento di partenza alla chiusura.
 */
export type ModalVariant = 'classic' | 'sheet' | 'dialog';

let nextId = 0;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [NgTemplateOutlet],
  host: {
    '(document:keydown.escape)': 'handleEscape()',
    // `role` è un input: il ruolo va solo sul pannello, non anche sul tag esterno (niente dialoghi annidati).
    '[attr.role]': 'null'
  },
  templateUrl: './modal.component.html',
  styleUrl: './modal.component.css'
})
export class ModalComponent {
  readonly isOpen = input(false);
  readonly title = input('');
  readonly icon = input('');
  readonly maxWidth = input('560px');
  readonly hasFooter = input(true);
  readonly allowOverflow = input(false);
  readonly variant = input<ModalVariant>('classic');
  /** `alertdialog` per le conferme che interrompono (es. «Lasci il viaggio a metà?»). */
  readonly role = input<'dialog' | 'alertdialog'>('dialog');
  /** Se falso, il velo e il tasto Esc non chiudono: si esce solo dai bottoni. */
  readonly dismissible = input(true);
  /** Etichetta accessibile del bottone di chiusura (Mercato); vuota = nessun bottone. */
  readonly closeLabel = input('Chiudi');
  readonly close = output<void>();

  protected readonly titleId = `modal-title-${++nextId}`;
  protected readonly mercato = computed(() => this.variant() !== 'classic');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private lastFocused: HTMLElement | null = null;

  handleEscape(): void {
    if (this.isOpen() && this.dismissible()) {
      this.onClose();
    }
  }

  constructor() {
    effect(() => this.toggleBodyScroll(this.isOpen()));
    // Se la modale viene distrutta da aperta (es. dentro un @if) il body deve tornare a scorrere.
    inject(DestroyRef).onDestroy(() => {
      if (this.isOpen()) this.toggleBodyScroll(false);
    });
    // Mercato: focus nel pannello all'apertura e ritorno all'elemento di partenza alla chiusura.
    afterRenderEffect(() => {
      const panel = this.panel()?.nativeElement;
      if (!this.mercato()) return;
      if (panel) {
        if (!panel.contains(document.activeElement)) {
          this.lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          const first = panel.querySelector<HTMLElement>('[autofocus]') ?? panel.querySelector<HTMLElement>(FOCUSABLE);
          (first ?? panel).focus();
        }
      } else if (this.lastFocused) {
        this.lastFocused.focus();
        this.lastFocused = null;
      }
    });
  }

  onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal-overlay') && this.dismissible()) {
      this.onClose();
    }
  }

  /** Mercato: il Tab resta dentro il pannello. */
  onPanelKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !this.mercato()) return;
    const panel = this.panel()?.nativeElement;
    if (!panel) return;
    const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => el.offsetParent !== null);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  onClose(): void {
    this.close.emit();
  }

  private toggleBodyScroll(lock: boolean): void {
    if (lock) {
      document.body.style.overflow = 'hidden';
      // Prevent iOS Safari bounce/rubber-band scrolling
      document.body.style.position = 'fixed';
      document.body.style.width = '100%';
      document.body.style.top = `-${window.scrollY}px`;
    } else {
      const scrollY = document.body.style.top;
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.width = '';
      document.body.style.top = '';
      // Restore scroll position
      window.scrollTo(0, parseInt(scrollY || '0') * -1);
    }
  }
}
