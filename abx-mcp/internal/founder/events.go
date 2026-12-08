package founder

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"strconv"
	"strings"
	"time"
)

var sports = []string{"Calcio", "Pallacanestro", "Pallavolo"}
var eventStatuses = []string{"active", "concluded", "upcoming", "other"}

func (s *Store) listOrganizations(ctx context.Context, in organizationInput) (pageResult[organization], Coverage, error) {
	var empty pageResult[organization]
	if in.Sport != "" && !slices.Contains(sports, in.Sport) {
		return empty, Coverage{}, errInvalid
	}
	activeKey := "any"
	if in.Active != nil {
		activeKey = strconv.FormatBool(*in.Active)
	}
	limit, offset, binding, err := s.pageBounds(in.Page, sortKey("organizations", in.Sport, activeKey))
	if err != nil {
		return empty, Coverage{}, err
	}
	items := make([]organization, 0, limit+1)
	state := available()
	if !s.has("organizations", "sport", "is_active", "bar_enabled", "arena_id") {
		state = coverage("partial", "organization_fields_missing")
	}
	if (in.Active != nil && !s.has("organizations", "is_active")) || (in.Sport != "" && !s.has("organizations", "sport")) {
		return pageResult[organization]{Items: items}, coverage("missing", "organization_filter_source_missing"), nil
	}
	args := make([]any, 0, len(s.config.Organizations)+4)
	for id := range s.config.Organizations {
		args = append(args, id)
	}
	query := `SELECT o.id,` + s.col("organizations", "o", "sport") + `,` + s.col("organizations", "o", "is_active") + `,` +
		s.col("organizations", "o", "bar_enabled") + `,` + s.col("organizations", "o", "arena_id") +
		` FROM organizations o WHERE o.id IN (` + strings.Repeat("?,", len(args)-1) + `?)` + s.orgFilter()
	if in.Active != nil {
		query += ` AND o.is_active=?`
		args = append(args, *in.Active)
	}
	if in.Sport != "" {
		query += ` AND o.sport=?`
		args = append(args, in.Sport)
	}
	rows, err := s.db.QueryContext(ctx, query+` ORDER BY o.id LIMIT ? OFFSET ?`, append(args, limit+1, offset)...)
	if err != nil {
		return empty, Coverage{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var org organization
		var sport sql.NullString
		var active, bar sql.NullBool
		var arena sql.NullInt64
		if err := rows.Scan(&org.ID, &sport, &active, &bar, &arena); err != nil {
			return empty, Coverage{}, err
		}
		label := s.config.Organizations[org.ID]
		org.Name, org.Slug = label.Name, label.Slug
		if slices.Contains(sports, sport.String) {
			org.Sport = sport.String
		}
		org.Active, org.BarEnabled = optionalBool(active), optionalBool(bar)
		if s.has("organizations", "arena_id") {
			assigned := arena.Valid && arena.Int64 > 0
			org.ArenaAssigned = &assigned
		}
		items = append(items, org)
	}
	return finishPage(items, limit, offset, binding), state, rows.Err()
}

func (s *Store) eventFields() string {
	fields := []string{"e.id", "e.organization_id"}
	for _, name := range []string{"start_datetime", "team1_id", "team2_id", "is_active", "is_concluded", "votes_closed"} {
		fields = append(fields, s.col("events", "e", name))
	}
	return strings.Join(fields, ",")
}

func (s *Store) statusExpr() string {
	concluded := s.col("events", "e", "is_concluded")
	active := s.col("events", "e", "is_active")
	start := s.col("events", "e", "start_datetime")
	return `CASE WHEN ` + concluded + `=1 THEN 'concluded' WHEN ` + active + `=1 THEN 'active'
		WHEN ` + concluded + `=0 AND ` + active + `=0 AND julianday(` + start + `)>julianday(?) THEN 'upcoming'
		WHEN ` + concluded + `=0 AND ` + active + `=0 AND julianday(` + start + `) IS NOT NULL THEN 'other'
		ELSE 'unknown' END`
}

func (s *Store) teamRef(id sql.NullInt64) *team {
	if !id.Valid || id.Int64 <= 0 {
		return nil
	}
	return &team{ID: id.Int64, Name: s.config.Teams[id.Int64]}
}

type scanner interface{ Scan(...any) error }

func (s *Store) scanEvent(row scanner) (event, error) {
	var e event
	var home, away sql.NullInt64
	var active, concluded, closed sql.NullBool
	var start sql.NullString
	err := row.Scan(&e.ID, &e.OrgID, &start, &home, &away, &active, &concluded, &closed, &e.Status)
	e.Start = optionalTime(start)
	e.HomeTeam, e.AwayTeam = s.teamRef(home), s.teamRef(away)
	e.Active, e.Concluded, e.VotesClosed = optionalBool(active), optionalBool(concluded), optionalBool(closed)
	return e, err
}

func (s *Store) listEvents(ctx context.Context, in eventsInput) (pageResult[event], Coverage, error) {
	var empty pageResult[event]
	from, to, err := s.bounds(in.Period)
	if err != nil || (in.Status != "" && !slices.Contains(eventStatuses, in.Status)) {
		return empty, Coverage{}, errInvalid
	}
	limit, offset, binding, err := s.pageBounds(in.Page, sortKey("events", in.OrgID, in.Period, in.Status))
	if err != nil {
		return empty, Coverage{}, err
	}
	if err := s.requireOrg(ctx, in.OrgID); err != nil {
		return empty, Coverage{}, err
	}
	items := make([]event, 0, limit+1)
	if !s.has("events", "start_datetime") || (in.Status != "" && !s.has("events", "is_active", "is_concluded")) {
		return pageResult[event]{Items: items}, coverage("missing", "event_filter_source_missing"), nil
	}
	query := `SELECT ` + s.eventFields() + `,` + s.statusExpr() + ` AS state FROM events e WHERE e.organization_id=?` + s.matchFilter() +
		` AND julianday(e.start_datetime)>=julianday(?) AND julianday(e.start_datetime)<julianday(?)`
	args := []any{dateArg(s.referenceTime()), in.OrgID, dateArg(from), dateArg(to)}
	if in.Status != "" {
		query += ` AND (` + s.statusExpr() + `)=?`
		args = append(args, dateArg(s.referenceTime()), in.Status)
	}
	rows, err := s.db.QueryContext(ctx, query+` ORDER BY julianday(e.start_datetime) DESC,e.id DESC LIMIT ? OFFSET ?`, append(args, limit+1, offset)...)
	if err != nil {
		return empty, Coverage{}, err
	}
	defer rows.Close()
	state := available()
	if !s.has("events", "is_active", "is_concluded", "votes_closed", "team1_id", "team2_id") {
		state = coverage("partial", "event_fields_missing")
	}
	if s.manifest.SourceAsOf == nil {
		state.Status = "partial"
		state.Reasons = append(state.Reasons, "status_reference_copy_time")
	}
	for rows.Next() {
		e, err := s.scanEvent(rows)
		if err != nil {
			return empty, Coverage{}, err
		}
		items = append(items, e)
	}
	return finishPage(items, limit, offset, binding), state, rows.Err()
}

func (s *Store) referenceTime() time.Time {
	if s.manifest.SourceAsOf != nil {
		return *s.manifest.SourceAsOf
	}
	if s.manifest.AcquiredFrom != nil {
		return *s.manifest.AcquiredFrom
	}
	return s.manifest.CapturedFrom
}

func (s *Store) getEvent(ctx context.Context, scope Scope) (event, error) {
	if scope.EventID <= 0 {
		return event{}, errInvalid
	}
	if err := s.requireOrg(ctx, scope.OrgID); err != nil {
		return event{}, err
	}
	row := s.db.QueryRowContext(ctx, `SELECT `+s.eventFields()+`,`+s.statusExpr()+` FROM events e WHERE e.organization_id=? AND e.id=?`+s.matchFilter(),
		dateArg(s.referenceTime()), scope.OrgID, scope.EventID)
	e, err := s.scanEvent(row)
	if errors.Is(err, sql.ErrNoRows) {
		return event{}, errNotFound
	}
	return e, err
}

var featureColumns = []string{"show_reaction_test", "show_selfie", "show_vote_trend", "show_feedback_survey", "show_pre_vote_sponsors", "show_pre_vote_bottom_sponsors", "show_vote_counter", "show_lottery_ticket", "show_branded_game"}

type eventStatus struct {
	Event      event            `json:"event"`
	VotingOpen *bool            `json:"voting_open"`
	Features   map[string]*bool `json:"features"`
	Ballots    count            `json:"ballots"`
}

func (s *Store) getEventStatus(ctx context.Context, scope Scope) (eventStatus, Coverage, error) {
	e, err := s.getEvent(ctx, scope)
	if err != nil {
		return eventStatus{}, Coverage{}, err
	}
	out := eventStatus{Event: e, Features: make(map[string]*bool)}
	state := available()
	if e.Active != nil && e.Concluded != nil && e.VotesClosed != nil {
		open := *e.Active && !*e.Concluded && !*e.VotesClosed
		out.VotingOpen = &open
	}
	fields := make([]string, 0, len(featureColumns))
	flags := make(map[string]*sql.NullBool)
	args := make([]any, 0, len(featureColumns))
	for _, col := range featureColumns {
		out.Features[col] = nil
		if s.has("events", col) {
			fields = append(fields, "e."+col)
			flags[col] = new(sql.NullBool)
			args = append(args, flags[col])
		}
	}
	if len(fields) > 0 {
		if err := s.db.QueryRowContext(ctx, `SELECT `+strings.Join(fields, ",")+` FROM events e WHERE e.organization_id=? AND e.id=?`+s.matchFilter(), e.OrgID, e.ID).Scan(args...); err != nil {
			return out, Coverage{}, err
		}
	}
	for col, flag := range flags {
		out.Features[col] = optionalBool(*flag)
	}
	for _, flag := range out.Features {
		if flag == nil {
			state = coverage("partial", "event_fields_missing")
			break
		}
	}
	if out.VotingOpen == nil || e.Start == nil {
		state = coverage("partial", "event_fields_missing")
	}
	if s.manifest.SourceAsOf == nil && (e.Status == "upcoming" || e.Status == "other") {
		state.Status = "partial"
		state.Reasons = append(state.Reasons, "status_reference_copy_time")
	}
	out.Ballots, err = s.voteCount(ctx, scope)
	if out.Ballots.Status != "available" {
		state.Status = "partial"
		state.Reasons = append(state.Reasons, "ballots_"+out.Ballots.Status)
	}
	return out, state, err
}
