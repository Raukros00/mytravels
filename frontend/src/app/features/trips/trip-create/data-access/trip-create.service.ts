import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap, throwError } from 'rxjs';
import { Group } from '../../../../core/models/group.model';
import { PublicUser } from '../../../../core/models/invite.model';
import { CreateTripDto, Trip } from '../../../../core/models/trip.model';
import { ApiService } from '../../../../core/services/api.service';
import { GroupService } from '../../../../core/services/group.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { ToastService } from '../../../../core/services/toast.service';
import { TripService } from '../../../../core/services/trip.service';

/** Cosa crea il flusso «Crea da zero»: il viaggio, in un gruppo esistente o in uno nuovo, e gli inviti. */
export interface TripCreateRequest {
  trip: Omit<CreateTripDto, 'groupId' | 'currency'>;
  /** Gruppo scelto tra i propri; null = se ne crea uno nuovo solo per questo viaggio. */
  groupId: string | null;
  /** Persone da invitare nel gruppo del viaggio (utenti registrati). */
  people: readonly PublicUser[];
}

export interface TripCreateResult {
  trip: Trip;
  /** Gruppo del viaggio (quello scelto o quello appena creato). */
  groupId: string;
  /** Codice del link per entrare nel gruppo (`/join/<codice>`), se noto. */
  inviteCode: string | null;
  /** Vero se il gruppo è stato creato apposta per il viaggio. */
  newGroup: boolean;
  /** Inviti partiti davvero (quelli rifiutati dal server sono già stati segnalati). */
  invited: PublicUser[];
}

/** Colore del gruppo creato per un viaggio: lo stesso di default della creazione dei gruppi. */
const NEW_GROUP_COLOR = '#4f46e5';

/**
 * Creazione di un viaggio dal flusso «Crea da zero» (#197). Un viaggio appartiene sempre a un gruppo: chi va da solo
 * o invita persone singole ottiene un gruppo nuovo con il nome del viaggio. Tutto parte solo con «Crea il viaggio»:
 * se il viaggio non si salva, il gruppo appena creato viene tolto (nessun gruppo vuoto rimasto) e gli inviti non partono.
 */
@Injectable({ providedIn: 'root' })
export class TripCreateService {
  private readonly api = inject(ApiService);
  private readonly trips = inject(TripService);
  private readonly groups = inject(GroupService);
  private readonly notifications = inject(NotificationService);
  private readonly toast = inject(ToastService);

  create(request: TripCreateRequest): Observable<TripCreateResult> {
    const existing = request.groupId ? this.groups.getGroupById(request.groupId) ?? null : null;
    const group$: Observable<{ id: string; currency?: string; inviteCode: string | null; isNew: boolean }> = request.groupId
      ? of({ id: request.groupId, currency: existing?.currency, inviteCode: existing?.inviteCode ?? null, isNew: false })
      : this.createGroup(request.trip.title).pipe(
          map(g => ({ id: g.id, currency: g.currency, inviteCode: g.inviteCode ?? null, isNew: true })));

    return group$.pipe(
      switchMap(group => this.trips.createTrip({ ...request.trip, groupId: group.id, currency: group.currency || 'EUR' }).pipe(
        // Viaggio non salvato: il gruppo creato apposta non deve restare vuoto.
        catchError(err => group.isNew ? this.dropGroup(group.id).pipe(switchMap(() => throwError(() => err))) : throwError(() => err)),
        switchMap(trip => this.invite(group.id, request.people).pipe(
          map(invited => ({ trip, groupId: group.id, inviteCode: group.inviteCode, newGroup: group.isNew, invited })))),
        map(result => {
          if (group.isNew) this.groups.loadGroups(); // il gruppo nuovo entra nell'elenco dei propri gruppi
          return result;
        }),
      )),
    );
  }

  private createGroup(title: string): Observable<Group> {
    return this.api.post<Group>('/api/v1/groups', {
      name: title,
      description: `Il gruppo del viaggio «${title}».`,
      icon: '✈️',
      color: NEW_GROUP_COLOR,
    }).pipe(
      catchError(err => {
        console.warn('Could not create the trip group:', err?.status, err?.message);
        this.toast.error('Non è stato possibile creare il viaggio. Riprova.');
        return throwError(() => err);
      }),
    );
  }

  private dropGroup(groupId: string): Observable<unknown> {
    return this.api.delete(`/api/v1/groups/${encodeURIComponent(groupId)}`).pipe(
      catchError(err => {
        console.warn('Could not remove the empty trip group:', err?.status);
        return of(null);
      }),
    );
  }

  /** Inviti nel gruppo del viaggio: uno che fallisce non blocca gli altri e viene segnalato. */
  private invite(groupId: string, people: readonly PublicUser[]): Observable<PublicUser[]> {
    if (!people.length) return of([]);
    return forkJoin(people.map(user => this.notifications.sendGroupInvite(user.id, groupId).pipe(
      map(() => user as PublicUser | null),
      catchError(err => {
        console.warn('Could not invite user to the trip group:', err?.status);
        this.toast.error(err?.status === 409
          ? `${user.name} fa già parte del gruppo.`
          : `Non è stato possibile invitare ${user.name}.`);
        return of(null);
      }),
    ))).pipe(map(list => list.filter((u): u is PublicUser => u !== null)));
  }
}
