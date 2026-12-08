package founder

import (
	"context"
	"database/sql"
	"strings"
)

const (
	maxMonthlyEvents    = 2000
	maxEventMetricCells = 100
)

type seriesEvent struct {
	ID     int64
	Bucket string
}

func (s *Store) getMetricSeries(ctx context.Context, in seriesInput) (seriesResult, Coverage, error) {
	out := seriesResult{Basis: "recalculated_offline", Period: in.Period, Grain: in.Grain,
		Comparability: "same_metric_definition_and_collection_method", Buckets: []seriesBucket{}}
	from, to, err := s.bounds(in.Period)
	if err != nil {
		return out, Coverage{}, err
	}
	if err := s.requireOrg(ctx, in.OrgID); err != nil {
		return out, Coverage{}, err
	}
	if !s.hasAnalytics() {
		return out, coverage("unavailable", "analytics_snapshot_required"), nil
	}
	defs, err := s.selectMetrics(nil, in.Codes)
	if err != nil {
		return out, Coverage{}, err
	}
	if !s.has("events", "start_datetime", "is_concluded") {
		return out, coverage("missing", "event_dates_or_closure_missing"), nil
	}
	out.Definitions = defs
	limit, offset, binding, err := s.pageBounds(in.Page, sortKey("metric_series", s.generation, in.OrgID, in.Period, in.Codes, in.Grain))
	if err != nil {
		return out, Coverage{}, err
	}
	if in.Grain == "month" {
		if in.Page.Limit != nil || in.Page.Cursor != "" {
			return out, Coverage{}, errInvalid
		}
		limit = maxMonthlyEvents
	} else if limit > 25 {
		return out, Coverage{}, errInvalid
	} else {
		limit = min(limit, maxEventMetricCells/len(defs))
	}
	rows, err := s.db.QueryContext(ctx, `SELECT e.id,e.start_datetime FROM events e
		WHERE e.organization_id=? AND e.is_concluded=1`+s.matchFilter()+
		` AND julianday(e.start_datetime)>=julianday(?) AND julianday(e.start_datetime)<julianday(?)
		ORDER BY julianday(e.start_datetime),e.id LIMIT ? OFFSET ?`,
		in.OrgID, dateArg(from), dateArg(to), limit+1, offset)
	if err != nil {
		return out, Coverage{}, err
	}
	var events []seriesEvent
	invalidDates := false
	for rows.Next() {
		var event seriesEvent
		var date sql.NullString
		if err := rows.Scan(&event.ID, &date); err != nil {
			rows.Close()
			return out, Coverage{}, err
		}
		at := optionalTime(date)
		if at == nil {
			invalidDates = true
		} else if in.Grain == "month" {
			event.Bucket = at.In(s.rome).Format("2006-01")
		} else {
			event.Bucket = dateArg(*at)
		}
		events = append(events, event)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return out, Coverage{}, err
	}
	if in.Grain == "month" && len(events) > maxMonthlyEvents {
		return out, coverage("unavailable", "monthly_event_budget_exceeded"), nil
	}
	page := finishPage(events, limit, offset, binding)
	if in.Grain == "event" {
		out.NextCursor = page.NextCursor
	}
	facts, err := s.seriesFacts(ctx, in.OrgID, page.Items)
	if err != nil {
		return out, Coverage{}, err
	}
	var groups [][]seriesEvent
	for _, event := range page.Items {
		if event.Bucket == "" {
			continue
		}
		if in.Grain == "month" && len(groups) > 0 && groups[len(groups)-1][0].Bucket == event.Bucket {
			groups[len(groups)-1] = append(groups[len(groups)-1], event)
		} else {
			groups = append(groups, []seriesEvent{event})
		}
	}
	state := available()
	if invalidDates {
		state = coverage("partial", "invalid_event_dates_excluded")
	}
	for _, group := range groups {
		bucket := seriesBucket{Bucket: group[0].Bucket, Eligible: len(group)}
		if in.Grain == "event" {
			bucket.EventID = group[0].ID
		}
		for _, def := range defs {
			var values []metricValue
			for _, event := range group {
				value, ok := facts[event.ID][def.Code]
				if !ok {
					value = s.unrecordedMetric(def)
				}
				values = append(values, value)
			}
			m := aggregateSeries(def, values, in.Grain == "month")
			if !def.inRegistry(s.analyticsRegistry) {
				m.metricValue = s.unrecordedMetric(def)
			}
			if m.Status != "available" && state.Status == "available" {
				state = coverage("partial", "some_buckets_not_fully_available")
			}
			bucket.Metrics = append(bucket.Metrics, m)
		}
		out.Buckets = append(out.Buckets, bucket)
	}
	return out, state, nil
}

