import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { StorageService } from './storage.service';
import { ToastService } from './toast.service';
import { AuthService } from './auth.service';
import { ApiService } from './api.service';
import { CreateGroupDto, Group } from '../models/group.model';
import { LoadStatus } from '../models/load-status.model';
import { USE_MOCK_DATA } from '../config/mock.config';
import { todayIso } from '../utils/date.utils';

/** Toast quando l'unico admin prova a uscire da un gruppo con altri membri. */
export const LAST_ADMIN_LEAVE_MESSAGE = 'Nomina prima un altro amministratore: sei l\'unico admin del gruppo.';

@Injectable({
  providedIn: 'root'
})
export class GroupService {
  private storageService = inject(StorageService);
  private toastService = inject(ToastService);
  private authService = inject(AuthService);
  private apiService = inject(ApiService);

  private groupsSignal = signal<Group[]>(this.storageService.getGroups());
  private activeGroupIdSignal = signal<string | null>(this.storageService.getActiveGroupId());

  public readonly groups = this.groupsSignal.asReadonly();
  /** Esito dell'ultimo caricamento dei gruppi dal server (#194: stati della home). */
  private loadStatusSignal = signal<LoadStatus>(USE_MOCK_DATA ? 'loaded' : 'idle');
  public readonly loadStatus = this.loadStatusSignal.asReadonly();
  public readonly activeGroupId = this.activeGroupIdSignal.asReadonly();

  // Active group computed
  public readonly activeGroup = computed(() => {
    const all = this.groupsSignal();
    const id = this.activeGroupIdSignal();
    if (!id) return all[0] || null;
    return all.find(g => g.id === id) || all[0] || null;
  });

  // Current user's groups computed
  // Includes archived groups
  public readonly allUserGroups = computed(() => {
    const user = this.authService.currentUser();
    const all = this.groupsSignal();
    if (!user) return [];
    return all.filter(g => g.members && g.members.some(m => m.id === user.id || m.id === user.email));
  });

  public readonly userGroups = computed(() => this.allUserGroups().filter(g => !g.archived));
  public readonly archivedGroups = computed(() => this.allUserGroups().filter(g => g.archived));

  constructor() {
    // When user authenticates or changes, load groups from backend
    effect(() => {
      const user = this.authService.currentUser();
      if (user) {
        this.loadGroups();
      } else {
        // Logout: niente gruppi dell'utente precedente in memoria.
        this.groupsSignal.set([]);
        this.activeGroupIdSignal.set(null);
        if (!USE_MOCK_DATA) this.loadStatusSignal.set('idle');
      }
    });
  }

  /** Loads the user's groups from the backend; `onLoaded` runs with the fresh list. */
  public loadGroups(onLoaded?: (groups: Group[]) => void): void {
    if (USE_MOCK_DATA) return;
    this.loadStatusSignal.set('loading');
    this.apiService.get<Group[]>('/api/v1/groups').subscribe({
      next: (groups) => {
        // Risposta arrivata dopo il logout: non va rimessa in cache.
        if (!this.authService.currentUser()) return;
        this.loadStatusSignal.set('loaded');
        // Il server è la fonte di verità: anche una lista vuota sostituisce la cache.
        const list = groups ?? [];
        this.groupsSignal.set(list);
        this.storageService.setGroups(list);
        if (list.length === 0) {
          this.activeGroupIdSignal.set(null);
          this.storageService.setActiveGroupId(null);
        } else if (!this.activeGroupIdSignal() || !list.find(g => g.id === this.activeGroupIdSignal())) {
          this.setActiveGroup(list[0].id, { silent: true });
        }
        onLoaded?.(list);
      },
      error: (err) => {
        if (this.authService.currentUser()) this.loadStatusSignal.set('error');
        console.warn('Backend unavailable, using cached groups:', err.status, err.error?.message || err.message);
      }
    });
  }

  /** `silent`: scelta automatica (caricamento, creazione), senza il toast "Gruppo attivo". */
  public setActiveGroup(groupId: string, options: { silent?: boolean } = {}): void {
    this.activeGroupIdSignal.set(groupId);
    this.storageService.setActiveGroupId(groupId);
    const found = this.groupsSignal().find(g => g.id === groupId);
    if (found && !options.silent) {
      this.toastService.info(`Gruppo attivo: ${found.name}`);
    }
  }

