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
        // Elenco completo con ricerca, filtri ed elimina: «Vedi tutti» della home (#192).
        path: 'all',
        loadComponent: () => import('./features/trips/trip-all/trip-all.component').then(m => m.TripAllComponent)
      },
      {
        // Modalità "In viaggio": guida della giornata (#103).
        path: ':id/live',
        loadComponent: () => import('./features/trips/trip-live/trip-live.component').then(m => m.TripLiveComponent)
      },
      {
        path: ':id',
        loadComponent: () => import('./features/trips/trip-detail/trip-detail.component').then(m => m.TripDetailComponent)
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
  // Pagine informative pubbliche (epica #167)
  {
    path: 'privacy',
    data: { doc: 'privacy' },
    loadComponent: () => import('./features/legal/legal-page.component').then(m => m.LegalPageComponent)
  },
  {
    path: 'termini',
    data: { doc: 'termini' },
    loadComponent: () => import('./features/legal/legal-page.component').then(m => m.LegalPageComponent)
  },
  {
    path: 'cookie',
    data: { doc: 'cookie' },
    loadComponent: () => import('./features/legal/legal-page.component').then(m => m.LegalPageComponent)
  },
  {
    // Pagina pubblica «Il nostro impatto green» (epica #168).
    path: 'impatto-green',
    loadComponent: () => import('./features/green/green.component').then(m => m.GreenComponent)
  },
  {
    path: '**',
    redirectTo: homeRedirect
  }
];
