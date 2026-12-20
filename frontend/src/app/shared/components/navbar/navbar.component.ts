import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { ModalComponent } from '../modal/modal.component';
import { NewTripSheetComponent } from '../new-trip-sheet/new-trip-sheet.component';
import { TabBarComponent, TabBarItem } from '../tab-bar/tab-bar.component';
import { hidesTabBar } from './navbar.utils';
import { NotificationListComponent } from '../notification-list/notification-list.component';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { AuthModalService } from '../../../core/services/auth-modal.service';
import { GroupService } from '../../../core/services/group.service';
import { I18nService } from '../../../core/services/i18n.service';
import { NotificationService } from '../../../core/services/notification.service';
import { LiveTripService } from '../../../core/services/live-trip.service';
import { UserAvatarComponent } from '../user-avatar/user-avatar.component';
import { GroupCreateModalComponent } from '../../../features/groups/group-create-modal/group-create-modal.component';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [RouterModule, GroupCreateModalComponent, UserAvatarComponent, ModalComponent, NotificationListComponent, TabBarComponent, NewTripSheetComponent],
  host: { '(document:click)': 'clickOutside()' },
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.css'
})
export class NavbarComponent {
  public authService = inject(AuthService);
  public authModal = inject(AuthModalService);
  public groupService = inject(GroupService);
  public i18n = inject(I18nService);
  public notifService = inject(NotificationService);
  /** Viaggio in corso: voce "Oggi" (#104). */
  public liveTrips = inject(LiveTripService);
  private router = inject(Router);

  /** Sulla guida della giornata è attiva la voce "Oggi", non "Viaggi". */
  public readonly isLivePage = toSignal(this.router.events.pipe(
    filter((e): e is NavigationEnd => e instanceof NavigationEnd),
    map(e => /^\/trips\/[^/?#]+\/oggi(?:[?#]|$)/.test(e.urlAfterRedirects))
  ), { initialValue: false });

  /** Nei flussi di creazione la barra in basso sparisce (#193). */
  public readonly hideTabBar = toSignal(this.router.events.pipe(
    filter((e): e is NavigationEnd => e instanceof NavigationEnd),
    map(e => hidesTabBar(e.urlAfterRedirects))
  ), { initialValue: hidesTabBar(this.router.url) });

  /** Foglio «Nuovo viaggio», aperto dal «+» della barra. */
  public isNewTripSheetOpen = signal(false);

  /** Il «+» c'è solo da loggati: i visitatori non creano viaggi. */
  public readonly tabFab = computed(() => this.authService.isAuthenticated() ? { label: 'Nuovo viaggio' } : null);

  /** Voci della barra mobile: Esplora · Viaggi · + · Gruppi · Profilo (con «Oggi» durante un viaggio, #104). */
  public readonly tabItems = computed<TabBarItem[]>(() => {
    const explore: TabBarItem = { id: 'explore', label: 'Esplora', icon: 'explore', link: '/explore' };
    if (!this.authService.isAuthenticated()) {
      // Visitatore: Esplora e l'accesso (che apre accesso, registrazione e lingua).
      return [explore, {
        id: 'account', label: 'Accedi', icon: 'account_circle', link: '/', action: true,
        ariaLabel: 'Accedi o registrati', current: this.isAccountSheetOpen()
      }];
    }
    const live = this.liveTrips.preferredTrip();
    return [
      explore,
      ...(live ? [{ id: 'today', label: 'Oggi', icon: 'near_me', link: ['/trips', live.id, 'oggi'] } satisfies TabBarItem] : []),
      // Sulla guida della giornata è attiva «Oggi», non «Viaggi».
      { id: 'trips', label: 'Viaggi', icon: 'luggage', link: '/trips', current: this.isLivePage() ? false : undefined },
      { id: 'groups', label: 'Gruppi', icon: 'group', link: '/groups' },
      {
        id: 'account', label: 'Profilo', icon: 'person', link: '/profile', action: true,
        ariaLabel: 'Account e notifiche', current: this.isAccountSheetOpen(),
        dot: this.notifService.unreadCount() > 0, dotLabel: 'Notifiche non lette'
      },
    ];
  });

  public isGroupMenuOpen = signal(false);
  public isUserMenuOpen = signal(false);
  public isNotifPanelOpen = signal(false);
  public isCreateGroupModalOpen = signal(false);
  /** Pannello account su mobile (dalla barra in basso). */
  public isAccountSheetOpen = signal(false);

  clickOutside(): void {
    this.isGroupMenuOpen.set(false);
    this.isUserMenuOpen.set(false);
    this.isNotifPanelOpen.set(false);
  }

  toggleGroupMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.isGroupMenuOpen.update(v => !v);
    this.isUserMenuOpen.set(false);
    this.isNotifPanelOpen.set(false);
  }

  toggleUserMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.isUserMenuOpen.update(v => !v);
    this.isGroupMenuOpen.set(false);
    this.isNotifPanelOpen.set(false);
  }

  isImageIcon(icon?: string): boolean {
    return !!icon && (icon.startsWith('data:') || icon.startsWith('http'));
  }

  toggleNotifPanel(event: MouseEvent): void {
    event.stopPropagation();
    this.isNotifPanelOpen.update(v => !v);
    this.isUserMenuOpen.set(false);
    this.isGroupMenuOpen.set(false);
    if (this.isNotifPanelOpen()) {
      this.notifService.markAllRead();
    }
  }

  selectGroup(groupId: string): void {
    this.groupService.setActiveGroup(groupId);
    this.isGroupMenuOpen.set(false);
  }

  openCreateGroupModal(): void {
    this.isGroupMenuOpen.set(false);
    this.isCreateGroupModalOpen.set(true);
  }

  openAccountSheet(): void {
    this.isAccountSheetOpen.set(true);
    if (this.authService.isAuthenticated()) this.notifService.markAllRead();
  }

  onTabAction(id: string): void {
    if (id === 'account') this.openAccountSheet();
  }

  loginFromSheet(): void {
    this.isAccountSheetOpen.set(false);
    this.authModal.open({ tab: 'login' });
  }

  logoutFromSheet(): void {
    this.isAccountSheetOpen.set(false);
    this.authService.logout();
  }

  logout(): void {
    this.isUserMenuOpen.set(false);
    this.authService.logout();
  }
}
