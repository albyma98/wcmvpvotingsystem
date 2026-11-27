package database

import (
	"context"
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	"time"

	"github.com/gofrs/uuid"
)

//go:embed fan_stories.sql
var fanStoriesSchema string

func ensureFanStoriesTables(db *sql.DB) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(fanStoriesSchema); err != nil {
		return fmt.Errorf("initialize fan stories: %w", err)
	}
	return tx.Commit()
}

const (
	FanStoriesViewed    = "fan_stories_banner_viewed"
	FanStoriesClicked   = "fan_stories_banner_clicked"
	FanStoriesOpened    = "fan_stories_modal_opened"
	FanStoriesNotNow    = "fan_stories_not_now_clicked"
	FanStoriesJoined    = "fan_stories_joined"
	FanStoriesWithdrawn = "fan_stories_withdrawn"
)

var (
	ErrFanStoriesUnavailable = errors.New("fan stories unavailable")
	ErrFanStoriesConflict    = errors.New("fan stories entry changed")
)

type FanStoriesStore struct {
	DB *sql.DB
}

// Resolve completed fan profiles through their existing club-scoped sessions.
func (s FanStoriesStore) AuthenticatedFan(ctx context.Context, orgID int, token string) (int, error) {
	var fanID int
	err := s.DB.QueryRowContext(ctx, `SELECT p.id FROM fan_sessions s JOIN fan_profiles p ON p.id=s.fan_id
		WHERE s.token=? AND p.organization_id=? AND p.registration_pending=0`, token, orgID).Scan(&fanID)
	return fanID, err
}

type FanStoriesState struct {
	BannerVisible bool   `json:"banner_visible"`
	CanWithdraw   bool   `json:"can_withdraw"`
	Status        string `json:"status,omitempty"`
}

const fanStoriesEnabled = `EXISTS (
	SELECT 1 FROM fan_stories_settings s
	JOIN fan_stories_organizations f ON f.enabled=1
	JOIN organizations o ON o.id=f.organization_id AND o.is_active=1
	WHERE s.id=1 AND s.enabled=1 AND o.id=?
)`

func (s FanStoriesStore) State(ctx context.Context, orgID, fanID int) (FanStoriesState, error) {
	var state FanStoriesState
	var enabled bool
	err := s.DB.QueryRowContext(ctx, `SELECT `+fanStoriesEnabled+`, COALESCE((
		SELECT status FROM fan_stories_enrollments WHERE organization_id=? AND fan_id=?
	),'')`, orgID, orgID, fanID).Scan(&enabled, &state.Status)
	state.BannerVisible = enabled && state.Status == ""
	state.CanWithdraw = state.Status != "" && state.Status != "withdrawn"
	return state, err
}

func (s FanStoriesStore) Join(ctx context.Context, orgID, fanID int, privacy, consent string) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	result, err := tx.ExecContext(ctx, `INSERT INTO fan_stories_enrollments
		(organization_id,fan_id,joined_at,privacy_version,consent_version)
		SELECT ?,?,?,?,? WHERE `+fanStoriesEnabled+`
		ON CONFLICT (organization_id,fan_id) DO NOTHING`, orgID, fanID, now, privacy, consent, orgID)
	if err != nil {
		return err
	}
	inserted, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if inserted == 0 {
		var status string
		err := tx.QueryRowContext(ctx, `SELECT status FROM fan_stories_enrollments WHERE organization_id=? AND fan_id=?`,
			orgID, fanID).Scan(&status)
		switch {
		case errors.Is(err, sql.ErrNoRows) || status == "withdrawn":
			return ErrFanStoriesUnavailable
		case err != nil:
			return err
		default:
			return nil
		}
	}
	// Recover the preceding funnel signals if the browser's telemetry request was interrupted.
	for _, event := range []string{FanStoriesViewed, FanStoriesClicked, FanStoriesOpened, FanStoriesJoined} {
		if err := addFanStoriesSignal(ctx, tx, orgID, fanID, event, now); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s FanStoriesStore) Withdraw(ctx context.Context, orgID, fanID int) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	result, err := tx.ExecContext(ctx, `UPDATE fan_stories_enrollments SET status='withdrawn', withdrawn_at=?,
		notes='', revision=revision+1 WHERE organization_id=? AND fan_id=? AND withdrawn_at IS NULL`, now, orgID, fanID)
	if err != nil {
		return err
	}
	changed, err := result.RowsAffected()
	if err != nil || changed == 0 {
		return err
	}
	if err := addFanStoriesSignal(ctx, tx, orgID, fanID, FanStoriesWithdrawn, now); err != nil {
		return err
	}
	return tx.Commit()
}

// A click opens the modal and is also evidence of a visible banner.
func (s FanStoriesStore) RecordBannerActivity(ctx context.Context, orgID, fanID int, action string) error {
	var events []string
	switch action {
	case FanStoriesViewed:
		events = []string{FanStoriesViewed}
	case FanStoriesClicked:
		events = []string{FanStoriesViewed, FanStoriesClicked, FanStoriesOpened}
	case FanStoriesNotNow:
		events = []string{FanStoriesNotNow}
	default:
		return ErrFanStoriesUnavailable
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	for _, event := range events {
		id, err := uuid.NewV4()
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO fan_stories_signals (organization_id,fan_id,event,capture_id,occurred_at)
			SELECT ?,?,?,?,? WHERE `+fanStoriesEnabled+`
			ON CONFLICT (organization_id,fan_id,event) DO NOTHING`, orgID, fanID, event, id.String(), now, orgID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func addFanStoriesSignal(ctx context.Context, tx *sql.Tx, orgID, fanID int, event, at string) error {
	id, err := uuid.NewV4()
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO fan_stories_signals (organization_id,fan_id,event,capture_id,occurred_at)
		VALUES (?,?,?,?,?) ON CONFLICT (organization_id,fan_id,event) DO NOTHING`, orgID, fanID, event, id.String(), at)
	return err
}
