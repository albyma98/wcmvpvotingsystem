package founder

import (
	"context"
	"database/sql"
	"strings"
	"time"
)

func (s *Store) voteCount(ctx context.Context, scope Scope) (count, error) {
	if !s.has("votes", "event_id") {
		return count{Status: "missing"}, nil
	}
	var n int64
	// Same ballot count as database.GetEventVoteCount, with event ownership.
	err := s.db.QueryRowContext(ctx, `SELECT count(1) FROM events e JOIN votes v ON v.event_id=e.id
		WHERE e.organization_id=? AND e.id=?`+s.matchFilter(), scope.OrgID, scope.EventID).Scan(&n)
	return ballotCount(n), err
}

type votingSummary struct {
	Ballots   count        `json:"ballots"`
	Breakdown *teamResults `json:"team_breakdown,omitempty"`
}

type teamResults struct {
	Status string       `json:"status"`
	Items  []teamResult `json:"items,omitempty"`
}

type teamResult struct {
	Team    team  `json:"team"`
	Ballots int64 `json:"ballots"`
}

func (s *Store) getVotingSummary(ctx context.Context, in votingInput) (votingSummary, Coverage, error) {
	var out votingSummary
	if in.GroupBy != "" && in.GroupBy != "none" && in.GroupBy != "team" {
		return out, Coverage{}, errInvalid
	}
	e, err := s.getEvent(ctx, in.Scope)
	if err != nil {
		return out, Coverage{}, err
	}
	out.Ballots, err = s.voteCount(ctx, in.Scope)
	if err != nil {
		return out, Coverage{}, err
	}
	state := available()
	if out.Ballots.Status != "available" {
		state = coverage(out.Ballots.Status, "ballots_"+out.Ballots.Status)
	}
	if in.GroupBy != "team" {
		return out, state, nil
	}
	out.Breakdown, err = s.teamBreakdown(ctx, e, out.Ballots)
	if state.Status == "available" && out.Breakdown != nil && out.Breakdown.Status != "available" {
		state = coverage("partial", "team_breakdown_"+out.Breakdown.Status)
	}
	return out, state, err
}

func (s *Store) teamBreakdown(ctx context.Context, e event, ballots count) (*teamResults, error) {
	if !s.has("votes", "player_id") || !s.has("players", "id", "team_id") || e.HomeTeam == nil || e.AwayTeam == nil {
		return &teamResults{Status: "missing"}, nil
	}
	if ballots.Value == nil {
		return &teamResults{Status: ballots.Status}, nil
	}
	if e.HomeTeam.ID == e.AwayTeam.ID || *ballots.Value == 0 {
		return &teamResults{Status: "not_applicable"}, nil
	}
	join := ` LEFT JOIN players p ON p.id=v.player_id`
	if s.has("players", "organization_id") {
		join += ` AND p.organization_id IN (0,e.organization_id)`
	}
	var home, away int64
	err := s.db.QueryRowContext(ctx, `SELECT count(CASE WHEN p.team_id=? THEN 1 END),count(CASE WHEN p.team_id=? THEN 1 END)
		FROM events e JOIN votes v ON v.event_id=e.id`+join+` WHERE e.organization_id=? AND e.id=?`+s.matchFilter(),
		e.HomeTeam.ID, e.AwayTeam.ID, e.OrgID, e.ID).Scan(&home, &away)
	if err != nil {
		return nil, err
	}
	if home+away != *ballots.Value {
		return &teamResults{Status: "not_measurable"}, nil
	}
	if home < minCohort || away < minCohort {
		return &teamResults{Status: "suppressed"}, nil
	}
	return &teamResults{Status: "available", Items: []teamResult{{*e.HomeTeam, home}, {*e.AwayTeam, away}}}, nil
}

type overview struct {
	Period            Period    `json:"periodo"`
	Events            count     `json:"events"`
	Activated         count     `json:"activated_events"`
	Concluded         count     `json:"concluded_events"`
	WithMonitoring    count     `json:"events_with_observed_monitoring"`
	Ballots           count     `json:"ballots"`
	LastActivity      *activity `json:"last_observed_activity"`
	MonitoringSources []string  `json:"monitoring_sources"`
}

type activity struct {
	EventID int64     `json:"event_id"`
	Start   time.Time `json:"start_datetime"`
}

func (s *Store) eventEvidence(table string) string {
	if !s.has(table, "event_id") {
		return ""
	}
	scope := ""
	switch table {
	case "fan_wallet_movements":
		if !s.has(table, "organization_id") {
			return ""
		}
		scope = ` AND x.organization_id=e.organization_id`
	case "tracking_events":
		if s.has(table, "organization_id") {
			scope = ` AND x.organization_id IN (0,e.organization_id)`
		}
	}
	return `EXISTS(SELECT 1 FROM ` + table + ` x WHERE x.event_id=e.id` + scope + `)`
}

