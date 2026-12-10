package founder

import (
	"context"
	"database/sql"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

const analyticsDDL = `
CREATE TABLE analytics_generation_metadata (schema_version INTEGER NOT NULL, registry_version TEXT NOT NULL);
CREATE TABLE analytics_event_facts (
   event_id INTEGER NOT NULL, org_id INTEGER NOT NULL, code TEXT NOT NULL,
   status TEXT NOT NULL, reason TEXT NOT NULL, value REAL, numerator REAL, denominator REAL,
   PRIMARY KEY(org_id,event_id,code)
) WITHOUT ROWID;
CREATE TABLE analytics_report_coverage (
   event_id INTEGER NOT NULL, org_id INTEGER NOT NULL, profile TEXT NOT NULL,
   status TEXT NOT NULL, schema_version INTEGER, metric_count INTEGER,
   PRIMARY KEY(org_id,event_id,profile)
) WITHOUT ROWID;`

type metricValue struct {
	Status      string   `json:"status"`
	Reason      string   `json:"reason,omitempty"`
	Value       *float64 `json:"value"`
	Numerator   *float64 `json:"numerator,omitempty"`
	Denominator *float64 `json:"denominator,omitempty"`
}

type reportCoverageValue struct {
	Profile     string `json:"profile"`
	Status      string `json:"status"`
	Version     *int   `json:"schema_version,omitempty"`
	MetricCount *int   `json:"publishable_metrics"`
}

func (p mobileProjection) materializeAnalytics(ctx context.Context) error {
	if _, err := p.dest.ExecContext(ctx, analyticsDDL); err != nil {
		return err
	}
	if _, err := p.dest.ExecContext(ctx, "INSERT INTO analytics_generation_metadata VALUES (?,?)",
		snapshot.AnalyticsVersion, registryVersion); err != nil {
		return err
	}
	facts, err := p.dest.PrepareContext(ctx, "INSERT INTO analytics_event_facts VALUES (?,?,?,?,?,?,?,?)")
	if err != nil {
		return err
	}
	defer facts.Close()
	reports, err := p.dest.PrepareContext(ctx, "INSERT INTO analytics_report_coverage VALUES (?,?,?,?,?,?)")
	if err != nil {
		return err
	}
	defer reports.Close()
	concluded := "NULL"
	if p.source.has("events", "is_concluded") {
		concluded = "is_concluded"
	}
	events, err := p.dest.QueryContext(ctx, "SELECT id,organization_id,"+concluded+" FROM events")
	if err != nil {
		return err
	}
	defer events.Close()
	for events.Next() {
		var scope Scope
		var finished sql.NullBool
		if err := events.Scan(&scope.EventID, &scope.OrgID, &finished); err != nil {
			return err
		}
		if finished.Valid && finished.Bool {
			qr, err := p.source.calculateQR(ctx, scope)
			if err != nil {
				return err
			}
			measuredSession, err := p.source.calculateMeasuredSessionDuration(ctx, scope)
			if err != nil {
				return err
			}
			for _, def := range metricRegistry {
				v, err := p.source.calculateMetric(ctx, scope, def.Code, qr, measuredSession)
				if err != nil {
					return err
				}
				if _, err := facts.ExecContext(ctx, scope.EventID, scope.OrgID, def.Code, v.Status, v.Reason,
					v.Value, v.Numerator, v.Denominator); err != nil {
					return err
				}
			}
		}
		if err := p.indexReportCoverage(ctx, reports, scope); err != nil {
			return err
		}
	}
	return events.Err()
}

func (s *Store) calculateMetric(ctx context.Context, scope Scope, code string, qr, measuredSession metricValue) (metricValue, error) {
	switch code {
	case concludedCode:
		return numericMetric(1), nil
	case ballotsCode:
		n, err := s.voteCount(ctx, scope)
		if n.Value == nil {
			return metricValue{Status: n.Status, Reason: "ballots_" + n.Status}, err
		}
		return numericMetric(float64(*n.Value)), err
	case qrCode:
		return qr, nil
	case qrOpeningsCode, qrArrivalsCode:
		if qr.Value == nil {
			return qr, nil
		}
		if code == qrOpeningsCode {
			return numericMetric(*qr.Denominator), nil
		}
		return numericMetric(*qr.Numerator), nil
	case uniqueVotersCode:
		return s.calculateDirectVoters(ctx, scope)
	case registrationsCode:
		return s.calculateMatchdayRegistrations(ctx, scope)
	case measuredSessionCode:
		return measuredSession, nil
	case activeHoursCode:
		if measuredSession.Numerator == nil {
			return measuredSession, nil
		}
		hours := *measuredSession.Numerator / 3600
		return metricValue{Status: measuredSession.Status, Reason: measuredSession.Reason, Value: &hours}, nil
	case gameStartsCode:
		return s.calculateObservedGameStarts(ctx, scope)
	case impressionsCode:
		return s.calculateMeasuredImpressions(ctx, scope)
	case durationCode:
		return s.calculateLegacyDuration(ctx, scope)
	}
	return metricValue{Status: "not_measurable", Reason: "unknown_metric"}, nil
}

func numericMetric(value float64) metricValue {
	return metricValue{Status: "available", Value: &value}
}

func ratioMetric(numerator, denominator, scale float64) metricValue {
	value := scale * (numerator / denominator)
	return metricValue{Status: "available", Value: &value, Numerator: &numerator, Denominator: &denominator}
}

func (s *Store) calculateQR(ctx context.Context, scope Scope) (metricValue, error) {
	if !s.has("matchday_qr_arrivals", "organization_id", "event_id", "landed_at") {
		return metricValue{Status: "missing", Reason: "source_columns_missing"}, nil
	}
	// Matchday loadMatchdayQRArrivals and the managed branch of calculateMatchdayMarketing.
	var opens, landings int64
	if err := s.db.QueryRowContext(ctx, `SELECT count(*),count(landed_at) FROM matchday_qr_arrivals
		WHERE organization_id=? AND event_id=?`, scope.OrgID, scope.EventID).Scan(&opens, &landings); err != nil {
		return metricValue{}, err
	}
	if opens == 0 {
		return metricValue{Status: "missing", Reason: "no_managed_qr_observations"}, nil
	}
	if landings < minCohort || opens-landings < minCohort {
		return metricValue{Status: "suppressed", Reason: "small_population_or_complement"}, nil
	}
	return ratioMetric(float64(landings), float64(opens), 100), nil
}

func (s *Store) calculateLegacyDuration(ctx context.Context, scope Scope) (metricValue, error) {
	if !s.has("page_engagements", "event_id", "device_id", "duration_seconds") {
		return metricValue{Status: "missing", Reason: "source_columns_missing"}, nil
	}
	// Matchday loadMatchdayPageEngagement sums counts and seconds across devices.
	// The distinct browser count is used only for release and never persisted.
	var observations, browsers int64
	var seconds float64
	if err := s.db.QueryRowContext(ctx, `SELECT count(*),coalesce(sum(p.duration_seconds),0),
		count(DISTINCT CASE WHEN p.device_id<>'' THEN p.device_id END)
		FROM page_engagements p JOIN events e ON e.id=p.event_id
		WHERE e.organization_id=? AND e.id=? AND p.duration_seconds>0`, scope.OrgID, scope.EventID).
		Scan(&observations, &seconds, &browsers); err != nil {
		return metricValue{}, err
	}
	if observations == 0 {
		return metricValue{Status: "missing", Reason: "no_legacy_duration_observations"}, nil
	}
	if browsers < minCohort {
		return metricValue{Status: "suppressed", Reason: "small_browser_cohort"}, nil
	}
	result := ratioMetric(seconds, float64(observations), 1)
	result.Status, result.Reason = "partial", "legacy_observations_only"
	return result, nil
}

func (p mobileProjection) indexReportCoverage(ctx context.Context, insert *sql.Stmt, scope Scope) error {
	keys := append([]string{"latest"}, profiles...)
	results := make(map[string]reportCoverageValue, len(keys))
	missing := "missing"
	if !p.source.has("engagement_report_snapshots", "event_id", "approved_at", "id", "payload") {
		missing = "source_missing"
	} else if err := p.collectReportCoverage(ctx, scope, keys, results); err != nil {
		return err
	}
	for _, profile := range keys {
		r, ok := results[profile]
		if !ok {
			r = reportCoverageValue{Status: missing}
		}
		if _, err := insert.ExecContext(ctx, scope.EventID, scope.OrgID, profile, r.Status, r.Version, r.MetricCount); err != nil {
			return err
		}
	}
	return nil
}

func (p mobileProjection) collectReportCoverage(ctx context.Context, scope Scope, keys []string, out map[string]reportCoverageValue) error {
	rows, err := queryReportRevisions(ctx, p.dest, scope, p.source.matchFilter())
	if err != nil {
		return err
	}
	defer rows.Close()
	for i := 0; len(out) < len(keys) && rows.Next(); i++ {
		var at, raw sql.NullString
		if err := rows.Scan(&at, &raw); err != nil {
			return err
		}
		stored, profile, err := decodeReportRevision(scope.EventID, raw)
		if i >= maxReportVersions || err != nil {
			for _, key := range keys {
				if _, found := out[key]; !found {
					out[key] = reportCoverageValue{Status: "unsupported_revision"}
				}
			}
			break
		}
		if stored.SponsorID != 0 {
			continue
		}
		result := reportCoverageValue{Status: "incompatible"}
		if stored.Version > 0 && stored.Version <= 99 {
			result.Version = &stored.Version
		}
		if projected, err := selectApprovedReport(at, profile, stored); err == nil {
			count := 0
			for _, metric := range projected.Metrics {
				if metric.Status == "available" {
					count++
				}
			}
			result.Status, result.MetricCount = "available", &count
		}
		for _, key := range keys {
			if _, found := out[key]; !found && (key == "latest" || key == profile) {
				out[key] = result
			}
		}
	}
	return rows.Err()
}
