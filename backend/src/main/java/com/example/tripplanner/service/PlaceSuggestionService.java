package com.example.tripplanner.service;

import com.example.tripplanner.model.GeoPoint;
import com.example.tripplanner.model.Trip;
import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * Suggerimenti di cosa visitare (#183), solo luoghi reali:
 * <ol>
 *   <li>voci di Wikipedia vicine alla destinazione ({@code generator=geosearch}, entro 10 km);</li>
 *   <li>scartate quelle che non si visitano (strade, stazioni, eventi, comuni…) in base alla descrizione breve;</li>
 *   <li>importanza = numero di edizioni di Wikipedia della voce (sitelinks di Wikidata);</li>
 *   <li>i più importanti a {@link SuggestionRanker} (Claude), che sceglie e ordina; senza, l'ordine per importanza;</li>
 *   <li>descrizione = inizio della voce di Wikipedia (CC BY-SA, con il link), indirizzo dal reverse di Photon.</li>
 * </ol>
 * In cache per destinazione: Wikipedia, Wikidata e Claude si chiamano una volta per città ogni {@value #CACHE_HOURS} ore.
 * Senza destinazione con coordinate o con Wikipedia spenta la lista è vuota; ogni fonte che non risponde degrada.
 */
@Service
public class PlaceSuggestionService {

    /** Luogo suggerito, pronto per diventare un'attività. */
    public record Suggestion(String id, String name, String category, String description, String sourceUrl,
                             double lat, double lng, String address) {}

    /** {@code ranking}: "ai" (scelti da Claude) o "popularity" (per importanza). */
    public record Result(boolean enabled, String ranking, List<Suggestion> places) {}

    private record Candidate(String id, String title, String description, double lat, double lng, int sitelinks) {}

    private record Cached(Result result, Instant at) {}

    private static final Logger log = LoggerFactory.getLogger(PlaceSuggestionService.class);
    static final int MAX_SUGGESTIONS = 15;
    /** Candidati inviati al modello (i più importanti dopo il filtro). */
    private static final int MAX_FOR_RANKING = 40;
    private static final int GEOSEARCH_LIMIT = 500;
    /** Candidati (i più vicini dopo il filtro) di cui leggere l'importanza: 3 richieste a Wikidata, in sequenza. */
    private static final int MAX_FOR_IMPORTANCE = 150;
    /** Richieste di indirizzo contemporanee all'istanza pubblica di Photon. */
    private static final int ADDRESS_CONCURRENCY = 3;
    /** Attesa massima per tutti gli indirizzi insieme: senza, l'attività si salva con le sole coordinate. */
    private static final long ADDRESS_DEADLINE_SECONDS = 4;
    private static final int RADIUS_M = 10_000;
    private static final long CACHE_HOURS = 24;
    private static final int MAX_CACHE = 200;
    private static final int MAX_DESCRIPTION = 320;
    private static final double SAME_PLACE_M = 150;

    /**
     * Ciò che non si visita, riconosciuto dall'inizio della descrizione breve di Wikipedia (che comincia dal tipo:
     * "strada di Barcellona", "comune italiano", "stazione della metropolitana") o del titolo ("Stazione di…").
     * Solo all'inizio: "chiesa nel comune di Marsala" resta.
     */
    private static final Pattern NOT_A_SIGHT_DESCRIPTION = Pattern.compile(
            "^\\s*(?:ex |antic[oa] )?(comune|città|capoluogo|frazione|centro abitato|località|quartiere|circoscrizione|"
                    + "provincia|regione|comarca|comunità|nazionalità|stato |stazione|metropolitana|aeroporto|autostrada|"
                    + "strada|via |viale|corso |carrer|avinguda|squadra|club|società|azienda|banca|scuola|liceo|"
                    + "università|ospedale|biblioteca|archivio|battaglia|assedio|bombardament|attentato|incursion|evento|"
                    + "guerra|elezion|famiglia|calciatore|politico|attore|attrice|cantante|scrittore|pittore|"
                    + "architetto|diocesi|parrocchia|caserma|carcere|periodico|giornale|emittente|nave|sottrazione|"
                    + "omicidio|delitto|strage|impianto sportivo|palazzetto|edificio per uffici|grattacielo per uffici)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern NOT_A_SIGHT_TITLE = Pattern.compile(
            "^(stazione|aeroporto|idroscalo|carrer|avinguda|via |viale |corso |bombardament|battaglia|assedio|strage|"
                    + "diocesi|elezioni|campionato|linea )",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    /** Le città antiche sono siti archeologici: "città della Sicilia antica e sito archeologico" (Mozia) resta. */
    private static final Pattern ARCHAEOLOGICAL = Pattern.compile("archeologic|rovine|antica|antico", Pattern.CASE_INSENSITIVE);

    /** Parole tipiche dei luoghi da visitare (parole intere): senza Claude solo questi, con la categoria indicata. */
    private static final Map<String, Pattern> CATEGORY_HINTS = new LinkedHashMap<>();
    static {
        CATEGORY_HINTS.put("museum", hint("museo|musei|museu|musée|museum|pinacoteca|galleria d'arte"));
        CATEGORY_HINTS.put("nature", hint("riserva|parco|giardino|giardini|spiaggia|isola|isole|capo|lago|monte|grotta|"
                + "cascata|laguna|saline|area protetta|oasi|bosco|scogliera|baia"));
        CATEGORY_HINTS.put("shopping", hint("mercato|mercat|boqueria|galleria commerciale"));
        CATEGORY_HINTS.put("experience", hint("cantina|cantine|teatro|stadio|acquario|zoo|terme|enoteca"));
        CATEGORY_HINTS.put("monument", hint("chiesa|cattedrale|duomo|basilica|santuario|abbazia|monastero|convento|"
                + "cappella|castello|fortezza|torre|palazzo|villa|casa|porta|arco|piazza|plaça|fontana|monumento|statua|"
                + "ponte|anfiteatro|tempio|sito archeologico|necropoli|rovine|mura|faro|sinagoga|moschea|architettura|"
                + "opera di|baglio|tonnara"));
    }

    private static Pattern hint(String words) {
        return Pattern.compile("(?<![\\p{L}])(" + words + ")(?![\\p{L}])", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    }

    static boolean isSight(String title, String description, String destination) {
        if (title.equalsIgnoreCase(destination) || title.toLowerCase(Locale.ROOT).startsWith(destination.toLowerCase(Locale.ROOT) + " (")) {
            return false;
        }
        if (NOT_A_SIGHT_TITLE.matcher(title).find()) return false;
        return !NOT_A_SIGHT_DESCRIPTION.matcher(description).find() || ARCHAEOLOGICAL.matcher(description).find();
    }

    private final String wikipediaUrl;
    private final String wikidataUrl;
    private final RestClient client;
    private final SuggestionRanker ranker;
    private final PoiService pois;
    private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
    private final Map<String, Cached> cache = Collections.synchronizedMap(new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Cached> eldest) {
            return size() > MAX_CACHE;
        }
    });

    public PlaceSuggestionService(@Value("${wikipedia.url:https://it.wikipedia.org/w/api.php}") String wikipediaUrl,
                                  @Value("${wikidata.url:https://www.wikidata.org/w/api.php}") String wikidataUrl,
                                  @Value("${photon.user-agent:WanderBite/1.0 (+https://test.alessandrodominici.dev)}") String userAgent,
                                  SuggestionRanker ranker,
                                  PoiService pois) {
        this.wikipediaUrl = wikipediaUrl == null ? "" : wikipediaUrl.trim();
        this.wikidataUrl = wikidataUrl == null ? "" : wikidataUrl.trim();
        this.ranker = ranker;
        this.pois = pois;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout((int) Duration.ofSeconds(3).toMillis());
        factory.setReadTimeout((int) Duration.ofSeconds(8).toMillis());
        this.client = RestClient.builder()
                .requestFactory(factory)
                .defaultHeader(HttpHeaders.USER_AGENT, userAgent)
                .build();
    }

    public boolean isEnabled() {
        return !wikipediaUrl.isEmpty();
    }

    /**
     * Luoghi da visitare attorno alla destinazione del viaggio, senza quelli già nel viaggio
     * (stesso nome o a meno di {@value #SAME_PLACE_M} m da un'attività o da un locale).
     */
    public Result suggest(Trip trip) {
        if (!isEnabled()) return new Result(false, "popularity", List.of());
        Double lat = trip.getDestinationLat();
        Double lng = trip.getDestinationLng();
        if (lat == null || lng == null) return new Result(true, "popularity", List.of());

        String destination = trip.getDestination() == null ? "" : trip.getDestination().trim();
        // ~1 km: la stessa città dei viaggi di tutti i gruppi usa la stessa voce.
        String key = String.format(Locale.ROOT, "%.2f,%.2f", lat, lng);
        Cached hit = cache.get(key);
        Result all;
        if (hit != null && hit.at().plus(Duration.ofHours(CACHE_HOURS)).isAfter(Instant.now())) {
            all = hit.result();
        } else {
            Optional<Result> fresh = compute(destination, lat, lng);
            if (fresh.isEmpty()) return new Result(true, "popularity", List.of());
            all = fresh.get();
            // Una scelta fatta senza Claude per un errore temporaneo non si tiene a lungo: la cache vale un'ora.
            boolean degraded = ranker.isEnabled() && !"ai".equals(all.ranking());
            cache.put(key, new Cached(all, degraded ? Instant.now().minus(Duration.ofHours(CACHE_HOURS - 1)) : Instant.now()));
        }
        List<Suggestion> fresh = all.places().stream().filter(s -> !alreadyInTrip(trip, s)).toList();
        return new Result(true, all.ranking(), fresh);
    }

    private Optional<Result> compute(String destination, double lat, double lng) {
        List<Candidate> candidates;
        try {
            candidates = nearbyArticles(destination, lat, lng);
        } catch (RestClientException | IllegalStateException e) {
            log.warn("Suggerimenti: Wikipedia non risponde per '{}': {}", destination, e.getMessage());
            return Optional.empty();
        }
        candidates = withImportance(candidates);
        candidates.sort(Comparator.comparingInt(Candidate::sitelinks).reversed());
        List<Candidate> top = candidates.stream().limit(MAX_FOR_RANKING).toList();

        Map<String, Candidate> byId = top.stream().collect(Collectors.toMap(Candidate::id, c -> c, (a, b) -> a, LinkedHashMap::new));
        Optional<List<SuggestionRanker.Pick>> ai = ranker.rank(destination,
                top.stream().map(c -> new SuggestionRanker.Candidate(c.id(), c.title(), c.description())).toList(),
                MAX_SUGGESTIONS);
        List<SuggestionRanker.Pick> picks = ai.filter(p -> !p.isEmpty()).orElseGet(() -> top.stream()
                .map(c -> new SuggestionRanker.Pick(c.id(), categoryHint(c)))
                .filter(p -> p.category() != null)
                .limit(MAX_SUGGESTIONS)
                .toList());
        String ranking = ai.filter(p -> !p.isEmpty()).isPresent() ? "ai" : "popularity";

        List<Candidate> chosen = picks.stream().map(p -> byId.get(p.id())).toList();
        Map<String, String> extracts = extracts(chosen);
        java.util.concurrent.Semaphore slots = new java.util.concurrent.Semaphore(ADDRESS_CONCURRENCY);
        List<CompletableFuture<String>> addresses = chosen.stream()
                .map(c -> CompletableFuture.supplyAsync(() -> {
                    try {
                        slots.acquire();
                        try {
                            return pois.addressAt(c.lat(), c.lng());
                        } finally {
                            slots.release();
                        }
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        return "";
                    }
                }, executor))
                .toList();
        // Indirizzi: un limite complessivo, non uno per luogo (se Photon non risponde non si aspetta 15 volte).
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(ADDRESS_DEADLINE_SECONDS);
        List<Suggestion> places = IntStream.range(0, chosen.size()).mapToObj(i -> {
            Candidate c = chosen.get(i);
            String description = extracts.getOrDefault(c.id(), c.description());
            return new Suggestion(c.id(), c.title(), picks.get(i).category(), description, articleUrl(c.title()),
                    c.lat(), c.lng(), await(addresses.get(i), deadline));
        }).toList();
        return Optional.of(new Result(true, ranking, places));
    }

    // ---------- Wikipedia ----------

    /** Voci con coordinate entro {@value #RADIUS_M} m, senza quelle che non si visitano. */
    private List<Candidate> nearbyArticles(String destination, double lat, double lng) {
        MultiValueMap<String, String> p = new LinkedMultiValueMap<>();
        p.add("action", "query");
        p.add("format", "json");
        p.add("formatversion", "2");
        p.add("generator", "geosearch");
        p.add("ggscoord", String.format(Locale.ROOT, "%.5f|%.5f", lat, lng));
        p.add("ggsradius", String.valueOf(RADIUS_M));
        p.add("ggslimit", String.valueOf(GEOSEARCH_LIMIT));
        p.add("prop", "coordinates|description|pageprops");
        p.add("ppprop", "wikibase_item");
        p.add("colimit", "max");
        JsonNode body = get(wikipediaUrl, p);
        JsonNode pages = body.path("query").path("pages");
        if (!pages.isArray()) {
            // Nessuna voce vicina: query senza "pages". Altrimenti la risposta non è quella attesa.
            if (body.has("query") || body.has("batchcomplete")) return new ArrayList<>();
            throw new IllegalStateException("risposta senza 'query'");
        }
        List<Candidate> out = new ArrayList<>();
        for (JsonNode page : pages) {
            String title = page.path("title").asText("");
            String description = page.path("description").asText("");
            String qid = page.path("pageprops").path("wikibase_item").asText("");
            JsonNode coord = page.path("coordinates").path(0);
            if (title.isEmpty() || !qid.matches("Q\\d+") || !coord.has("lat")) continue;
            if (!isSight(title, description, destination)) continue;
            out.add(new Candidate(qid, title, description, coord.path("lat").asDouble(), coord.path("lon").asDouble(), 0));
        }
        // Wikipedia le restituisce dalla più vicina: si tengono le prime (in città dense sono centinaia).
        return out.size() > MAX_FOR_IMPORTANCE ? new ArrayList<>(out.subList(0, MAX_FOR_IMPORTANCE)) : out;
    }

    /** Inizio della voce (2 frasi, testo semplice) per i luoghi scelti, per id; vuoto se non risponde. */
    private Map<String, String> extracts(List<Candidate> chosen) {
        Map<String, String> byId = new HashMap<>();
        if (chosen.isEmpty()) return byId;
        Map<String, String> idByTitle = chosen.stream().collect(Collectors.toMap(Candidate::title, Candidate::id, (a, b) -> a));
        // L'API restituisce gli estratti a gruppi di 20.
        for (int from = 0; from < chosen.size(); from += 20) {
            List<Candidate> part = chosen.subList(from, Math.min(chosen.size(), from + 20));
            MultiValueMap<String, String> p = new LinkedMultiValueMap<>();
            p.add("action", "query");
            p.add("format", "json");
            p.add("formatversion", "2");
            p.add("prop", "extracts");
            p.add("exintro", "1");
            p.add("explaintext", "1");
            p.add("exsentences", "2");
            p.add("exlimit", "20");
            p.add("titles", part.stream().map(Candidate::title).collect(Collectors.joining("|")));
            try {
                for (JsonNode page : get(wikipediaUrl, p).path("query").path("pages")) {
                    String id = idByTitle.get(page.path("title").asText(""));
                    String text = shorten(page.path("extract").asText(""));
                    if (id != null && !text.isEmpty()) byId.put(id, text);
                }
            } catch (RestClientException | IllegalStateException e) {
                log.warn("Suggerimenti: estratti di Wikipedia non disponibili: {}", e.getMessage());
            }
        }
        return byId;
    }

    // ---------- Wikidata ----------

    /** Importanza = edizioni di Wikipedia della voce (sitelinks); senza Wikidata resta 0 (ordine per distanza). */
    private List<Candidate> withImportance(List<Candidate> candidates) {
        if (wikidataUrl.isEmpty() || candidates.isEmpty()) return new ArrayList<>(candidates);
        Map<String, Integer> counts = new HashMap<>();
        // In sequenza: Wikimedia risponde 429 alle raffiche di richieste in parallelo.
        for (int i = 0; i < candidates.size(); i += 50) {
            try {
                counts.putAll(sitelinks(candidates.subList(i, Math.min(candidates.size(), i + 50))));
            } catch (RestClientException | IllegalStateException e) {
                log.warn("Suggerimenti: importanza da Wikidata non disponibile: {}", e.getMessage());
                break;
            }
        }
        return candidates.stream()
                .map(c -> new Candidate(c.id(), c.title(), c.description(), c.lat(), c.lng(), counts.getOrDefault(c.id(), 0)))
                .collect(Collectors.toCollection(ArrayList::new));
    }

    private Map<String, Integer> sitelinks(List<Candidate> chunk) {
        MultiValueMap<String, String> p = new LinkedMultiValueMap<>();
        p.add("action", "wbgetentities");
        p.add("format", "json");
        p.add("props", "sitelinks");
        p.add("ids", chunk.stream().map(Candidate::id).collect(Collectors.joining("|")));
        Map<String, Integer> out = new HashMap<>();
        get(wikidataUrl, p).path("entities").fields().forEachRemaining(e -> {
            int count = 0;
            for (var it = e.getValue().path("sitelinks").fieldNames(); it.hasNext(); ) {
                // Solo le edizioni di Wikipedia ("itwiki"), non Wikivoyage, Commons…
                if (it.next().matches("[a-z_]+wiki")) count++;
            }
            out.put(e.getKey(), count);
        });
        return out;
    }

    // ---------- Utilità ----------

    private JsonNode get(String url, MultiValueMap<String, String> params) {
        JsonNode body = client.get()
                .uri(UriComponentsBuilder.fromHttpUrl(url).queryParams(params).encode().build().toUri())
                .retrieve()
                .body(JsonNode.class);
        if (body == null) throw new IllegalStateException("risposta vuota");
        return body;
    }

    /** Categoria dalla descrizione o dal titolo; null se non sembra un luogo da visitare (ordine senza Claude). */
    static String categoryHint(Candidate c) {
        String text = c.title() + " " + c.description();
        for (Map.Entry<String, Pattern> e : CATEGORY_HINTS.entrySet()) {
            if (e.getValue().matcher(text).find()) return e.getKey();
        }
        return null;
    }

    /** Al massimo {@value #MAX_DESCRIPTION} caratteri, tagliando a fine parola. */
    static String shorten(String text) {
        String t = text == null ? "" : text.replaceAll("\\s+", " ").trim();
        if (t.length() <= MAX_DESCRIPTION) return t;
        int cut = t.lastIndexOf(' ', MAX_DESCRIPTION - 1);
        return t.substring(0, cut > 0 ? cut : MAX_DESCRIPTION - 1) + "…";
    }

    private String articleUrl(String title) {
        String base = wikipediaUrl.replaceAll("/w/api\\.php$", "");
        return base + "/wiki/" + UriComponentsBuilder.newInstance().path(title.replace(' ', '_')).encode().build().toUriString();
    }

    private static String await(CompletableFuture<String> future, long deadline) {
        try {
            return future.get(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
        } catch (Exception e) {
            future.cancel(true);
            return "";
        }
    }

    private static boolean alreadyInTrip(Trip trip, Suggestion s) {
        String name = s.name().toLowerCase(Locale.ROOT);
        return stopsOf(trip).anyMatch(stop -> stop.name.equalsIgnoreCase(name)
                || (stop.coordinates != null && stop.coordinates.getLat() != null && stop.coordinates.getLng() != null
                && PoiService.distanceKm(stop.coordinates.getLat(), stop.coordinates.getLng(), s.lat(), s.lng()) * 1000 < SAME_PLACE_M));
    }

    private record Stop(String name, GeoPoint coordinates) {}

    private static java.util.stream.Stream<Stop> stopsOf(Trip trip) {
        return java.util.stream.Stream.concat(
                trip.getActivities().stream().map(a -> new Stop(a.getName() == null ? "" : a.getName().trim(), a.getCoordinates())),
                trip.getPlacesToEat().stream().map(p -> new Stop(p.getName() == null ? "" : p.getName().trim(), p.getCoordinates())));
    }
}
