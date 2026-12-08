package founder

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

type matchdayInput struct {
	Scope
	Sections []string `json:"sections,omitempty"`
	Codes    []string `json:"metric_codes,omitempty"`
	Compare  string   `json:"compare,omitempty"`
}

type seriesInput struct {
	OrgID      int64    `json:"org_id"`
	Period     Period   `json:"periodo"`
	Codes      []string `json:"metric_codes,omitempty"`
	Grain      string   `json:"grain"`
	EventScope string   `json:"event_scope,omitempty"`
	Page       Page     `json:"page,omitempty"`
}

type reportCoverageInput struct {
	OrgID    int64    `json:"org_id"`
	Period   Period   `json:"periodo"`
	Profiles []string `json:"profiles,omitempty"`
	Page     Page     `json:"page,omitempty"`
}

type metricResult struct {
	Code string `json:"code"`
	metricValue
}

type comparison struct {
	EventID int64              `json:"event_id"`
	Status  string             `json:"status"`
	Metrics []metricComparison `json:"metrics,omitempty"`
}

type metricComparison struct {
	Code     string   `json:"code"`
	Status   string   `json:"status"`
	Previous *float64 `json:"previous_value,omitempty"`
	Delta    *float64 `json:"delta,omitempty"`
}

type matchdayResult struct {
	Basis       string             `json:"basis"`
	Definitions []metricDefinition `json:"definitions"`
	Metrics     []metricResult     `json:"metrics"`
	Comparison  *comparison        `json:"comparison,omitempty"`
}

type reportCoverageEvent struct {
	EventID   int64                 `json:"event_id"`
	Start     *time.Time            `json:"start_datetime"`
	Reports   []reportCoverageValue `json:"reports"`
	Analytics *analyticsCoverage    `json:"analytics_coverage,omitempty"`
}

type analyticsCoverage struct {
	Published   int `json:"published"`
	Suppressed  int `json:"suppressed"`
	Unavailable int `json:"unavailable"`
}

type reportCoverageResult struct {
	Basis          string                `json:"basis"`
	EligibleEvents *int64                `json:"eligible_events"`
	Events         []reportCoverageEvent `json:"events"`
	NextCursor     string                `json:"next_cursor,omitempty"`
}

type seriesMetric struct {
	metricResult
	Observed   int `json:"observed_events"`
	Excluded   int `json:"excluded_events"`
	Suppressed int `json:"suppressed_events"`
}

type seriesBucket struct {
	Bucket   string         `json:"bucket"`
	EventID  int64          `json:"event_id,omitempty"`
	Eligible int            `json:"eligible_events"`
	Metrics  []seriesMetric `json:"metrics"`
}

type seriesResult struct {
	Basis         string             `json:"basis"`
	Period        Period             `json:"periodo"`
	Grain         string             `json:"grain"`
	Definitions   []metricDefinition `json:"definitions"`
	Buckets       []seriesBucket     `json:"buckets"`
	NextCursor    string             `json:"next_cursor,omitempty"`
	Comparability string             `json:"comparability"`
}

func (s *Store) selectMetrics(sections, codes []string) ([]metricDefinition, error) {
	var def []metricDefinition
	for _, metric := range metricRegistry {
		if len(codes) == 0 && !metric.inRegistry(s.analyticsRegistry) {
			continue
		}
		if (len(sections) == 0 || slices.Contains(sections, metric.Namespace)) &&
			(len(codes) == 0 || slices.Contains(codes, metric.Code)) {
			def = append(def, metric)
		}
	}
	if len(def) == 0 {
		return nil, errInvalid
	}
	return def, nil
}

func (s *Store) hasAnalytics() bool {
	return s.manifest.AnalyticsSchema == snapshot.AnalyticsVersion
}

