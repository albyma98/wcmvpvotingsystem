package founder

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"slices"
	"strings"
	"time"
)

// ProjectMobileSnapshot builds a new, application-compatible SQLite file from
// a verified offline backup. It writes only the values the public tools need.
func ProjectMobileSnapshot(ctx context.Context, backupDir, output string, cfg Config) error {
	source, err := openStore(ctx, backupDir, cfg, true, nil)
	if err != nil {
		return err
	}
	defer source.Close()

	file, err := os.OpenFile(output, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	dest, err := sql.Open("sqlite", output)
	if err != nil {
		return err
	}
	defer dest.Close()
	tx, err := dest.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	p := mobileProjection{source: source, dest: tx}
	for id := range cfg.Organizations {
		p.orgIDs = append(p.orgIDs, id)
	}
	if err := p.copyStructure(ctx); err != nil {
		return err
	}
	if err := p.copyBallots(ctx); err != nil {
		return err
	}
	if err := p.copyEvidence(ctx); err != nil {
		return err
	}
	if err := p.copyReports(ctx); err != nil {
		return err
	}
	if err := p.materializeAnalytics(ctx); err != nil {
		return err
	}
	var organizations int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM organizations").Scan(&organizations); err != nil {
		return err
	}
	if organizations == 0 {
		return errors.New("founder scope contains no organizations in the backup")
	}
	return tx.Commit()
}

type mobileProjection struct {
	source *Store
	dest   *sql.Tx
	orgIDs []any
}

func (p mobileProjection) orgScope() string {
	return `o.id IN (` + strings.Repeat("?,", len(p.orgIDs)-1) + `?)` + p.source.orgFilter()
}

func (p mobileProjection) eventScope() string {
	return " JOIN organizations o ON o.id=e.organization_id WHERE " + p.orgScope() + p.source.matchFilter()
}

func (p mobileProjection) create(ctx context.Context, table string, fields []string) ([]string, error) {
	definitions := make([]string, 0, len(fields))
	var names []string
	for _, field := range fields {
		name, _, _ := strings.Cut(field, " ")
		if p.source.has(table, name) {
			definitions = append(definitions, field)
			names = append(names, name)
		}
	}
	if len(names) == 0 {
		return nil, nil
	}
	_, err := p.dest.ExecContext(ctx, "CREATE TABLE "+table+" ("+strings.Join(definitions, ",")+")")
	return names, err
}

func (p mobileProjection) copyStructure(ctx context.Context) error {
	orgs := []string{"id INTEGER PRIMARY KEY", "sport TEXT", "is_active INTEGER", "bar_enabled INTEGER", "arena_id INTEGER"}
	events := []string{"id INTEGER PRIMARY KEY", "organization_id INTEGER", "type TEXT", "start_datetime TEXT",
		"team1_id INTEGER", "team2_id INTEGER", "is_active INTEGER", "is_concluded INTEGER", "votes_closed INTEGER"}
	for _, flag := range featureColumns {
		events = append(events, flag+" INTEGER")
	}
	if err := p.copyStructuralTable(ctx, "organizations", "o", orgs, " WHERE "+p.orgScope()); err != nil {
		return err
	}
	if err := p.copyStructuralTable(ctx, "events", "e", events, p.eventScope()); err != nil {
		return err
	}
	_, err := p.dest.ExecContext(ctx, "CREATE INDEX mobile_events_org ON events(organization_id)")
	return err
}

func (p mobileProjection) copyStructuralTable(ctx context.Context, table, alias string, fields []string, scope string) error {
	names, err := p.create(ctx, table, fields)
	if err != nil {
		return err
	}
	var expressions []string
	for _, name := range names {
		column := alias + "." + name
		expression := "CAST(" + column + " AS INTEGER)"
		switch name {
		case "sport":
			expression = "CASE WHEN " + column + " IN ('Calcio','Pallacanestro','Pallavolo') THEN " + column + " END"
		case "type":
			expression = "'match'"
		case "start_datetime":
			expression = column
		case "arena_id":
			expression = "CASE WHEN " + column + ">0 THEN 1 ELSE 0 END"
		}
		expressions = append(expressions, expression)
	}
	rows, err := p.source.db.QueryContext(ctx, "SELECT "+strings.Join(expressions, ",")+" FROM "+table+" "+alias+scope, p.orgIDs...)
	if err != nil {
		return err
	}
	defer rows.Close()
	insert, err := p.inserter(ctx, table, names)
	if err != nil {
		return err
	}
	defer insert.Close()

	values := make([]any, len(names))
	targets := make([]any, len(values))
	for i := range values {
		targets[i] = &values[i]
	}
	for rows.Next() {
		if err := rows.Scan(targets...); err != nil {
			return err
		}
		if index := slices.Index(names, "start_datetime"); index >= 0 {
			values[index] = mobileDate(values[index])
		}
		if _, err := insert.ExecContext(ctx, values...); err != nil {
			return err
		}
	}
	return rows.Err()
}

