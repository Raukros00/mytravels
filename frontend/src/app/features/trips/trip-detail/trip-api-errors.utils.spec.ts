import { apiErrorInfo, apiErrorKey } from './trip-api-errors.utils';

describe('trip-api-errors.utils', () => {
  it('legge stato, codice e campo', () => {
    expect(apiErrorInfo({ status: 400, error: { code: 'POLL_INVALID', field: 'deadline', message: 'x' } }))
      .toEqual({ status: 400, code: 'POLL_INVALID', field: 'deadline' });
    expect(apiErrorInfo(null)).toEqual({ status: 0, code: null, field: null });
    expect(apiErrorInfo({ status: 404, error: '' })).toEqual({ status: 404, code: null, field: null });
  });

  it('codici noti, rete e generico', () => {
    expect(apiErrorKey({ status: 409, error: { code: 'POLL_CLOSED' } })).toBe('trip.errors.POLL_CLOSED');
    expect(apiErrorKey({ status: 409, error: { code: 'PLACE_TRIED_BY_VISIT' } })).toBe('trip.errors.PLACE_TRIED_BY_VISIT');
    expect(apiErrorKey({ status: 500, error: { code: 'SOMETHING_ELSE' } })).toBe('trip.errors.generic');
    expect(apiErrorKey({ status: 0 })).toBe('trip.errors.network');
  });
});