func (s *Store) seriesFacts(ctx context.Context, org int64, events []seriesEvent) (map[int64]map[string]metricValue, error) {
	out := make(map[int64]map[string]metricValue, len(events))
	if len(events) == 0 {
		return out, nil
	}
	args := []any{org}
	for _, event := range events {
		args = append(args, event.ID)
	}
	rows, err := s.db.QueryContext(ctx, `SELECT event_id,code,status,reason,value,numerator,denominator
		FROM analytics_event_facts WHERE org_id=? AND event_id IN (`+strings.Repeat("?,", len(events)-1)+`?)`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var code string
		var value metricValue
		if err := rows.Scan(&id, &code, &value.Status, &value.Reason, &value.Value, &value.Numerator, &value.Denominator); err != nil {
			return nil, err
		}
		if out[id] == nil {
			out[id] = make(map[string]metricValue)
		}
		out[id][code] = value
	}
	return out, rows.Err()
}

func aggregateSeries(def metricDefinition, values []metricValue, monthly bool) seriesMetric {
	out := seriesMetric{metricResult: metricResult{Code: def.Code}}
	var total, numerator, denominator float64
	var partial, invalidComponents bool
	for _, value := range values {
		if value.Status == "suppressed" {
			out.Suppressed++
			continue
		}
		if value.Value == nil {
			out.Excluded++
			continue
		}
		out.Observed++
		partial = partial || value.Status == "partial"
		total += *value.Value
		if def.Aggregation == "weighted_ratio" {
			if value.Numerator == nil || value.Denominator == nil || *value.Denominator <= 0 ||
				*value.Numerator < 0 || (def.Unit == "percent" && *value.Numerator > *value.Denominator) {
				invalidComponents = true
			} else {
				numerator += *value.Numerator
				denominator += *value.Denominator
			}
		}
	}
	switch {
	case !monthly:
		out.metricValue = values[0]
		if out.Status == "" {
			out.metricValue = metricValue{Status: "missing", Reason: "fact_missing"}
		}
		return out
	case def.Aggregation == "event_only":
		out.metricValue = metricValue{Status: "not_aggregable", Reason: "cross_event_identity_deduplication_required"}
		return out
	case out.Suppressed > 0:
		out.metricValue = metricValue{Status: "suppressed", Reason: "contains_suppressed_event"}
		return out
	case out.Observed == 0:
		out.metricValue = metricValue{Status: "missing", Reason: "no_observed_events"}
		return out
	case def.Aggregation == "sum":
		out.metricValue = numericMetric(total)
	case def.Aggregation == "weighted_ratio" && denominator > 0 && !invalidComponents:
		scale := 1.0
		if def.Unit == "percent" {
			scale = 100
		}
		out.metricValue = ratioMetric(numerator, denominator, scale)
	default:
		out.metricValue = metricValue{Status: "not_aggregable", Reason: "incompatible_aggregation_or_denominator"}
		return out
	}
	if partial || out.Excluded > 0 {
		out.Status, out.Reason = "partial", "observed_compatible_events_only"
	}
	return out
}