func (s *Store) getMatchdayKPIs(ctx context.Context, in matchdayInput) (matchdayResult, Coverage, error) {
	var out matchdayResult
	e, err := s.getEvent(ctx, in.Scope)
	if err != nil {
		return out, Coverage{}, err
	}
	if !s.hasAnalytics() {
		return out, coverage("unavailable", "analytics_snapshot_required"), nil
	}
	definitions, err := s.selectMetrics(in.Sections, in.Codes)
	if err != nil {
		return out, Coverage{}, err
	}
	out = matchdayResult{Basis: "recalculated_offline", Definitions: definitions}
	if e.Concluded == nil {
		return out, coverage("missing", "event_closure_unknown"), nil
	}
	if !*e.Concluded {
		return out, coverage("not_applicable", "event_not_concluded"), nil
	}
	items, err := s.matchdayFacts(ctx, in.Scope, definitions)
	if err != nil {
		return out, Coverage{}, err
	}
	out.Metrics = items
	if in.Compare == "previous" {
		out.Comparison, err = s.previousMetrics(ctx, e, definitions, items)
	}
	for _, item := range items {
		if item.Status != "available" {
			return out, coverage("partial", "some_metrics_not_fully_available"), err
		}
	}
	return out, available(), err
}

func (s *Store) matchdayFacts(ctx context.Context, scope Scope, definitions []metricDefinition) ([]metricResult, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT code,status,reason,value,numerator,denominator
		FROM analytics_event_facts WHERE org_id=? AND event_id=?`, scope.OrgID, scope.EventID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	facts := make(map[string]metricValue)
	for rows.Next() {
		var code string
		var value metricValue
		if err := rows.Scan(&code, &value.Status, &value.Reason, &value.Value, &value.Numerator, &value.Denominator); err != nil {
			return nil, err
		}
		facts[code] = value
	}
	out := make([]metricResult, 0, len(definitions))
	for _, def := range definitions {
		v, ok := facts[def.Code]
		if !ok || !def.inRegistry(s.analyticsRegistry) {
			v = s.unrecordedMetric(def)
		}
		out = append(out, metricResult{Code: def.Code, metricValue: v})
	}
	return out, rows.Err()
}

func (s *Store) unrecordedMetric(def metricDefinition) metricValue {
	if !def.inRegistry(s.analyticsRegistry) {
		return metricValue{Status: "unavailable", Reason: "metric_requires_newer_registry"}
	}
	return metricValue{Status: "missing", Reason: "fact_missing"}
}

func (s *Store) previousMetrics(ctx context.Context, event event, defs []metricDefinition, current []metricResult) (*comparison, error) {
	out := &comparison{Status: "missing"}
	if event.Start == nil || !s.has("events", "start_datetime") {
		return out, nil
	}
	local := event.Start.In(s.rome)
	season := time.Date(local.Year(), time.July, 1, 0, 0, 0, 0, s.rome)
	if local.Before(season) {
		season = season.AddDate(-1, 0, 0)
	}
	err := s.db.QueryRowContext(ctx, `SELECT e.id FROM events e WHERE e.organization_id=? AND e.is_concluded=1`+
		s.matchFilter()+` AND julianday(e.start_datetime)>=julianday(?) AND julianday(e.start_datetime)<julianday(?)
		ORDER BY julianday(e.start_datetime) DESC,e.id DESC LIMIT 1`, event.OrgID, dateArg(season), dateArg(*event.Start)).Scan(&out.EventID)
	if errors.Is(err, sql.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return nil, err
	}
	previous, err := s.matchdayFacts(ctx, Scope{OrgID: event.OrgID, EventID: out.EventID}, defs)
	if err != nil {
		return nil, err
	}
	out.Status = "comparable"
	for i, value := range current {
		result := metricComparison{Code: value.Code, Status: "not_comparable"}
		if value.Value != nil && previous[i].Value != nil && value.Status == previous[i].Status {
			delta := *value.Value - *previous[i].Value
			result.Status, result.Previous, result.Delta = "comparable", previous[i].Value, &delta
		} else {
			out.Status = "partial"
		}
		out.Metrics = append(out.Metrics, result)
	}
	return out, nil
}

func (s *Store) getReportCoverage(ctx context.Context, in reportCoverageInput) (reportCoverageResult, Coverage, error) {
	var out reportCoverageResult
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
	if !s.has("events", "start_datetime") {
		return out, coverage("missing", "event_dates_missing"), nil
	}
	out.Basis = "approved_reports_index"
	out.Events = []reportCoverageEvent{}
	filter := ` FROM events e WHERE e.organization_id=?` + s.matchFilter() +
		` AND julianday(e.start_datetime)>=julianday(?) AND julianday(e.start_datetime)<julianday(?)`
	args := []any{in.OrgID, dateArg(from), dateArg(to)}
	if err := s.db.QueryRowContext(ctx, "SELECT count(1)"+filter, args...).Scan(&out.EligibleEvents); err != nil {
		return out, Coverage{}, err
	}
	inProfiles := in.Profiles
	if len(inProfiles) == 0 {
		inProfiles = append([]string{"latest"}, profiles...)
	}
	limit, offset, binding, err := s.pageBounds(in.Page, sortKey("report_coverage", s.generation, in.OrgID, in.Period, inProfiles))
	if err != nil {
		return out, Coverage{}, err
	}
	rows, err := s.db.QueryContext(ctx, `SELECT e.id,e.start_datetime`+filter+
		` ORDER BY julianday(e.start_datetime) DESC,e.id DESC LIMIT ? OFFSET ?`, append(args, limit+1, offset)...)
	if err != nil {
		return out, Coverage{}, err
	}
	for rows.Next() {
		var e reportCoverageEvent
		var at sql.NullString
		if err := rows.Scan(&e.EventID, &at); err != nil {
			rows.Close()
			return out, Coverage{}, err
		}
		e.Start = optionalTime(at)
		out.Events = append(out.Events, e)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return out, Coverage{}, err
	}
	page := finishPage(out.Events, limit, offset, binding)
	out.Events, out.NextCursor = page.Items, page.NextCursor
	err = s.readReportCoverage(ctx, in.OrgID, inProfiles, out.Events)
	if err != nil {
		return out, Coverage{}, err
	}
	if err := s.readEventAnalyticsCoverage(ctx, in.OrgID, out.Events); err != nil {
		return out, Coverage{}, err
	}
	for _, event := range out.Events {
		if len(event.Reports) != len(inProfiles) {
			return out, coverage("partial", "report_index_rows_missing"), err
		}
		for _, report := range event.Reports {
			if report.Status == "source_missing" || report.Status == "incompatible" || report.Status == "unsupported_revision" {
				return out, coverage("partial", "some_report_sources_or_revisions_unavailable"), err
			}
		}
	}
	return out, available(), err
}

func (s *Store) readEventAnalyticsCoverage(ctx context.Context, org int64, events []reportCoverageEvent) error {
	selected := make([]seriesEvent, len(events))
	for i, event := range events {
		selected[i].ID = event.EventID
	}
	facts, err := s.seriesFacts(ctx, org, selected)
	if err != nil {
		return err
	}
	for i, event := range events {
		byMetric := facts[event.EventID]
		if len(byMetric) == 0 {
			continue // No concluded-event facts for this entry.
		}
		entry := &analyticsCoverage{}
		for _, def := range metricRegistry {
			if !def.inRegistry(s.analyticsRegistry) {
				continue
			}
			v := byMetric[def.Code]
			switch {
			case v.Status == "suppressed":
				entry.Suppressed++
			case v.Value != nil:
				entry.Published++
			default:
				entry.Unavailable++
			}
		}
		events[i].Analytics = entry
	}
	return nil
}

func (s *Store) readReportCoverage(ctx context.Context, org int64, requested []string, events []reportCoverageEvent) error {
	if len(events) == 0 {
		return nil
	}
	args := []any{org}
	index := make(map[int64]int, len(events))
	for i, e := range events {
		args = append(args, e.EventID)
		index[e.EventID] = i
	}
	rows, err := s.db.QueryContext(ctx, `SELECT event_id,profile,status,schema_version,metric_count
		FROM analytics_report_coverage WHERE org_id=? AND event_id IN (`+strings.Repeat("?,", len(events)-1)+`?) ORDER BY event_id,profile`, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var r reportCoverageValue
		if err := rows.Scan(&id, &r.Profile, &r.Status, &r.Version, &r.MetricCount); err != nil {
			return err
		}
		if slices.Contains(requested, r.Profile) {
			i := index[id]
			events[i].Reports = append(events[i].Reports, r)
		}
	}
	return rows.Err()
}
