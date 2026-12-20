import { inject } from '@angular/core';
import { Route, Routes, UrlSegment } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { authEntryGuard } from './core/guards/auth-entry.guard';
import { homeGuard } from './core/guards/home.guard';
import { AuthService } from './core/services/auth.service';
import { isTripCode } from './core/utils/trip-code.utils';

/** Rotte sconosciute: i viaggi per chi è loggato, Esplora (l'unica sezione pubblica) per i visitatori. */
const homeRedirect = () => (inject(AuthService).isAuthenticated() ? '/trips' : '/explore');

export const routes: Routes = [
  {
    // Apertura dell'app: durante un viaggio la guida della giornata (#104), altrimenti come homeRedirect.
    path: '',
    pathMatch: 'full',
    canActivate: [homeGuard],
    children: []
  },
  // Accesso e registrazione sono una modale: queste rotte la aprono sopra Esplora.
  { path: 'login', canActivate: [authEntryGuard], data: { tab: 'login' }, children: [] },
  { path: 'register', canActivate: [authEntryGuard], data: { tab: 'register' }, children: [] },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent)
  },
  {
    // «Unisciti con un codice» (#207): le 6 caselle per il codice di un viaggio.
    path: 'join',
    pathMatch: 'full',
    canActivate: [authGuard],
    loadComponent: () => import('./features/trips/trip-join/trip-join.component').then(m => m.TripJoinComponent)
  },
  {
    // Link a un viaggio (/join/<6 caratteri>): anteprima senza digitare il codice. I codici dei gruppi (GRP-…) vanno sotto.
    path: 'join/:code',
    canMatch: [(_: Route, segments: UrlSegment[]) => isTripCode(segments[1]?.path)],
    canActivate: [authGuard],
    loadComponent: () => import('./features/trips/trip-join/trip-join.component').then(m => m.TripJoinComponent)
  },
  {
    // Link invito a un gruppo: chi non è loggato accede dalla modale e poi torna qui.
    path: 'join/:code',
    canActivate: [authGuard],
    loadComponent: () => import('./features/groups/group-join/group-join.component').then(m => m.GroupJoinComponent)
  },
  {
    path: 'groups',
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./features/groups/group-list/group-list.component').then(m => m.GroupListComponent)
      },
      {
        path: ':id/settings',
        loadComponent: () => import('./features/groups/group-settings/group-settings.component').then(m => m.GroupSettingsComponent)
      },
      {
        path: ':id',
        loadComponent: () => import('./features/groups/group-detail/group-detail.component').then(m => m.GroupDetailComponent)
      }
    ]
  },
  {
    path: 'trips',
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./features/trips/trip-list/trip-list.component').then(m => m.TripListComponent)
      },
      {
        path: 'new',
        loadComponent: () => import('./features/trips/trip-create/trip-create.component').then(m => m.TripCreateComponent)
      },
      {
        // «Proponi al gruppo» (#202): mete e date in gara, il gruppo vota entro la scadenza.
        path: 'propose',
        loadComponent: () => import('./features/trips/trip-proposal/proposal-create/proposal-create.component').then(m => m.ProposalCreateComponent)
      },
      {
        // Elenco completo con ricerca, filtri ed elimina: «Vedi tutti» della home (#192).
        path: 'all',
        loadComponent: () => import('./features/trips/trip-all/trip-all.component').then(m => m.TripAllComponent)
      },
      {
        // Votazione di una proposta (#203, #204): voto per opzione, pareggio, «Crea il viaggio».
        path: ':id/vote',
        loadComponent: () => import('./features/trips/trip-proposal/proposal-vote/proposal-vote.component').then(m => m.ProposalVoteComponent)
      },
      {
        // Vecchia guida "In viaggio" (#103; push, homepage #104): ora è la sezione Oggi del viaggio (#227).
        path: ':id/live',
        redirectTo: ':id/oggi'
      },
      {
        // Il viaggio con le sue sezioni (#227). `/trips/:id` (anche con il vecchio `?tab=`) porta alla sezione
        // predefinita: la sceglie la pagina, che conosce le date del viaggio.
        path: ':id',
        loadComponent: () => import('./features/trips/trip-detail/trip-detail.component').then(m => m.TripDetailComponent),
        children: [
          { path: '', pathMatch: 'full', children: [] },
          ...['oggi', 'itinerario', 'food', 'spese', 'gruppo', 'piano'].map(path => ({ path, children: [] }))
        ]
      }
    ]
  },
  {
    path: 'explore',
    // Pubblica: visibile anche senza login.
    children: [
      {
        path: '',
        loadComponent: () => import('./features/explore/explore.component').then(m => m.ExploreComponent)
      },
      {
        path: ':id',
        loadComponent: () => import('./features/explore/explore-detail/explore-detail.component').then(m => m.ExploreDetailComponent)
      }
    ]
  },
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () => import('./features/profile/profile.component').then(m => m.ProfileComponent)
  },
  {
    path: '**',
    redirectTo: homeRedirect
  }
];