func (p mobileProjection) inserter(ctx context.Context, table string, columns []string) (*sql.Stmt, error) {
	query := "INSERT INTO " + table + " (" + strings.Join(columns, ",") + ") VALUES (" + strings.Repeat("?,", len(columns)-1) + "?)"
	return p.dest.PrepareContext(ctx, query)
}

// Keep supported date spellings for SQLite ordering without transporting free text.
func mobileDate(value any) any {
	var s string
	switch value := value.(type) {
	case time.Time:
		s = value.Format(time.RFC3339Nano)
	case string:
		s = value
	case []byte:
		s = string(value)
	}
	if len(s) > 40 || optionalTime(sql.NullString{String: s, Valid: true}) == nil {
		return nil
	}
	return s
}

func (p mobileProjection) copyBallots(ctx context.Context) error {
	players, err := p.create(ctx, "players", []string{"id INTEGER PRIMARY KEY", "team_id INTEGER", "organization_id INTEGER"})
	if err != nil {
		return err
	}
	votes, err := p.create(ctx, "votes", []string{"event_id INTEGER", "player_id INTEGER"})
	if err != nil || !slices.Contains(votes, "event_id") {
		return err
	}

	home := p.source.col("events", "e", "team1_id")
	away := p.source.col("events", "e", "team2_id")
	canAttribute := p.source.has("votes", "player_id") && p.source.has("players", "id", "team_id")
	join, breakdown := "", ",0,0"
	if canAttribute {
		join = " LEFT JOIN players p ON p.id=v.player_id"
		if p.source.has("players", "organization_id") {
			join += " AND p.organization_id IN (0,e.organization_id)"
		}
		breakdown = ",count(CASE WHEN p.team_id=" + home + " THEN 1 END),count(CASE WHEN p.team_id=" + away + " THEN 1 END)"
	}
	rows, err := p.source.db.QueryContext(ctx, "SELECT e.id,e.organization_id,"+home+","+away+",count(1)"+breakdown+
		" FROM votes v JOIN events e ON e.id=v.event_id"+join+p.eventScope()+" GROUP BY e.id", p.orgIDs...)
	if err != nil {
		return err
	}
	defer rows.Close()

	voteValues := "?"
	if slices.Contains(votes, "player_id") {
		voteValues += ",?"
	}
	addVotes, err := p.dest.PrepareContext(ctx, `WITH RECURSIVE seq(n) AS (
		SELECT 1 WHERE ?>0 UNION ALL SELECT n+1 FROM seq WHERE n<?
	) INSERT INTO votes (`+strings.Join(votes, ",")+`) SELECT `+voteValues+" FROM seq")
	if err != nil {
		return err
	}
	defer addVotes.Close()

	for rows.Next() {
		var eventID, orgID, total, homeVotes, awayVotes int64
		var homeID, awayID sql.NullInt64
		if err := rows.Scan(&eventID, &orgID, &homeID, &awayID, &total, &homeVotes, &awayVotes); err != nil {
			return err
		}
		switch {
		case total < minCohort:
			// A single marker preserves suppression and evidence without the true small count.
			err = insertMobileVotes(ctx, addVotes, votes, eventID, 1, nil)
		case !canAttribute || homeID.Int64 <= 0 || awayID.Int64 <= 0 ||
			homeID.Int64 == awayID.Int64 || homeVotes+awayVotes != total:
			err = insertMobileVotes(ctx, addVotes, votes, eventID, total, nil)
		case homeVotes < minCohort || awayVotes < minCohort:
			// An artificial all-home split preserves complete but suppressed coverage.
			err = p.insertTeamVotes(ctx, addVotes, votes, players, eventID, orgID, homeID.Int64, total)
		default:
			if err = p.insertTeamVotes(ctx, addVotes, votes, players, eventID, orgID, homeID.Int64, homeVotes); err == nil {
				err = p.insertTeamVotes(ctx, addVotes, votes, players, eventID, orgID, awayID.Int64, awayVotes)
			}
		}
		if err != nil {
			return err
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	_, err = p.dest.ExecContext(ctx, "CREATE INDEX mobile_votes_event ON votes(event_id)")
	return err
}

func insertMobileVotes(ctx context.Context, insert *sql.Stmt, columns []string, eventID, n int64, player any) error {
	args := []any{n, n, eventID}
	if slices.Contains(columns, "player_id") {
		args = append(args, player)
	}
	_, err := insert.ExecContext(ctx, args...)
	return err
}

func (p mobileProjection) insertTeamVotes(ctx context.Context, insert *sql.Stmt, votes, players []string, eventID, orgID, teamID, n int64) error {
	query := "INSERT INTO players (team_id) VALUES (?)"
	args := []any{teamID}
	if slices.Contains(players, "organization_id") {
		query = "INSERT INTO players (team_id,organization_id) VALUES (?,?)"
		args = append(args, orgID)
	}
	result, err := p.dest.ExecContext(ctx, query, args...)
	if err != nil {
		return err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return err
	}
	return insertMobileVotes(ctx, insert, votes, eventID, n, id)
}

func (p mobileProjection) copyEvidence(ctx context.Context) error {
	for _, table := range []string{"engagement_report_signals", "event_feedback", "fan_wallet_movements", "tracking_events", "page_engagements", "matchday_api_requests"} {
		if err := p.copyEvidenceTable(ctx, table); err != nil {
			return err
		}
	}
	return nil
}

func (p mobileProjection) copyEvidenceTable(ctx context.Context, table string) error {
	fields := []string{"event_id INTEGER"}
	if table == "fan_wallet_movements" || table == "tracking_events" {
		fields = append(fields, "organization_id INTEGER")
	}
	names, err := p.create(ctx, table, fields)
	if err != nil {
		return err
	}
	clause := p.source.eventEvidence(table)
	if clause == "" {
		return nil
	}
	rows, err := p.source.db.QueryContext(ctx, "SELECT e.id,e.organization_id FROM events e"+p.eventScope()+" AND "+clause, p.orgIDs...)
	if err != nil {
		return err
	}
	defer rows.Close()
	insert, err := p.inserter(ctx, table, names)
	if err != nil {
		return err
	}
	defer insert.Close()
	for rows.Next() {
		var id, orgID int64
		if err := rows.Scan(&id, &orgID); err != nil {
			return err
		}
		args := []any{id}
		if len(names) == 2 {
			args = append(args, orgID)
		}
		if _, err := insert.ExecContext(ctx, args...); err != nil {
			return err
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	_, err = p.dest.ExecContext(ctx, "CREATE INDEX mobile_"+table+"_event ON "+table+"(event_id)")
	return err
}

func (p mobileProjection) copyReports(ctx context.Context) error {
	table := "engagement_report_snapshots"
	names, err := p.create(ctx, table, []string{"id INTEGER", "event_id INTEGER", "approved_at TEXT", "payload TEXT"})
	if err != nil || len(names) != 4 {
		return err
	}
	rows, err := p.source.db.QueryContext(ctx, `SELECT e.id,r.approved_at,
		CASE WHEN length(CAST(r.payload AS BLOB))<=? THEN r.payload ELSE NULL END
		FROM engagement_report_snapshots r JOIN events e ON e.id=r.event_id`+p.eventScope()+
		` ORDER BY e.id,julianday(r.approved_at) DESC,r.approved_at DESC,r.id DESC`,
		append([]any{maxReportBytes}, p.orgIDs...)...)
	if err != nil {
		return err
	}
	defer rows.Close()
	insert, err := p.inserter(ctx, table, names)
	if err != nil {
		return err
	}
	defer insert.Close()

	var lastID int64
	revision := 0
	for rows.Next() {
		var id int64
		var at any
		var payload sql.NullString
		if err := rows.Scan(&id, &at, &payload); err != nil {
			return err
		}
		if id != lastID {
			lastID, revision = id, 0
		}
		revision++
		if revision > maxReportVersions+1 {
			continue
		}
		projected, err := mobileReport(id, payload)
		if err != nil {
			return err
		}
		if _, err := insert.ExecContext(ctx, -revision, id, mobileDate(at), projected); err != nil {
			return err
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	_, err = p.dest.ExecContext(ctx, "CREATE INDEX mobile_reports_event ON engagement_report_snapshots(event_id)")
	return err
}

func mobileReport(id int64, raw sql.NullString) (any, error) {
	var report storedReport
	if !raw.Valid || json.Unmarshal([]byte(raw.String), &report) != nil || report.Event.ID != id {
		return nil, nil // Preserve the reader's unsupported-report outcome.
	}
	if report.SponsorID != 0 {
		report.SponsorID = 1 // Only retain the fact that the revision is excluded.
		report.Recipient, report.KPIs = nil, nil
	} else {
		if report.Recipient != nil && report.Recipient.ID != "original" && !slices.Contains(profiles, report.Recipient.ID) {
			report.Recipient.ID = "unsupported"
		}
		metrics := projectReport(nil, "", report).Metrics
		report.KPIs = make([]storedKPI, 0, len(metrics))
		for _, metric := range metrics {
			k := storedKPI{ID: metric.Code, Unit: metric.Unit, Source: metric.Source}
			switch metric.Status {
			case "available":
				k.Value, k.Numerator, k.Denominator = metric.Value, metric.Numerator, metric.Denominator
			case "suppressed":
				zero := 0.0
				k.Value, k.Corrected = &zero, true
			case "not_applicable", "not_measurable":
				reason := "not_applicable"
				if metric.Status == "not_measurable" {
					reason = "incompatible_population"
				}
				k.Availability = &struct {
					Reason string `json:"reason"`
				}{Reason: reason}
			case "missing":
			default:
				return nil, errors.New("unknown projected report status")
			}
			report.KPIs = append(report.KPIs, k)
		}
	}
	b, err := json.Marshal(report)
	return string(b), err
}
