package database

import (
	"context"
	"database/sql"
	"time"
)

type FanStoriesOrganization struct {
	ID      int    `json:"id"`
	Name    string `json:"name"`
	Active  bool   `json:"active"`
	Enabled bool   `json:"enabled"`
}

type FanStoriesMetrics struct {
	Viewed      int      `json:"viewed"`
	Clicked     int      `json:"clicked"`
	Joined      int      `json:"joined"`
	JoinRate    *float64 `json:"join_rate"`
	Contacted   int      `json:"contacted"`
	Interviewed int      `json:"interviewed"`
}

type FanStoriesEnrollment struct {
	ID                   int    `json:"id"`
	Nickname             string `json:"nickname"`
	Organization         string `json:"organization"`
	Contact              string `json:"contact,omitempty"`
	JoinedAt             string `json:"joined_at"`
	RegisteredAt         string `json:"registered_at"`
	Matches              int    `json:"matches"`
	Interactions         *int   `json:"interactions"`
	LastActivity         string `json:"last_activity"`
	Status               string `json:"status"`
	Notes                string `json:"notes"`
	Revision             int    `json:"revision"`
	EligibilityConfirmed bool   `json:"eligibility_confirmed"`
}

type FanStoriesFilter struct {
	OrganizationID int
	Status         string
	Search         string
	Sort           string
	Ascending      bool
	Offset         int
}

type FanStoriesDashboard struct {
	Enabled       bool                     `json:"enabled"`
	Organizations []FanStoriesOrganization `json:"organizations"`
	Metrics       FanStoriesMetrics        `json:"metrics"`
	Enrollments   []FanStoriesEnrollment   `json:"enrollments"`
	Total         int                      `json:"total"`
}

const FanStoriesPageSize = 25

func IsFanStoriesStatus(status string) bool {
	switch status {
	case "available", "contacted", "scheduled", "interviewed", "published", "not_selected", "withdrawn":
		return true
	default:
		return false
	}
}

func FanStoriesNeedsEligibility(status string) bool {
	return status == "scheduled" || status == "interviewed" || status == "published"
}

func (s FanStoriesStore) Dashboard(ctx context.Context, filter FanStoriesFilter) (FanStoriesDashboard, error) {
	dashboard := FanStoriesDashboard{
		Organizations: []FanStoriesOrganization{},
		Enrollments:   []FanStoriesEnrollment{},
	}
	if err := s.DB.QueryRowContext(ctx, `SELECT enabled FROM fan_stories_settings WHERE id=1`).Scan(&dashboard.Enabled); err != nil {
		return dashboard, err
	}
	rows, err := s.DB.QueryContext(ctx, `SELECT o.id, o.name, o.is_active, COALESCE(f.enabled,0)
		FROM organizations o LEFT JOIN fan_stories_organizations f ON o.id=f.organization_id
		ORDER BY o.name COLLATE NOCASE, o.id`)
	if err != nil {
		return dashboard, err
	}
	defer rows.Close()
	for rows.Next() {
		var org FanStoriesOrganization
		if err := rows.Scan(&org.ID, &org.Name, &org.Active, &org.Enabled); err != nil {
			return dashboard, err
		}
		dashboard.Organizations = append(dashboard.Organizations, org)
	}
	if err := rows.Err(); err != nil {
		return dashboard, err
	}

	orgID := filter.OrganizationID
	metrics := &dashboard.Metrics
	err = s.DB.QueryRowContext(ctx, `SELECT
		(SELECT COUNT(*) FROM fan_stories_signals WHERE event='fan_stories_banner_viewed' AND (?=0 OR organization_id=?)),
		(SELECT COUNT(*) FROM fan_stories_signals WHERE event='fan_stories_banner_clicked' AND (?=0 OR organization_id=?)),
		COUNT(*), COUNT(contacted_at), COUNT(interviewed_at)
		FROM fan_stories_enrollments WHERE (?=0 OR organization_id=?)`,
		orgID, orgID, orgID, orgID, orgID, orgID).Scan(
		&metrics.Viewed, &metrics.Clicked, &metrics.Joined, &metrics.Contacted, &metrics.Interviewed)
	if err != nil {
		return dashboard, err
	}
	if metrics.Viewed > 0 {
		rate := float64(metrics.Joined) / float64(metrics.Viewed)
		metrics.JoinRate = &rate
	}

	dashboard.Enrollments, dashboard.Total, err = s.enrollments(ctx, filter)
	return dashboard, err
}

