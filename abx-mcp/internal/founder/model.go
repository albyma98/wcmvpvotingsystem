package founder

import (
	"errors"
	"time"
)

const schemaVersion = 1
const metricVersion = "abx-founder-1"
const minCohort = 10

var errInvalid = errors.New("invalid_input")
var errNotFound = errors.New("not_found")
var errReportUnsupported = errors.New("report_unsupported")

type Scope struct {
	OrgID   int64 `json:"org_id,omitempty"`
	EventID int64 `json:"event_id,omitempty"`
}

type Coverage struct {
	Status  string   `json:"status"`
	Reasons []string `json:"reasons,omitempty"`
}

type envelope struct {
	SchemaVersion           int        `json:"schema_version"`
	SQLiteSchemaVersion     int        `json:"sqlite_schema_version"`
	MetricDefinitionVersion string     `json:"metric_definition_version"`
	SnapshotProfile         string     `json:"snapshot_profile"`
	SnapshotGenerationID    string     `json:"snapshot_generation_id"`
	AnalyticsSchemaVersion  *int       `json:"analytics_schema_version,omitempty"`
	AnalyticsMetricVersion  string     `json:"analytics_metric_definition_version,omitempty"`
	AcquiredFrom            *time.Time `json:"acquired_from,omitempty"`
	AcquiredThrough         *time.Time `json:"acquired_through,omitempty"`
	DataSource              string     `json:"data_source"`
	Sources                 []string   `json:"sources"`
	ReadAt                  time.Time  `json:"read_at"`
	DataAsOf                *time.Time `json:"data_as_of"`
	CapturedFrom            time.Time  `json:"captured_from"`
	CapturedThrough         time.Time  `json:"captured_through"`
	Scope                   Scope      `json:"scope"`
	Coverage                Coverage   `json:"coverage"`
	Data                    any        `json:"data,omitempty"`
	Error                   string     `json:"error,omitempty"`
}

type organization struct {
	ID            int64  `json:"org_id"`
	Name          string `json:"name,omitempty"`
	Slug          string `json:"slug,omitempty"`
	Sport         string `json:"sport,omitempty"`
	Active        *bool  `json:"active"`
	BarEnabled    *bool  `json:"bar_enabled"`
	ArenaAssigned *bool  `json:"arena_assigned"`
}

type team struct {
	ID   int64  `json:"team_id"`
	Name string `json:"name,omitempty"`
}

type event struct {
	ID          int64      `json:"event_id"`
	OrgID       int64      `json:"org_id"`
	Start       *time.Time `json:"start_datetime"`
	HomeTeam    *team      `json:"home_team"`
	AwayTeam    *team      `json:"away_team"`
	Active      *bool      `json:"is_active"`
	Concluded   *bool      `json:"is_concluded"`
	VotesClosed *bool      `json:"votes_closed"`
	Status      string     `json:"status"`
}

type count struct {
	Value  *int64 `json:"value"`
	Status string `json:"status"`
}

func knownCount(value int64) count { return count{Value: &value, Status: "available"} }

func ballotCount(value int64) count {
	if value > 0 && value < minCohort {
		return count{Status: "suppressed"}
	}
	return knownCount(value)
}

type Page struct {
	Limit  *int   `json:"limit,omitempty"`
	Cursor string `json:"cursor,omitempty"`
}

type pageResult[T any] struct {
	Items      []T    `json:"items"`
	NextCursor string `json:"next_cursor,omitempty"`
}

type Period struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type organizationInput struct {
	Active *bool  `json:"active,omitempty"`
	Sport  string `json:"sport,omitempty"`
	Page   Page   `json:"page,omitempty"`
}

type eventsInput struct {
	OrgID  int64  `json:"org_id"`
	Period Period `json:"periodo"`
	Status string `json:"status,omitempty"`
	Page   Page   `json:"page,omitempty"`
}

type overviewInput struct {
	OrgID  int64   `json:"org_id"`
	Period *Period `json:"periodo,omitempty"`
}

type votingInput struct {
	Scope
	GroupBy string `json:"group_by,omitempty"`
}

type reportInput struct {
	Scope
	Profile  string `json:"profile,omitempty"`
	Selector string `json:"selector,omitempty"`
}
