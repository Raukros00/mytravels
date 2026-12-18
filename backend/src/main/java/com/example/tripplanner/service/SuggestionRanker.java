package com.example.tripplanner.service;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.errors.AnthropicException;
import com.anthropic.models.messages.JsonOutputFormat;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StopReason;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Scelta dei luoghi da suggerire (#183) con Claude (di default Claude Haiku 5.5, il modello più economico):
 * riceve solo i candidati reali (nome e descrizione breve di Wikipedia, dati pubblici) e restituisce gli id dei
 * migliori da visitare, in ordine, con la categoria. Non inventa luoghi: gli id sconosciuti vengono scartati.
 *
 * Facoltativo: senza ANTHROPIC_API_KEY (o se l'API non risponde) {@link #rank} restituisce vuoto e i suggerimenti
 * restano ordinati per importanza. Timeout corto e un solo nuovo tentativo.
 */
@Component
public class SuggestionRanker {

    /** Categorie delle attività del frontend (TripActivity.category). */
    public static final List<String> CATEGORIES = List.of("monument", "museum", "nature", "experience", "shopping", "other");

    /** Un luogo scelto: id del candidato e categoria. */
    public record Pick(String id, String category) {}

    /** Candidato inviato al modello. */
    public record Candidate(String id, String name, String description) {}

    private static final Logger log = LoggerFactory.getLogger(SuggestionRanker.class);
    private static final long MAX_TOKENS = 4000;

    private final AnthropicClient client;
    private final String model;
    private final ObjectMapper mapper = new ObjectMapper();

    public SuggestionRanker(@Value("${anthropic.api-key:}") String apiKey,
                            @Value("${anthropic.base-url:}") String baseUrl,
                            @Value("${anthropic.model:claude-haiku-5-5}") String model,
                            @Value("${anthropic.timeout-seconds:20}") long timeoutSeconds) {
        this.model = model == null || model.isBlank() ? "claude-haiku-5-5" : model.trim();
        if (apiKey == null || apiKey.isBlank()) {
            this.client = null;
            return;
        }
        AnthropicOkHttpClient.Builder builder = AnthropicOkHttpClient.builder()
                .apiKey(apiKey.trim())
                .timeout(Duration.ofSeconds(Math.max(5, timeoutSeconds)))
                .maxRetries(1);
        if (baseUrl != null && !baseUrl.isBlank()) builder.baseUrl(baseUrl.trim());
        this.client = builder.build();
    }

    /** false senza chiave: nessuna chiamata, ordine per importanza. */
    public boolean isEnabled() {
        return client != null;
    }

    /**
     * Fino a {@code max} luoghi da visitare scelti tra {@code candidates}, nell'ordine consigliato.
     * Vuoto se il servizio è spento, non risponde, rifiuta o risponde in modo non valido.
     */
    public Optional<List<Pick>> rank(String destination, List<Candidate> candidates, int max) {
        if (client == null || candidates.isEmpty()) return Optional.empty();
        String list = candidates.stream()
                .map(c -> c.id() + " | " + c.name() + (c.description().isBlank() ? "" : " | " + c.description()))
                .collect(Collectors.joining("\n"));
        MessageCreateParams params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(MAX_TOKENS)
                .system("""
                        Sei una guida turistica esperta. Ricevi un elenco di luoghi reali vicini alla destinazione di \
                        un viaggio (id | nome | descrizione). Scegli SOLO tra questi, copiando l'id esatto: non \
                        inventare luoghi. Preferisci ciò che un turista visiterebbe davvero (monumenti, musei, siti \
                        archeologici, natura, spiagge, cantine, mercati, quartieri caratteristici). Escludi \
                        strade comuni, edifici amministrativi, stazioni, scuole, eventi storici, persone e doppioni \
                        dello stesso luogo.""")
                .addUserMessage("Destinazione: " + destination + "\n\nCandidati:\n" + list
                        + "\n\nScegli al massimo " + max + " luoghi, dal più al meno consigliato. Categorie: "
                        + String.join(", ", CATEGORIES) + ".")
                .outputConfig(OutputConfig.builder()
                        // Compito semplice: poco ragionamento, meno token in uscita.
                        .effort(OutputConfig.Effort.LOW)
                        .format(JsonOutputFormat.builder().schema(schema()).build())
                        .build())
                .build();
        try {
            Message response = client.messages().create(params);
            if (response.stopReason().map(r -> r.equals(StopReason.REFUSAL)).orElse(false)) {
                log.warn("Suggerimenti: richiesta rifiutata dal modello per '{}'", destination);
                return Optional.empty();
            }
            String text = response.content().stream()
                    .flatMap(b -> b.text().stream())
                    .map(t -> t.text())
                    .collect(Collectors.joining());
            log.info("Suggerimenti per '{}': {} token in ingresso, {} in uscita", destination,
                    response.usage().inputTokens(), response.usage().outputTokens());
            return Optional.of(parse(text, candidates, max));
        } catch (AnthropicException | IllegalStateException e) {
            log.warn("Suggerimenti: scelta con Claude non riuscita per '{}': {}", destination, e.getMessage());
            return Optional.empty();
        }
    }

    /** Solo id dei candidati, senza doppioni, categorie note (altrimenti "other"). */
    List<Pick> parse(String text, List<Candidate> candidates, int max) {
        Set<String> known = candidates.stream().map(Candidate::id).collect(Collectors.toSet());
        JsonNode places;
        try {
            places = mapper.readTree(text).path("places");
        } catch (Exception e) {
            throw new IllegalStateException("risposta non in JSON");
        }
        if (!places.isArray()) throw new IllegalStateException("risposta senza 'places'");
        Set<String> seen = new LinkedHashSet<>();
        List<Pick> picks = new ArrayList<>();
        for (JsonNode p : places) {
            String id = p.path("id").asText("").trim();
            if (!known.contains(id) || !seen.add(id)) continue;
            String category = p.path("category").asText("");
            picks.add(new Pick(id, CATEGORIES.contains(category) ? category : "other"));
            if (picks.size() >= max) break;
        }
        return picks;
    }

    private static JsonOutputFormat.Schema schema() {
        Map<String, Object> pick = Map.of(
                "type", "object",
                "properties", Map.of(
                        "id", Map.of("type", "string"),
                        "category", Map.of("type", "string", "enum", CATEGORIES)),
                "required", List.of("id", "category"),
                "additionalProperties", false);
        return JsonOutputFormat.Schema.builder()
                .putAdditionalProperty("type", JsonValue.from("object"))
                .putAdditionalProperty("properties", JsonValue.from(Map.of("places", Map.of("type", "array", "items", pick))))
                .putAdditionalProperty("required", JsonValue.from(List.of("places")))
                .putAdditionalProperty("additionalProperties", JsonValue.from(false))
                .build();
    }
}
