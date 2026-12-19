/**
 * Coordinate scritte o incollate a mano (#178), per i luoghi che la ricerca non trova: coppie decimali,
 * gradi/primi/secondi e link delle app di mappe. Solo funzioni pure, nessuna chiamata esterna.
 */
import { LatLng, hasCoords } from './geo.utils';

export type ParsedCoordinates =
  | { kind: 'ok'; point: LatLng }
  /** Link breve (maps.app.goo.gl): rimanda a Google senza coordinate nel testo. */
  | { kind: 'short-link' }
  | { kind: 'invalid' };

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)';
/** Parametri dei link con "lat,lng": Google (q, query, ll, destination…), Apple Maps (ll, q). */
const URL_PAIR = new RegExp(`[?&](?:q|query|ll|sll|center|destination|daddr)=${NUM}\\s*,\\s*${NUM}(?![\\d.])`, 'i');
/** Punto del luogo nei link di Google Maps ("…!3d37.79!4d12.43"): più preciso del centro della vista. */
const GOOGLE_PLACE = new RegExp(`!3d${NUM}!4d${NUM}`);
/** Centro della vista nei link di Google Maps ("…/@37.79,12.43,15z"). */
const GOOGLE_VIEW = new RegExp(`@${NUM},${NUM}(?![\\d.])`);
/** OpenStreetMap: "?mlat=…&mlon=…" e "#map=17/37.79/12.43". */
const OSM_MARKER = new RegExp(`mlat=${NUM}&mlon=${NUM}`, 'i');
const OSM_VIEW = new RegExp(`#map=\\d{1,2}/${NUM}/${NUM}`);
/** "geo:37.79,12.43" (link dei telefoni). */
const GEO_URI = new RegExp(`^geo:${NUM}\\s*,\\s*${NUM}`, 'i');
/** "37.7987, 12.4342", "37.7987 12.4342", "37.7987;12.4342". */
const DECIMAL_PAIR = new RegExp(`^\\(?${NUM}\\s*[,;\\s]\\s*${NUM}\\)?$`);
/** Con la virgola decimale: "37,7987 12,4342" o "37,7987; 12,4342". */
const COMMA_DECIMAL_PAIR = /^\(?(-?\d{1,3},\d+)\s*[;\s]\s*(-?\d{1,3},\d+)\)?$/;
/**
 * Una coordinata con l'emisfero: "37°47'55.3"N", "37° 47.92' N", "37.7987° N". O = Ovest.
 * Gradi, primi e secondi possono avere i decimali (anche con la virgola).
 */
const DMS = /(\d{1,3}(?:[.,]\d+)?)\s*°\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['′’]\s*)?(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["″”]|''|′′)\s*)?([NSEWO])\b/gi;
const SHORT_LINK = /\b(?:maps\.app\.goo\.gl|goo\.gl\/maps)\//i;

/** Coordinate da testo incollato: coppia decimale, gradi/primi/secondi o link di una app di mappe. */
export function parseCoordinates(text: string | null | undefined): ParsedCoordinates {
  const raw = (text ?? '').trim();
  if (!raw) return { kind: 'invalid' };
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Testo con "%" non valido: si usa così com'è.
  }

  for (const pattern of [GOOGLE_PLACE, URL_PAIR, OSM_MARKER, GEO_URI, GOOGLE_VIEW, OSM_VIEW]) {
    const m = pattern.exec(decoded);
    if (m) return result(Number(m[1]), Number(m[2]));
  }
  if (SHORT_LINK.test(decoded)) return { kind: 'short-link' };

  const pair = DECIMAL_PAIR.exec(decoded);
  if (pair) return result(Number(pair[1]), Number(pair[2]));
  const commaPair = COMMA_DECIMAL_PAIR.exec(decoded);
  if (commaPair) return result(decimal(commaPair[1]), decimal(commaPair[2]));

  return parseDms(decoded);
}

/** "37.798700, 12.434200": il formato che si può incollare di nuovo qui o in qualunque app di mappe. */
export function formatCoordinates(point: LatLng): string {
  return `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`;
}

/** Arrotondate a 6 decimali (circa 10 cm): basta per una tappa e non porta rumore nel salvataggio. */
export function roundCoordinates(point: LatLng): LatLng {
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return { lat: round(point.lat), lng: round(point.lng) };
}

function parseDms(text: string): ParsedCoordinates {
  let lat: number | null = null;
  let lng: number | null = null;
  for (const m of text.matchAll(DMS)) {
    const value = decimal(m[1]) + (m[2] ? decimal(m[2]) / 60 : 0) + (m[3] ? decimal(m[3]) / 3600 : 0);
    const hemisphere = m[4].toUpperCase();
    if (hemisphere === 'N' || hemisphere === 'S') {
      if (lat !== null) return { kind: 'invalid' };
      lat = hemisphere === 'S' ? -value : value;
    } else {
      if (lng !== null) return { kind: 'invalid' };
      lng = hemisphere === 'E' ? value : -value;
    }
  }
  return lat !== null && lng !== null ? result(lat, lng) : { kind: 'invalid' };
}

function decimal(s: string): number {
  return Number(s.replace(',', '.'));
}

function result(lat: number, lng: number): ParsedCoordinates {
  const point = { lat, lng };
  return hasCoords(point) ? { kind: 'ok', point: roundCoordinates(point) } : { kind: 'invalid' };
}
