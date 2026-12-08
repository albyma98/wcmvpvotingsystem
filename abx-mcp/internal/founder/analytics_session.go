package founder

import (
	"context"
	"database/sql"
	"encoding/json"
	"math"
	"sort"
	"strings"
	"time"
)

type activeSessionKey struct{ browser, session string }
type activeSpan struct{ start, end time.Time }

func (s *Store) calculateMeasuredSessionDuration(ctx context.Context, scope Scope) (metricValue, error) {
	if !s.has("engagement_report_signals", "event_id", "name", "device_key", "session_id", "occurred_at", "metadata") {
		return metricValue{Status: "missing", Reason: "source_columns_missing"}, nil
	}
	rows, err := s.db.QueryContext(ctx, `SELECT coalesce(device_key,''),session_id,coalesce(occurred_at,''),
		CASE WHEN length(CAST(metadata AS BLOB))<=? THEN metadata END
		FROM engagement_report_signals WHERE event_id=? AND name='active_time' AND session_id<>'' LIMIT ?`,
		maxSignalMetaBytes, scope.EventID, maxMetricSignals+1)
	if err != nil {
		return metricValue{}, err
	}
	defer rows.Close()
	sessions := make(map[activeSessionKey][]activeSpan)
	browsers := make(map[string]bool)
	for n := 0; rows.Next(); n++ {
		if n >= maxMetricSignals {
			return metricValue{Status: "unavailable", Reason: "signal_budget_exceeded"}, nil
		}
		var key activeSessionKey
		var occurred string
		var raw sql.NullString
		if err := rows.Scan(&key.browser, &key.session, &occurred, &raw); err != nil {
			return metricValue{}, err
		}
		if !raw.Valid {
			return metricValue{Status: "unavailable", Reason: "signal_metadata_unavailable_or_oversized"}, nil
		}
		var metadata map[string]any
		_ = json.Unmarshal([]byte(raw.String), &metadata) // Mirrors the Matchday telemetry loader.
		span, ok := matchdayActiveSpan(metadata, occurred)
		if !ok {
			continue
		}
		sessions[key] = append(sessions[key], span)
		if key.browser != "" {
			browsers[key.browser] = true
		}
	}
	if err := rows.Err(); err != nil {
		return metricValue{}, err
	}
	if len(sessions) == 0 {
		return metricValue{Status: "not_measurable", Reason: "no_measured_active_intervals"}, nil
	}
	if len(browsers) < minCohort {
		return metricValue{Status: "suppressed", Reason: "small_browser_cohort"}, nil
	}
	var duration time.Duration
	for _, spans := range sessions {
		duration += mergedActiveDuration(spans)
	}
	result := ratioMetric(duration.Seconds(), float64(len(sessions)), 1)
	result.Status, result.Reason = "partial", "measured_active_sessions_only"
	return result, nil
}

// Matchday calculateMatchdayDuration uses at most 15 seconds ending at the reported timestamp
// per valid signal and merges overlapping intervals within one session key.
func matchdayActiveSpan(meta map[string]any, occurred string) (activeSpan, bool) {
	seconds, _ := meta["seconds"].(float64)
	seconds = math.Min(15, seconds)
	if seconds <= 0 || math.IsNaN(seconds) {
		return activeSpan{}, false
	}
	end := matchdaySignalTime(signalText(meta, "ended_at"))
	if end.IsZero() {
		end = matchdaySignalTime(occurred)
	}
	if end.IsZero() {
		return activeSpan{}, false
	}
	start := matchdaySignalTime(signalText(meta, "started_at"))
	limit := end.Add(-time.Duration(seconds * float64(time.Second)))
	if start.IsZero() || start.Before(limit) {
		start = limit
	}
	return activeSpan{start, end}, start.Before(end)
}

func matchdaySignalTime(value string) time.Time {
	for _, layout := range []string{time.RFC3339Nano, "2006-01-02 15:04:05"} {
		if parsed, err := time.Parse(layout, strings.TrimSpace(value)); err == nil {
			return parsed
		}
	}
	return time.Time{}
}

func mergedActiveDuration(spans []activeSpan) time.Duration {
	sort.Slice(spans, func(i, j int) bool { return spans[i].start.Before(spans[j].start) })
	merged := spans[0]
	var total time.Duration
	for _, span := range spans[1:] {
		if span.start.After(merged.end) {
			total += merged.end.Sub(merged.start)
			merged = span
		} else if span.end.After(merged.end) {
			merged.end = span.end
		}
	}
	return total + merged.end.Sub(merged.start)
}
