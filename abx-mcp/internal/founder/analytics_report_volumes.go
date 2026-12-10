package founder

import (
	"context"
	"database/sql"
	"encoding/json"
)

func (s *Store) calculateMeasuredImpressions(ctx context.Context, scope Scope) (metricValue, error) {
	if !s.has("sponsor_measured_exposures", "club_id", "match_id", "impression", "audience_key") {
		return metricValue{Status: "missing", Reason: "source_columns_missing"}, nil
	}
	// The Matchday ledger already deduplicates exposure rows by primary key.
	// Audience keys apply the release threshold and stay on the publisher side.
	var rows, impressions, audience int64
	err := s.db.QueryRowContext(ctx, `SELECT count(*),coalesce(sum(impression),0),
		count(DISTINCT CASE WHEN impression=1 AND audience_key<>'' THEN audience_key END)
		FROM sponsor_measured_exposures WHERE club_id=? AND match_id=?`, scope.OrgID, scope.EventID).
		Scan(&rows, &impressions, &audience)
	if err != nil {
		return metricValue{}, err
	}
	if rows == 0 {
		return metricValue{Status: "missing", Reason: "no_sponsor_measurement"}, nil
	}
	if impressions > 0 && (impressions < minCohort || audience < minCohort) {
		return metricValue{Status: "suppressed", Reason: "small_sponsor_audience"}, nil
	}
	return numericMetric(float64(impressions)), nil
}

type observedRound struct {
	game, round, browser string
	live                 bool
}

func (s *Store) calculateObservedGameStarts(ctx context.Context, scope Scope) (metricValue, error) {
	if !s.has("engagement_report_signals", "event_id", "name", "device_key", "metadata") {
		return metricValue{Status: "missing", Reason: "source_columns_missing"}, nil
	}
	rows, err := s.db.QueryContext(ctx, `SELECT coalesce(g.device_key,''),
		CASE WHEN length(CAST(g.metadata AS BLOB))<=? THEN g.metadata END
		FROM engagement_report_signals g JOIN events e ON e.id=g.event_id
		WHERE e.organization_id=? AND e.id=? AND g.name='game_started' LIMIT ?`,
		maxSignalMetaBytes, scope.OrgID, scope.EventID, maxMetricSignals+1)
	if err != nil {
		return metricValue{}, err
	}
	defer rows.Close()
	started := make(map[observedRound]struct{})
	browsers := make(map[string]struct{})
	for n := 0; rows.Next(); n++ {
		if n >= maxMetricSignals {
			return metricValue{Status: "unavailable", Reason: "signal_budget_exceeded"}, nil
		}
		var browser string
		var raw sql.NullString
		if err := rows.Scan(&browser, &raw); err != nil {
			return metricValue{}, err
		}
		if !raw.Valid {
			return metricValue{Status: "unavailable", Reason: "signal_metadata_unavailable_or_oversized"}, nil
		}
		var metadata map[string]any
		if json.Unmarshal([]byte(raw.String), &metadata) != nil {
			continue
		}
		game, round := signalText(metadata, "game_id"), signalText(metadata, "round_id")
		if browser == "" || game == "" || round == "" {
			continue
		}
		browsers[browser] = struct{}{}
		key := observedRound{game: game, round: round, browser: browser}
		if signalText(metadata, "mode") == "live" {
			key.browser, key.live = "", true
		}
		started[key] = struct{}{}
	}
	if err := rows.Err(); err != nil {
		return metricValue{}, err
	}
	if len(started) == 0 {
		return metricValue{Status: "missing", Reason: "no_observed_game_starts"}, nil
	}
	if len(started) < minCohort || len(browsers) < minCohort {
		return metricValue{Status: "suppressed", Reason: "small_game_round_or_browser_cohort"}, nil
	}
	result := numericMetric(float64(len(started)))
	result.Status, result.Reason = "partial", "observed_start_telemetry_only"
	return result, nil
}
