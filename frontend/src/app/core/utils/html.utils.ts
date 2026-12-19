/**
 * Testo dell'utente dentro HTML costruito a mano (es. i popup di Leaflet, che usano innerHTML e non passano
 * dal sanificatore di Angular): i caratteri speciali diventano entità, così un nome come `<img onerror=…>`
 * resta testo (#187). Solo funzioni pure.
 */
const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/** Testo sicuro per il contenuto di un elemento o per il valore di un attributo tra virgolette. */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, ch => ENTITIES[ch]);
}
