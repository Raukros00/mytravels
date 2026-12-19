import { formatCoordinates, parseCoordinates, roundCoordinates } from './coordinates.utils';

const FINA = { lat: 37.7987, lng: 12.4342 };

describe('coordinates.utils', () => {
  it('coppie decimali con virgola, spazio, punto e virgola o parentesi', () => {
    for (const text of ['37.7987, 12.4342', '37.7987 12.4342', '37.7987;12.4342', ' (37.7987,12.4342) ']) {
      expect(parseCoordinates(text)).withContext(text).toEqual({ kind: 'ok', point: FINA });
    }
    expect(parseCoordinates('-33.8568, 151.2153')).toEqual({ kind: 'ok', point: { lat: -33.8568, lng: 151.2153 } });
  });

  it('virgola decimale all\'italiana', () => {
    expect(parseCoordinates('37,7987 12,4342')).toEqual({ kind: 'ok', point: FINA });
    expect(parseCoordinates('37,7987; 12,4342')).toEqual({ kind: 'ok', point: FINA });
  });

  it('gradi, primi e secondi con l\'emisfero (anche Ovest come O o W)', () => {
    const r = parseCoordinates('37°47\'55.3"N 12°26\'03.1"E');
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.point.lat).toBeCloseTo(37.798694, 5);
      expect(r.point.lng).toBeCloseTo(12.434194, 5);
    }
    expect(parseCoordinates('40° 26.767′ N 79° 58.933′ W')).toEqual({ kind: 'ok', point: { lat: 40.446117, lng: -79.982217 } });
    expect(parseCoordinates('37.7987° N, 3.5° O')).toEqual({ kind: 'ok', point: { lat: 37.7987, lng: -3.5 } });
    expect(parseCoordinates('33°51′24″S 151°12′55″E').kind).toBe('ok');
  });

  it('link di Google Maps: punto del luogo prima del centro della vista', () => {
    const place = 'https://www.google.com/maps/place/Cantine+Fina/@37.80,12.43,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d37.7987!4d12.4342';
    expect(parseCoordinates(place)).toEqual({ kind: 'ok', point: FINA });
    expect(parseCoordinates('https://www.google.com/maps/@37.7987,12.4342,17z')).toEqual({ kind: 'ok', point: FINA });
    expect(parseCoordinates('https://maps.google.com/?q=37.7987,12.4342')).toEqual({ kind: 'ok', point: FINA });
    expect(parseCoordinates('https://www.google.com/maps/search/?api=1&query=37.7987%2C12.4342')).toEqual({ kind: 'ok', point: FINA });
    expect(parseCoordinates('https://www.google.com/maps/dir/?api=1&destination=37.7987,12.4342')).toEqual({ kind: 'ok', point: FINA });
  });

  it('link di Apple Maps, OpenStreetMap e geo:', () => {
    expect(parseCoordinates('https://maps.apple.com/?ll=37.7987,12.4342&q=Cantine')).toEqual({ kind: 'ok', point: FINA });
    expect(parseCoordinates('https://www.openstreetmap.org/?mlat=37.7987&mlon=12.4342#map=17/37.79/12.43')).toEqual({ kind: 'ok', point: FINA });
    expect(parseCoordinates('https://www.openstreetmap.org/#map=17/37.7987/12.4342')).toEqual({ kind: 'ok', point: FINA });
    expect(parseCoordinates('geo:37.7987,12.4342?z=17')).toEqual({ kind: 'ok', point: FINA });
  });

  it('link brevi di Google Maps: riconosciuti ma senza coordinate', () => {
    expect(parseCoordinates('https://maps.app.goo.gl/AbCdEf123')).toEqual({ kind: 'short-link' });
    expect(parseCoordinates('Guarda qui https://goo.gl/maps/xyz')).toEqual({ kind: 'short-link' });
  });

  it('testo non riconosciuto o fuori scala: non valido', () => {
    for (const text of ['', '   ', 'Contrada Bausa, Marsala', '37.79', '95.0, 12.4', '37.79, 190', 'Via Roma 12, 91025',
      '37°47\'N 38°10\'N', 'https://www.google.com/maps/search/Cantine+Fina', '%E0%A4%A']) {
      expect(parseCoordinates(text).kind).withContext(text).toBe('invalid');
    }
    expect(parseCoordinates(null).kind).toBe('invalid');
  });

  it('arrotondamento a 6 decimali e formato leggibile', () => {
    expect(roundCoordinates({ lat: 37.79870049, lng: 12.43419951 })).toEqual({ lat: 37.7987, lng: 12.4342 });
    expect(formatCoordinates(FINA)).toBe('37.798700, 12.434200');
    expect(parseCoordinates(formatCoordinates(FINA))).toEqual({ kind: 'ok', point: FINA });
  });
});
