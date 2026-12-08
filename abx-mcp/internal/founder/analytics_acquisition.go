package founder

import (
	"context"
	"database/sql"
	"encoding/json"
	"strings"
)

func (s *Store) hasVerifiedProfiles() bool {
	return s.has("fan_profiles", "id", "organization_id", "registration_pending")
}

func (s *Store) calculateDirectVoters(ctx context.Context, scope Scope) (metricValue, error) {
	if !s.hasVerifiedProfiles() || !s.has("votes", "event_id", "user_id") {
		return metricValue{Status: "missing", Reason: "source_columns_missing"}, nil
	}
	// Matchday resolves a verified direct profile before looking at device or
	// session links. If any vote needs that fallback, this fact is unavailable.
	var ballots, attributed, voters int64
	err := s.db.QueryRowContext(ctx, `SELECT count(*),count(p.id),count(DISTINCT p.id) FROM votes v
		LEFT JOIN fan_profiles p ON p.id=v.user_id AND p.id>0 AND p.organization_id=? AND p.registration_pending=0
		WHERE v.event_id=?`, scope.OrgID, scope.EventID).Scan(&ballots, &attributed, &voters)
	if err != nil {
		return metricValue{}, err
	}
	if attributed != ballots {
		return metricValue{Status: "missing", Reason: "vote_identity_reconciliation_required"}, nil
	}
	if smallPositive(voters) || smallPositive(ballots-voters) {
		return metricValue{Status: "suppressed", Reason: "small_population_or_complement"}, nil
	}
	return numericMetric(float64(voters)), nil
}

func (s *Store) calculateMatchdayRegistrations(ctx context.Context, scope Scope) (metricValue, error) {
	if !s.hasVerifiedProfiles() || !s.has("fan_matchday_registrations", "event_id", "organization_id", "fan_id") {
		return metricValue{Status: "missing", Reason: "source_columns_missing"}, nil
	}
	// Same verified rows as loadMatchdayRegistrations. The ledger has one row
	// per fan_id; detect malformed source data rather than double counting it.
	var rows, profiles int64
	err := s.db.QueryRowContext(ctx, `SELECT count(*),count(DISTINCT r.fan_id)
		FROM fan_matchday_registrations r JOIN fan_profiles p
		ON p.id=r.fan_id AND p.organization_id=r.organization_id AND p.registration_pending=0
		WHERE r.organization_id=? AND r.event_id=?`, scope.OrgID, scope.EventID).Scan(&rows, &profiles)
	if err != nil {
		return metricValue{}, err
	}
	if rows != profiles {
		return metricValue{Status: "not_measurable", Reason: "registration_ledger_not_unique"}, nil
	}
	if rows == 0 {
		observed, err := s.hasModernEntries(ctx, scope)
		if err != nil {
			return metricValue{}, err
		}
		if !observed {
			return metricValue{Status: "missing", Reason: "registration_coverage_not_observed"}, nil
		}
	}
	if smallPositive(rows) {
		return metricValue{Status: "suppressed", Reason: "small_registration_cohort"}, nil
	}
	return numericMetric(float64(rows)), nil
}

func smallPositive(n int64) bool { return n > 0 && n < minCohort }

const (
	maxMetricSignals   = 100000
	maxSignalMetaBytes = 16 * 1024
)

// Keep in sync with Matchday's hasModernCollection and matchdayEntryChannels.
func (s *Store) hasModernEntries(ctx context.Context, scope Scope) (bool, error) {
	if !s.has("engagement_report_signals", "event_id", "name", "metadata") {
		return false, nil
	}
	rows, err := s.db.QueryContext(ctx, `SELECT CASE WHEN length(CAST(metadata AS BLOB))<=? THEN metadata END
		FROM engagement_report_signals WHERE event_id=? AND name='page_view' LIMIT ?`,
		maxSignalMetaBytes, scope.EventID, maxMetricSignals)
	if err != nil {
		return false, err
	}
	defer rows.Close()
	for rows.Next() {
		var raw sql.NullString
		if err := rows.Scan(&raw); err != nil {
			return false, err
		}
		var metadata map[string]any
		if !raw.Valid || json.Unmarshal([]byte(raw.String), &metadata) != nil {
			continue
		}
		switch signalText(metadata, "entry_channel") {
		case "led", "match_programme", "arena", "remote", "direct", "qr", "social", "email",
			"paid", "search", "campaign", "internal", "referral", "unknown":
			return true, nil
		}
	}
	return false, rows.Err()
}

func signalText(metadata map[string]any, key string) string {
	value, _ := metadata[key].(string)
	return strings.TrimSpace(value)
}
