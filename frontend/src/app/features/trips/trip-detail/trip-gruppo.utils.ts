import { TripPoll } from '../../../core/models/trip-poll.model';
import { CrewMember } from './models/trip-team.model';

/** Testo da tradurre: chiave e parametri. */
export interface I18nText {
  key: string;
  params?: Record<string, unknown>;
}

/**
 * Cosa fa una persona nel viaggio (#234, dati di #237): «Organizza il viaggio», «Tiene i conti», «Ha proposto 6 posti»;
 * senza ruoli né proposte il ruolo nel gruppo («Amministra il gruppo» / «Nel gruppo»). Solo dati che esistono.
 */
export function crewRoleTexts(member: CrewMember | null | undefined, groupRole: 'admin' | 'member'): I18nText[] {
  const texts: I18nText[] = [];
  if (member?.roles.includes('organizer')) texts.push({ key: 'trip.crew.roles.organizer' });
  if (member?.roles.includes('treasurer')) texts.push({ key: 'trip.crew.roles.treasurer' });
  const places = member?.placesAdded ?? 0;
  if (places > 0) texts.push({ key: places === 1 ? 'trip.crew.roles.places_one' : 'trip.crew.roles.places_other', params: { count: places } });
  if (!texts.length) texts.push({ key: groupRole === 'admin' ? 'trip.group.admin' : 'trip.group.member' });
  return texts;
}

/**
 * Riga sotto il nome del gruppo: «insieme dal 2023 · 6 viaggi · 61 posti provati», solo con i dati che ci sono
 * (anno di creazione del gruppo, viaggi confermati e posti provati da #236 se più di zero).
 */
export function groupMetaTexts(createdAt: string | null | undefined, stats: { trips: number; triedPlaces: number } | null): I18nText[] {
  const texts: I18nText[] = [];
  const year = createdAt && /^\d{4}/.test(createdAt) ? Number(createdAt.slice(0, 4)) : null;
  if (year) texts.push({ key: 'trip.crew.since', params: { year } });
  if (stats && stats.trips > 0) texts.push({ key: stats.trips === 1 ? 'trip.crew.trips_one' : 'trip.crew.trips_other', params: { count: stats.trips } });
  if (stats && stats.triedPlaces > 0) texts.push({ key: stats.triedPlaces === 1 ? 'trip.crew.tried_one' : 'trip.crew.tried_other', params: { count: stats.triedPlaces } });
  return texts;
}

/**
 * «Decisioni aperte»: i voti aperti che aspettano il voto dell'utente (i più vicini alla chiusura in cima), poi
 * quelli già votati; infine i pareggi chiusi che deve decidere lui.
 */
export function openDecisions(polls: readonly TripPoll[]): TripPoll[] {
  const byDeadline = (a: TripPoll, b: TripPoll) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.id.localeCompare(b.id);
  const open = polls.filter(p => p.status === 'open');
  const waiting = open.filter(p => !p.myOptionId).sort(byDeadline);
  const voted = open.filter(p => !!p.myOptionId).sort(byDeadline);
  const toChoose = polls.filter(p => p.status === 'closed' && p.canManage).sort(byDeadline);
  return [...waiting, ...voted, ...toChoose];
}
