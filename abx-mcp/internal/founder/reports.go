package founder

import (
	"context"
	"database/sql"
	"encoding/json"
	"math"
	"slices"
	"time"
)

const (
	maxReportBytes    = 2 * 1024 * 1024
	maxReportVersions = 200
)

var profiles = []string{"executive", "marketing", "sponsor", "analytics"}

// Counts are allowed for metrics with a distinct observed subject. For ratios,
// both populations must be published under the same rule and have sufficient
// numerator and complement sizes. Event counts such as clicks, impressions,
// rounds and responses do not prove an independent-subject count.
var reportUnits = map[string]string{
	"visitors":                         "count",
	"new_profiles":                     "count",
	"sponsor_reach":                    "count",
	"active_participation":             "percent",
	"mvp_participation":                "percent",
	"game_participation":               "percent",
	"multi_experience":                 "percent",
	"registration_conversion":          "percent",
	"event_retention":                  "percent",
	"redemption_conversion":            "percent",
	"sponsor_ctr":                      "percent",
	"sponsored_participation":          "percent",
	"feedback_response":                "percent",
	"audience_registration_conversion": "percent",
}

type storedReport struct {
	Version int `json:"schema_version"`
	Event   struct {
		ID int64 `json:"id"`
	} `json:"event"`
	Recipient *struct {
		ID string `json:"id"`
	} `json:"recipient"`
	SponsorID int64       `json:"sponsor_id"`
	KPIs      []storedKPI `json:"kpis"`
}

type storedKPI struct {
	ID           string   `json:"id"`
	Unit         string   `json:"unit"`
	Source       string   `json:"source"`
	Value        *float64 `json:"value"`
	Numerator    *float64 `json:"numerator"`
	Denominator  *float64 `json:"denominator"`
	Corrected    bool     `json:"corrected"`
	Availability *struct {
		Reason string `json:"reason"`
	} `json:"availability"`
}

type reportMetric struct {
	Code        string   `json:"code"`
	Unit        string   `json:"unit"`
	Status      string   `json:"status"`
	Source      string   `json:"source,omitempty"`
	Value       *float64 `json:"value"`
	Numerator   *float64 `json:"numerator,omitempty"`
	Denominator *float64 `json:"denominator,omitempty"`
}

type approvedReport struct {
	ApprovedAt    *time.Time     `json:"approved_at"`
	ReportVersion int            `json:"report_schema_version,omitempty"`
	Profile       string         `json:"profile,omitempty"`
	Metrics       []reportMetric `json:"metrics,omitempty"`
}

func (s *Store) getReportSnapshot(ctx context.Context, in reportInput) (approvedReport, Coverage, error) {
	var out approvedReport
	if (in.Profile != "" && !slices.Contains(profiles, in.Profile)) || (in.Selector != "" && in.Selector != "latest_approved") {
		return out, Coverage{}, errInvalid
	}
	if _, err := s.getEvent(ctx, in.Scope); err != nil {
		return out, Coverage{}, err
	}
	if !s.has("engagement_report_snapshots", "event_id", "approved_at", "id", "payload") {
		return out, coverage("missing", "approved_report_storage_missing"), nil
	}
	rows, err := s.reportRevisions(ctx, in.Scope)
	if err != nil {
		return out, Coverage{}, err
	}
	defer rows.Close()
	for i := 0; rows.Next(); i++ {
		if i >= maxReportVersions {
			return out, Coverage{}, errReportUnsupported
		}
		var at, raw sql.NullString
		if err := rows.Scan(&at, &raw); err != nil {
			return out, Coverage{}, err
		}
		stored, profile, err := decodeReportRevision(in.EventID, raw)
		if err != nil {
			return out, Coverage{}, err
		}
		if stored.SponsorID != 0 || (in.Profile != "" && profile != in.Profile) {
			continue
		}
		out, err = selectApprovedReport(at, profile, stored)
		if err != nil {
			return out, Coverage{}, err
		}
		return out, coverage("partial", "approved_report_kpi_allowlist"), nil
	}
	return out, coverage("missing", "no_matching_approved_report"), rows.Err()
}

