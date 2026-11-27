package api

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

const fanStoriesPostHogEndpoint = "https://eu.i.posthog.com/i/v0/e/"

type fanStoriesAnalytics struct {
	cancel context.CancelFunc
	done   chan struct{}
}

type fanStoriesCapture struct {
	ID           string
	Event        string
	Organization string
	OccurredAt   string
}

func (rt *_router) startFanStoriesAnalytics() *fanStoriesAnalytics {
	key := strings.TrimSpace(os.Getenv("FAN_STORIES_POSTHOG_KEY"))
	if key == "" {
		return nil
	}
	ctx, cancel := context.WithCancel(context.Background())
	worker := &fanStoriesAnalytics{cancel: cancel, done: make(chan struct{})}
	client := &http.Client{Timeout: 4 * time.Second}
	go func() {
		defer close(worker.done)
		ticker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()
		for {
			if err := flushFanStoriesCaptures(ctx, rt.db.SQLConn(), client, fanStoriesPostHogEndpoint, key); err != nil && ctx.Err() == nil {
				rt.baseLogger.WithError(err).Warn("fan stories PostHog delivery failed; will retry")
			}
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
	return worker
}

func flushFanStoriesCaptures(ctx context.Context, db *sql.DB, client *http.Client, endpoint, key string) error {
	for i := 0; i < 32; i++ {
		var capture fanStoriesCapture
		err := db.QueryRowContext(ctx, `SELECT s.capture_id,s.event,o.slug,s.occurred_at
			FROM fan_stories_signals s JOIN organizations o ON o.id=s.organization_id
			WHERE s.posthog_sent_at IS NULL ORDER BY s.occurred_at,s.rowid LIMIT 1`).
			Scan(&capture.ID, &capture.Event, &capture.Organization, &capture.OccurredAt)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if err := capture.send(ctx, client, endpoint, key); err != nil {
			return err
		}
		if _, err := db.ExecContext(ctx, `UPDATE fan_stories_signals SET posthog_sent_at=CURRENT_TIMESTAMP
			WHERE capture_id=?`, capture.ID); err != nil {
			return err
		}
	}
	return nil
}

func (c fanStoriesCapture) send(ctx context.Context, client *http.Client, endpoint, key string) error {
	// A random ID per event is sufficient here. Unique fans and conversion are measured in SQLite.
	body, err := json.Marshal(map[string]interface{}{
		"api_key": key, "event": c.Event, "distinct_id": c.ID, "uuid": c.ID, "timestamp": c.OccurredAt,
		"properties": map[string]interface{}{
			"app": "arenaboostx", "organization_slug": c.Organization,
			"$process_person_profile": false, "$geoip_disable": true,
		},
	})
	if err != nil {
		return err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(response.Body, 4096))
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return fmt.Errorf("PostHog capture returned HTTP %d", response.StatusCode)
	}
	return nil
}
