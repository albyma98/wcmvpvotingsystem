CREATE TABLE organizations (
    id INTEGER PRIMARY KEY,
    slug TEXT,
    sport TEXT,
    is_active INTEGER,
    bar_enabled INTEGER,
    arena_id INTEGER
);
CREATE TABLE events (
    id INTEGER PRIMARY KEY,
    organization_id INTEGER,
    type TEXT,
    start_datetime TEXT,
    team1_id INTEGER,
    team2_id INTEGER,
    is_active INTEGER,
    is_concluded INTEGER,
    votes_closed INTEGER,
    show_feedback_survey INTEGER
);
CREATE TABLE players (id INTEGER PRIMARY KEY, team_id INTEGER, organization_id INTEGER);
CREATE TABLE votes (event_id INTEGER, player_id INTEGER);
CREATE INDEX votes_by_event ON votes(event_id);
CREATE TABLE engagement_report_snapshots (id INTEGER PRIMARY KEY, event_id INTEGER, approved_at TEXT, payload TEXT);
CREATE TABLE engagement_report_signals (event_id INTEGER);
CREATE TABLE event_feedback (event_id INTEGER);
CREATE TABLE fan_wallet_movements (event_id INTEGER, organization_id INTEGER);
CREATE TABLE tracking_events (event_id INTEGER, organization_id INTEGER);
CREATE TABLE page_engagements (event_id INTEGER);
CREATE TABLE matchday_api_requests (event_id INTEGER);

INSERT INTO organizations VALUES
    (1, 'club-sintetico-pilot', 'Pallavolo', 1, 0, NULL),
    (2, 'club-sintetico-fuori-scope', 'Pallavolo', 1, 0, NULL);
INSERT INTO events VALUES
    (101, 1, 'match', '2025-03-03T18:00:00Z', 11, 12, 0, 1, 1, 1),
    (102, 1, 'match', '2025-03-04T18:00:00Z', 11, 12, 0, 1, 1, 0),
    (201, 2, 'match', '2025-03-03T18:00:00Z', 21, 22, 0, 1, 1, 1);
INSERT INTO players VALUES (1, 11, 1), (2, 12, 1);
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 24)
INSERT INTO votes SELECT 101, CASE WHEN n <= 12 THEN 1 ELSE 2 END FROM seq;
INSERT INTO votes VALUES (102, 1);
INSERT INTO engagement_report_signals VALUES (101);
INSERT INTO tracking_events VALUES (101, 1);
INSERT INTO page_engagements VALUES (101);
INSERT INTO matchday_api_requests VALUES (101);
INSERT INTO engagement_report_snapshots VALUES (
    1, 101, '2025-03-04T11:00:00Z',
    '{"schema_version":3,"event":{"id":101},"recipient":{"id":"executive"},"kpis":[{"id":"visitors","unit":"count","value":37,"source":"operational"},{"id":"new_profiles","unit":"count","value":1,"source":"operational"},{"id":"mvp_participation","unit":"percent","value":50,"source":"new_tracking","numerator":20,"denominator":40}]}'
);