  /**
   * Crea il gruppo (subito in locale, poi sul backend). `onCreated` riceve il gruppo salvato,
   * con l'id definitivo: serve per le azioni che il backend deve associare al gruppo (es. inviti).
   */
  public createGroup(dto: CreateGroupDto, onCreated?: (created: Group) => void): Group {
    const user = this.authService.currentUser();
    const code = 'GRP-' + Math.random().toString(36).substring(2, 7).toUpperCase();

    const localGroup: Group = {
      id: 'grp_' + Date.now(),
      name: dto.name.trim(),
      description: dto.description.trim(),
      icon: dto.icon || '✈️',
      color: dto.color || '#4f46e5',
      creatorId: user?.id || 'anonymous',
      inviteCode: code,
      createdAt: todayIso(),
      members: user ? [
        {
          id: user.id,
          name: user.name,
          avatar: user.avatar,
          role: 'admin',
          color: user.color
        }
      ] : []
    };

    // Optimistic local update
    const updated = [...this.groupsSignal(), localGroup];
    this.groupsSignal.set(updated);
    this.storageService.setGroups(updated);
    this.setActiveGroup(localGroup.id, { silent: true });

    // Backend sync
    this.apiService.post<Group>('/api/v1/groups', {
      name: dto.name.trim(),
      description: dto.description.trim(),
      icon: dto.icon || '✈️',
      color: dto.color || '#4f46e5',
      creatorId: user?.id
    }).subscribe({
      next: (created) => {
        const synced = this.groupsSignal().map(g => g.id === localGroup.id ? created : g);
        this.groupsSignal.set(synced);
        this.storageService.setGroups(synced);
        this.setActiveGroup(created.id, { silent: true });
        onCreated?.(created);
      },
      error: (err) => {
        console.error('Error creating group on backend:', err);
      }
    });

    this.toastService.success(`Gruppo "${dto.name}" creato con successo! 🎉`);
    return localGroup;
  }

  /**
   * Solo admin: nuovo codice invito (e nuovo link). Il vecchio smette subito di funzionare.
   * Il gruppo in cache viene aggiornato con la risposta del server.
   */
  public regenerateInviteCode(groupId: string): Observable<Group> {
    return this.apiService.post<Group>(`/api/v1/groups/${encodeURIComponent(groupId)}/invite-code`, {}).pipe(
      tap(saved => {
        const updated = this.groupsSignal().map(g => g.id === groupId ? { ...g, inviteCode: saved.inviteCode } : g);
        this.groupsSignal.set(updated);
        this.storageService.setGroups(updated);
      })
    );
  }

  public getGroupById(id: string): Group | undefined {
    return this.groupsSignal().find(g => g.id === id);
  }

  public updateGroup(id: string, dto: Partial<CreateGroupDto>): void {
    const updated = this.groupsSignal().map(g => g.id === id ? { ...g, ...dto } : g);
    this.groupsSignal.set(updated);
    this.storageService.setGroups(updated);
    this.apiService.put<Group>(`/api/v1/groups/${id}`, dto).subscribe({
      error: (err) => console.error('Error updating group:', err)
    });
    this.toastService.success('Gruppo aggiornato con successo!');
  }

  private patchGroup(id: string, patch: Partial<Group>): void {
    const updated = this.groupsSignal().map(g => g.id === id ? { ...g, ...patch } : g);
    this.groupsSignal.set(updated);
    this.storageService.setGroups(updated);
    this.apiService.put<Group>(`/api/v1/groups/${id}`, patch).subscribe({
      error: (err) => console.error('Error updating group settings:', err)
    });
  }

  public isMuted(group: Group | null | undefined): boolean {
    const user = this.authService.currentUser();
    return !!user && !!group?.mutedBy?.includes(user.id);
  }

  public setMuted(groupId: string, muted: boolean): void {
    const user = this.authService.currentUser();
    const group = this.groupsSignal().find(g => g.id === groupId);
    if (!user || !group) return;
    const others = (group.mutedBy ?? []).filter(id => id !== user.id);
    this.setLocalMutedBy(groupId, muted ? [...others, user.id] : others);
    // Endpoint dedicato: tocca solo l'utente autenticato, mai le preferenze degli altri membri.
    this.apiService.post<Group>(`/api/v1/groups/${groupId}/mute`, { muted }).subscribe({
      next: (saved) => this.setLocalMutedBy(groupId, saved?.mutedBy ?? []),
      error: (err) => console.error('Error updating group mute:', err)
    });
  }

  private setLocalMutedBy(groupId: string, mutedBy: string[]): void {
    const updated = this.groupsSignal().map(g => g.id === groupId ? { ...g, mutedBy } : g);
    this.groupsSignal.set(updated);
    this.storageService.setGroups(updated);
  }

  public setCurrency(groupId: string, currency: string): void {
    const caller = this.authService.currentUser();
    if (!caller || !this.isAdmin(groupId, caller.id)) {
      this.toastService.error('Solo gli admin possono modificare la valuta.');
      return;
    }
    this.patchGroup(groupId, { currency });
    this.toastService.success('Valuta aggiornata.');
  }

  public setArchived(groupId: string, archived: boolean): void {
    const caller = this.authService.currentUser();
    if (!caller || !this.isAdmin(groupId, caller.id)) {
      this.toastService.error('Solo gli admin possono archiviare il gruppo.');
      return;
    }
    this.patchGroup(groupId, { archived });
  }

