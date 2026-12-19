import { escapeHtml } from './html.utils';

describe('html.utils', () => {
  it('escapeHtml: tag, attributi e virgolette diventano testo', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(escapeHtml("Trattoria dell'Arte & Co.")).toBe('Trattoria dell&#39;Arte &amp; Co.');
    expect(escapeHtml('"><script>x</script>')).toBe('&quot;&gt;&lt;script&gt;x&lt;/script&gt;');
  });

  it('escapeHtml: testo normale invariato, null e undefined vuoti, numeri come testo', () => {
    expect(escapeHtml('Cantine Fina – Marsala')).toBe('Cantine Fina – Marsala');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(42)).toBe('42');
  });
});