func (s *Store) reportRevisions(ctx context.Context, scope Scope) (*sql.Rows, error) {
	return queryReportRevisions(ctx, s.db, scope, s.matchFilter())
}

type reportQueryer interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func queryReportRevisions(ctx context.Context, db reportQueryer, scope Scope, matchFilter string) (*sql.Rows, error) {
	return db.QueryContext(ctx, `SELECT r.approved_at,
		CASE WHEN length(CAST(r.payload AS BLOB))<=? THEN r.payload ELSE NULL END
		FROM engagement_report_snapshots r JOIN events e ON e.id=r.event_id
		WHERE e.organization_id=? AND e.id=?`+matchFilter+` ORDER BY julianday(r.approved_at) DESC,r.approved_at DESC,r.id DESC LIMIT ?`,
		maxReportBytes, scope.OrgID, scope.EventID, maxReportVersions+1)
}

func decodeReportRevision(eventID int64, raw sql.NullString) (storedReport, string, error) {
	var stored storedReport
	if !raw.Valid || json.Unmarshal([]byte(raw.String), &stored) != nil || stored.Event.ID != eventID {
		return storedReport{}, "", errReportUnsupported
	}
	profile := "original"
	if stored.Recipient != nil {
		profile = stored.Recipient.ID
	}
	return stored, profile, nil
}

func selectApprovedReport(at sql.NullString, profile string, stored storedReport) (approvedReport, error) {
	approvedAt := optionalTime(at)
	if approvedAt == nil || (profile != "original" && !slices.Contains(profiles, profile)) ||
		(stored.Version != 1 && stored.Version != 3) {
		return approvedReport{}, errReportUnsupported
	}
	return projectReport(approvedAt, profile, stored), nil
}

func projectReport(at *time.Time, profile string, stored storedReport) approvedReport {
	out := approvedReport{ApprovedAt: at, Profile: profile, ReportVersion: stored.Version, Metrics: make([]reportMetric, 0, len(reportUnits))}
	seen := make(map[string]bool)
	for _, k := range stored.KPIs {
		unit, allowed := reportUnits[k.ID]
		if !allowed || k.Unit != unit || seen[k.ID] {
			continue
		}
		seen[k.ID] = true
		out.Metrics = append(out.Metrics, projectMetric(k))
	}
	return out
}

func projectMetric(k storedKPI) reportMetric {
	out := reportMetric{Code: k.ID, Unit: k.Unit, Status: "missing"}
	switch k.Source {
	case "new_tracking", "mixed", "operational":
		out.Source = k.Source
	case "manual", "manual_verified", "manual_estimated":
		out.Source = "manual"
	}
	if k.Availability != nil {
		switch k.Availability.Reason {
		case "", "available":
		case "not_applicable", "feature_unavailable", "zero_denominator":
			out.Status = "not_applicable"
			return out
		case "incompatible_population":
			out.Status = "not_measurable"
			return out
		default:
			return out
		}
	}
	if k.Value == nil {
		return out
	}
	out.Status = "suppressed"
	if k.Corrected || out.Source == "" || out.Source == "manual" {
		return out
	}
	if k.Unit == "count" {
		if !wholeCount(k.Value) || *k.Value < minCohort {
			return out
		}
	} else {
		if !wholeCount(k.Numerator) || !wholeCount(k.Denominator) || *k.Numerator < minCohort || *k.Denominator-*k.Numerator < minCohort ||
			*k.Value < 0 || *k.Value > 100 || math.Abs(*k.Value-100*(*k.Numerator / *k.Denominator)) > 0.051 {
			return out
		}
		out.Numerator, out.Denominator = k.Numerator, k.Denominator
	}
	out.Value, out.Status = k.Value, "available"
	return out
}

func wholeCount(n *float64) bool { return n != nil && *n >= 0 && *n == math.Trunc(*n) && *n < 1<<53 }