  public deleteGroup(id: string): void {
    const group = this.groupsSignal().find(g => g.id === id);
    const updated = this.groupsSignal().filter(g => g.id !== id);
    this.groupsSignal.set(updated);
    this.storageService.setGroups(updated);
    if (this.activeGroupIdSignal() === id) {
      const next = updated[0];
      if (next) this.setActiveGroup(next.id);
      else this.activeGroupIdSignal.set(null);
    }
    this.apiService.delete(`/api/v1/groups/${id}`).subscribe({
      error: (err) => console.error('Error deleting group:', err)
    });
    if (group) this.toastService.success(`Gruppo "${group.name}" eliminato.`);
  }

  private isAdmin(groupId: string, userId: string): boolean {
    const group = this.groupsSignal().find(g => g.id === groupId);
    return group?.members.find(m => m.id === userId)?.role === 'admin';
  }

  public setMemberRole(groupId: string, memberId: string, role: 'admin' | 'member'): void {
    const caller = this.authService.currentUser();
    if (!caller || !this.isAdmin(groupId, caller.id)) {
      this.toastService.error('Solo gli admin possono modificare i ruoli.');
      return;
    }
    const updated = this.groupsSignal().map(g =>
      g.id === groupId ? {
        ...g,
        members: g.members.map(m => m.id === memberId ? { ...m, role } : m)
      } : g
    );
    this.groupsSignal.set(updated);
    this.storageService.setGroups(updated);
    this.apiService.put<Group>(`/api/v1/groups/${groupId}/members/${memberId}/role`, { role }).subscribe({
      error: (err) => this.handleMemberRuleError(err, 'Error updating member role on backend:')
    });
    this.toastService.success(role === 'admin' ? 'Membro promosso ad admin.' : 'Ruolo rimosso.');
  }

  public addMember(groupId: string, user: { id: string; name: string; avatar: string; color: string }): void {
    const group = this.groupsSignal().find(g => g.id === groupId);
    if (!group) return;
    if (group.members.some(m => m.id === user.id)) return;
    const updated = this.groupsSignal().map(g =>
      g.id === groupId ? {
        ...g,
        members: [...g.members, { id: user.id, name: user.name, avatar: user.avatar, role: 'member' as const, color: user.color }]
      } : g
    );
    this.groupsSignal.set(updated);
    this.storageService.setGroups(updated);
  }

  public removeMember(groupId: string, memberId: string): void {
    const caller = this.authService.currentUser();
    const isSelf = caller?.id === memberId;
    if (!isSelf && (!caller || !this.isAdmin(groupId, caller.id))) {
      this.toastService.error('Solo gli admin possono rimuovere altri membri.');
      return;
    }
    const updated = this.groupsSignal().map(g =>
      g.id === groupId ? { ...g, members: g.members.filter(m => m.id !== memberId) } : g
    );
    this.groupsSignal.set(updated);
    this.storageService.setGroups(updated);
    this.apiService.delete<{ groupDeleted?: boolean }>(`/api/v1/groups/${groupId}/members/${memberId}`).subscribe({
      next: (res) => {
        if (res?.groupDeleted) this.dropGroup(groupId);
      },
      error: (err) => this.handleMemberRuleError(err, 'Error removing member:')
    });
    if (!isSelf) this.toastService.success('Membro rimosso dal gruppo.');
  }

  /**
   * L'utente è l'unico admin e nel gruppo ci sono altri membri: non può uscire
   * (il backend risponde 409) finché non nomina un altro amministratore.
   */
  public isLastAdmin(group: Group, userId: string): boolean {
    const me = group.members.find(m => m.id === userId);
    if (me?.role !== 'admin') return false;
    const others = group.members.filter(m => m.id !== userId);
    return others.length > 0 && !others.some(m => m.role === 'admin');
  }

  /** L'utente è l'unico membro rimasto: uscendo, il gruppo viene eliminato. */
  public isLastMember(group: Group | null | undefined, userId: string | undefined): boolean {
    return !!group && !!userId && group.members.length === 1 && group.members[0].id === userId;
  }

  /** Il gruppo non esiste più sul server (es. è uscito l'ultimo membro): lo toglie dalla cache. */
  private dropGroup(groupId: string): void {
    const updated = this.groupsSignal().filter(g => g.id !== groupId);
    this.groupsSignal.set(updated);
    this.storageService.setGroups(updated);
    if (this.activeGroupIdSignal() === groupId) {
      const next = updated[0];
      if (next) this.setActiveGroup(next.id, { silent: true });
      else {
        this.activeGroupIdSignal.set(null);
        this.storageService.setActiveGroupId(null);
      }
    }
  }

  /**
   * Regole sui membri violate (400/409, es. ultimo admin): messaggio del server
   * e ricarico dei gruppi per annullare l'aggiornamento ottimistico.
   */
  private handleMemberRuleError(err: { status?: number; error?: { message?: string } }, logPrefix: string): void {
    if (err?.status === 400 || err?.status === 409) {
      this.toastService.error(err.error?.message || 'Operazione non consentita.');
      this.loadGroups();
      return;
    }
    console.error(logPrefix, err);
  }

  // L'ingresso con codice o link passa da una richiesta di accesso approvata da un admin
  // (pagina /join/:code, GroupInviteService).
}