func (s *Store) getOrganizationOverview(ctx context.Context, in overviewInput) (overview, Coverage, error) {
	end := s.referenceTime().In(s.rome).AddDate(0, 0, 1)
	period := Period{From: end.AddDate(0, 0, -90).Format(time.DateOnly), To: end.Format(time.DateOnly)}
	if in.Period != nil {
		period = *in.Period
	}
	from, to, err := s.bounds(period)
	var out overview
	if err != nil {
		return out, Coverage{}, err
	}
	if err := s.requireOrg(ctx, in.OrgID); err != nil {
		return out, Coverage{}, err
	}
	missing := count{Status: "missing"}
	out = overview{Period: period, Events: missing, Activated: missing, Concluded: missing, WithMonitoring: missing, Ballots: missing, MonitoringSources: []string{}}
	if !s.has("events", "start_datetime") {
		return out, coverage("missing", "event_dates_missing"), nil
	}
	activated := []string{
		`coalesce(` + s.col("events", "e", "is_active") + `,0)=1`,
		`coalesce(` + s.col("events", "e", "is_concluded") + `,0)=1`,
	}
	// Evidence used by crmEvents, narrowed to the requested organization and period.
	for _, table := range []string{"engagement_report_signals", "votes", "event_feedback", "fan_wallet_movements"} {
		if clause := s.eventEvidence(table); clause != "" {
			activated = append(activated, clause)
		}
	}
	monitoring := []string{"0"}
	for _, table := range []string{"engagement_report_signals", "tracking_events", "page_engagements", "matchday_api_requests"} {
		if clause := s.eventEvidence(table); clause != "" {
			out.MonitoringSources = append(out.MonitoringSources, table)
			monitoring = append(monitoring, clause)
		}
	}
	ballots := "NULL"
	if s.has("votes", "event_id") {
		ballots = `(SELECT count(1) FROM votes v WHERE v.event_id=e.id)`
	}
	var events, active, finished, monitored, rollup, suppressed int64
	var lastID sql.NullInt64
	var lastStart sql.NullString
	err = s.db.QueryRowContext(ctx, `WITH match_facts AS (
		SELECT e.id,e.start_datetime,(`+strings.Join(activated, " OR ")+`) AS activated,(`+strings.Join(monitoring, " OR ")+`) AS monitored,`+
		s.col("events", "e", "is_concluded")+` AS concluded,`+ballots+` AS ballots
		FROM events e WHERE e.organization_id=?`+s.matchFilter()+` AND julianday(e.start_datetime)>=julianday(?) AND julianday(e.start_datetime)<julianday(?)
	), last_activity AS (
		SELECT id,start_datetime FROM match_facts WHERE activated=1 AND julianday(start_datetime)<=julianday(?)
		ORDER BY julianday(start_datetime) DESC,id DESC LIMIT 1
	)
	SELECT count(1),count(CASE WHEN activated=1 THEN 1 END),count(CASE WHEN concluded=1 THEN 1 END),
		count(CASE WHEN monitored=1 THEN 1 END),coalesce(sum(CASE WHEN ballots>=? THEN ballots END),0),
		count(CASE WHEN ballots>0 AND ballots<? THEN 1 END),
		(SELECT id FROM last_activity),(SELECT start_datetime FROM last_activity) FROM match_facts`,
		in.OrgID, dateArg(from), dateArg(to), dateArg(s.referenceTime()), minCohort, minCohort).
		Scan(&events, &active, &finished, &monitored, &rollup, &suppressed, &lastID, &lastStart)
	if err != nil {
		return out, Coverage{}, err
	}
	out.Events = knownCount(events)
	state := available()
	if s.has("events", "is_concluded") {
		out.Concluded = knownCount(finished)
	} else {
		state = coverage("partial", "conclusion_fields_missing")
	}
	if len(activated) > 2 || s.has("events", "is_active") || s.has("events", "is_concluded") {
		out.Activated = knownCount(active)
		if len(activated) < 6 || !s.has("events", "is_active", "is_concluded") {
			out.Activated.Status = "partial"
			state.Status = "partial"
			state.Reasons = append(state.Reasons, "activation_sources_partial")
		}
	}
	if len(out.MonitoringSources) > 0 {
		out.WithMonitoring = knownCount(monitored)
	}
	if len(out.MonitoringSources) < 4 {
		if out.WithMonitoring.Value != nil {
			out.WithMonitoring.Status = "partial"
		}
		state.Status = "partial"
		state.Reasons = append(state.Reasons, "monitoring_sources_partial")
	}
	if s.has("votes", "event_id") {
		out.Ballots = knownCount(rollup)
		if suppressed > 0 {
			out.Ballots.Status = "partial"
			if rollup == 0 {
				out.Ballots = count{Status: "suppressed"}
			}
			state.Status = "partial"
			state.Reasons = append(state.Reasons, "small_events_excluded_from_ballot_rollup")
		}
	} else {
		state.Status = "partial"
		state.Reasons = append(state.Reasons, "ballot_source_missing")
	}
	if at := optionalTime(lastStart); lastID.Valid && at != nil {
		out.LastActivity = &activity{lastID.Int64, *at}
	}
	if s.manifest.SourceAsOf == nil {
		state.Status = "partial"
		state.Reasons = append(state.Reasons, "activity_reference_copy_time")
	}
	return out, state, nil
}
