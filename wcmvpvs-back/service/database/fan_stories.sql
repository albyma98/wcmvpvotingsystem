CREATE TABLE IF NOT EXISTS fan_stories_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1))
);
INSERT OR IGNORE INTO fan_stories_settings (id) VALUES (1);

CREATE TABLE IF NOT EXISTS fan_stories_organizations (
    organization_id INTEGER PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1))
);

CREATE TABLE IF NOT EXISTS fan_stories_enrollments (
    id INTEGER PRIMARY KEY,
    organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    fan_id INTEGER NOT NULL REFERENCES fan_profiles(id) ON DELETE CASCADE,
    joined_at TEXT NOT NULL,
    privacy_version TEXT NOT NULL,
    consent_version TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN
        ('available','contacted','scheduled','interviewed','published','not_selected','withdrawn')),
    notes TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 1,
    eligibility_confirmed_at TEXT,
    contacted_at TEXT,
    interviewed_at TEXT,
    withdrawn_at TEXT,
    UNIQUE (organization_id, fan_id)
);
CREATE INDEX IF NOT EXISTS fan_stories_enrollments_org_status ON fan_stories_enrollments (organization_id, status, joined_at);
CREATE INDEX IF NOT EXISTS fan_stories_enrollments_fan ON fan_stories_enrollments (fan_id);

CREATE TABLE IF NOT EXISTS fan_stories_signals (
    organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    fan_id INTEGER NOT NULL REFERENCES fan_profiles(id) ON DELETE CASCADE,
    event TEXT NOT NULL CHECK (event IN (
        'fan_stories_banner_viewed','fan_stories_banner_clicked','fan_stories_modal_opened',
        'fan_stories_not_now_clicked','fan_stories_joined','fan_stories_withdrawn')),
    capture_id TEXT NOT NULL UNIQUE,
    occurred_at TEXT NOT NULL,
    posthog_sent_at TEXT,
    PRIMARY KEY (organization_id, fan_id, event)
);
CREATE INDEX IF NOT EXISTS fan_stories_signals_pending ON fan_stories_signals (occurred_at) WHERE posthog_sent_at IS NULL;
CREATE INDEX IF NOT EXISTS fan_stories_signals_fan ON fan_stories_signals (fan_id);
CREATE INDEX IF NOT EXISTS fan_stories_votes_fan ON votes (user_id, event_id) WHERE user_id > 0;
