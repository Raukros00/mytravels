package com.example.tripplanner.proposal.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

/** Opzione in gara in una proposta (#201): una meta ({@code destination}) o un intervallo di date ({@code dates}). */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "trip_proposal_options")
public class ProposalOption {

    public static final String DESTINATION = "destination";
    public static final String DATES = "dates";
    public static final List<String> KINDS = List.of(DESTINATION, DATES);

    @Id
    private String id;

    @Column(name = "trip_id", nullable = false)
    private String tripId;

    @Column(nullable = false, length = 16)
    private String kind;

    @Column(nullable = false)
    private int position;

    // Meta (kind = destination)
    private String destination;
    private String country;
    @Column(name = "country_code", length = 2) private String countryCode;
    @Column(name = "destination_place_id") private String destinationPlaceId;
    @Column(name = "destination_intl_name") private String destinationIntlName;
    @Column(name = "destination_lat") private Double destinationLat;
    @Column(name = "destination_lng") private Double destinationLng;
    @Column(name = "cover_url", columnDefinition = "text") private String coverUrl;
    @Column(name = "cover_credit_name") private String coverCreditName;
    @Column(name = "cover_credit_url", columnDefinition = "text") private String coverCreditUrl;

    // Date (kind = dates), yyyy-MM-dd
    @Column(name = "start_date", length = 10) private String startDate;
    @Column(name = "end_date", length = 10) private String endDate;
}