func (s FanStoriesStore) enrollments(ctx context.Context, filter FanStoriesFilter) ([]FanStoriesEnrollment, int, error) {
	order := map[string]string{
		"nickname": "nickname COLLATE NOCASE", "organization": "organization COLLATE NOCASE",
		"joined_at": "joined_at", "registered_at": "registered_at", "status": "status",
		"matches": "matches", "interactions": "interactions", "last_activity": "last_activity",
	}[filter.Sort]
	if order == "" {
		order = "joined_at"
	}
	direction := " DESC"
	if filter.Ascending {
		direction = " ASC"
	}

	// Use verified, club-scoped report activity and votes. A match can appear in both sources.
	// Only recorded actions are counted as interactions, with no inferred score.
	rows, err := s.DB.QueryContext(ctx, `WITH candidates AS (
		SELECT a.*, p.nickname, p.created_at AS registered_at, o.name AS organization,
			CASE WHEN a.status NOT IN ('withdrawn','not_selected','published')
				AND p.phone=p.phone_e164 AND TRIM(p.phone_verified_at)<>''
				THEN COALESCE(p.phone_e164,'') ELSE '' END AS contact
		FROM fan_stories_enrollments a
		JOIN fan_profiles p ON p.id=a.fan_id AND p.organization_id=a.organization_id
		JOIN organizations o ON o.id=a.organization_id
		WHERE (?=0 OR a.organization_id=?) AND (?='' OR a.status=?)
			AND (?='' OR instr(lower(p.nickname),lower(?))>0 OR instr(lower(o.name),lower(?))>0)
	), activity AS (
		SELECT a.id, e.id AS event_id, datetime(r.occurred_at) AS occurred_at,
			r.name IN ('vote_completed','vote_changed','game_completed','redemption_completed','sponsor_click','feedback_completed',
				'frame_equipped','profile_updated','match_chat_message_sent','match_chat_reaction_added') AS interaction, 1 AS measured
		FROM candidates a JOIN engagement_report_signals r ON r.fan_id=a.fan_id AND r.fan_id>0
		JOIN events e ON e.id=r.event_id AND e.organization_id=a.organization_id
		UNION ALL
		SELECT a.id, e.id, datetime(v.created_at), 0, 0
		FROM candidates a JOIN votes v ON v.user_id=a.fan_id AND v.user_id>0
		JOIN events e ON e.id=v.event_id AND e.organization_id=a.organization_id
	), totals AS (
		SELECT id, COUNT(DISTINCT event_id) AS matches, CASE WHEN MAX(measured)=1 THEN SUM(interaction) END AS interactions,
			MAX(occurred_at) AS activity_at
		FROM activity GROUP BY id
	)
	SELECT a.id, a.nickname, a.organization, a.contact, a.joined_at, a.registered_at, COALESCE(t.matches,0), t.interactions,
		MAX(COALESCE(datetime(a.registered_at),''),COALESCE(t.activity_at,''),COALESCE((
			SELECT MAX(datetime(s.last_seen_at)) FROM fan_sessions s WHERE s.fan_id=a.fan_id
		),'')) AS last_activity, a.status, a.notes, a.revision, a.eligibility_confirmed_at IS NOT NULL, COUNT(*) OVER ()
	FROM candidates a LEFT JOIN totals t ON t.id=a.id
	ORDER BY `+order+direction+`, a.id DESC LIMIT ? OFFSET ?`,
		filter.OrganizationID, filter.OrganizationID, filter.Status, filter.Status,
		filter.Search, filter.Search, filter.Search, FanStoriesPageSize, filter.Offset)
	items := []FanStoriesEnrollment{}
	if err != nil {
		return items, 0, err
	}
	defer rows.Close()
	var total int
	for rows.Next() {
		var row FanStoriesEnrollment
		if err := rows.Scan(&row.ID, &row.Nickname, &row.Organization, &row.Contact, &row.JoinedAt,
			&row.RegisteredAt, &row.Matches, &row.Interactions, &row.LastActivity, &row.Status,
			&row.Notes, &row.Revision, &row.EligibilityConfirmed, &total); err != nil {
			return items, 0, err
		}
		items = append(items, row)
	}
	return items, total, rows.Err()
}

func (s FanStoriesStore) SetEnabled(ctx context.Context, orgID int, enabled bool) error {
	if orgID == 0 {
		_, err := s.DB.ExecContext(ctx, `UPDATE fan_stories_settings SET enabled=? WHERE id=1`, enabled)
		return err
	}
	result, err := s.DB.ExecContext(ctx, `INSERT INTO fan_stories_organizations (organization_id,enabled)
		SELECT id,? FROM organizations WHERE id=? ON CONFLICT (organization_id) DO UPDATE SET enabled=excluded.enabled`, enabled, orgID)
	if err != nil {
		return err
	}
	changed, err := result.RowsAffected()
	if err == nil && changed == 0 {
		return sql.ErrNoRows
	}
	return err
}

func (s FanStoriesStore) Update(ctx context.Context, id, revision int, status, notes string, eligibility bool) error {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	interviewed := status == "interviewed" || status == "published"
	contacted := status == "contacted" || FanStoriesNeedsEligibility(status)
	withdrawn := status == "withdrawn"
	if withdrawn {
		notes = ""
	}
	result, err := s.DB.ExecContext(ctx, `UPDATE fan_stories_enrollments SET
		status=?, notes=?, revision=revision+1,
		eligibility_confirmed_at=CASE WHEN ? THEN COALESCE(eligibility_confirmed_at,?) ELSE NULL END,
		contacted_at=CASE WHEN ? THEN COALESCE(contacted_at,?) ELSE contacted_at END,
		interviewed_at=CASE WHEN ? THEN COALESCE(interviewed_at,?) ELSE interviewed_at END,
		withdrawn_at=CASE WHEN ? THEN ? ELSE withdrawn_at END
		WHERE id=? AND revision=? AND withdrawn_at IS NULL`,
		status, notes, eligibility, now, contacted, now, interviewed, now, withdrawn, now, id, revision)
	if err != nil {
		return err
	}
	changed, err := result.RowsAffected()
	if err == nil && changed == 0 {
		return ErrFanStoriesConflict
	}
	return err
}
