package api

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/wcmvpvs-back/service/database"
	"github.com/go-chi/chi/v5"
)

func TestFanStoriesEnrollmentLifecycle(t *testing.T) {
	rt, ctx, eventID, otherID := votingAPIFixture(t)
	rt.router = chi.NewRouter()
	rt.sessionTimeout = time.Hour
	rt.adminSessions = map[string]adminSession{}
	registerEngagementReportRoutes(rt)
	registerFanStoriesRoutes(rt)
	super, err := rt.createAdminSession(0, "master", "superadmin", 0, 0, "")
	if err != nil {
		t.Fatal(err)
	}
	staff, err := rt.createAdminSession(0, "club admin", "admin", ctx.OrganizationID, ctx.OrganizationTeamID, ctx.OrganizationSlug)
	if err != nil {
		t.Fatal(err)
	}
	other, err := rt.db.GetOrganization(otherID)
	if err != nil {
		t.Fatal(err)
	}
	request := func(method, path, slug, token, body string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-Organization-Slug", slug)
		if token == super || token == staff {
			r.AddCookie(&http.Cookie{Name: adminCookieName(), Value: token})
		} else if token != "" {
			r.Header.Set("X-Fan-Session", token)
		}
		w := httptest.NewRecorder()
		rt.router.ServeHTTP(w, r)
		if w.Code != want {
			t.Errorf("%s %s: status %d, want %d (%s)", method, path, w.Code, want, w.Body.String())
		}
		return w
	}
	const fan = "/fan/fan-stories"
	const admin = "/admin/master/fan-stories"
	const enabled = `{"enabled":true}`
	const disabled = `{"enabled":false}`
	clubConfig := fmt.Sprintf("%s/organizations/%d", admin, ctx.OrganizationID)

	readState := func() (database.FanStoriesState, *fanStoriesDocuments) {
		t.Helper()
		var reply struct {
			database.FanStoriesState
			Documents *fanStoriesDocuments `json:"documents"`
		}
		decodeChatTest(t, request("GET", fan, ctx.OrganizationSlug, "session1", "", 200), &reply)
		return reply.FanStoriesState, reply.Documents
	}
	dashboard := func(query string) database.FanStoriesDashboard {
		t.Helper()
		var reply database.FanStoriesDashboard
		decodeChatTest(t, request("GET", admin+query, "", super, "", 200), &reply)
		return reply
	}

	request("GET", fan, ctx.OrganizationSlug, "", "", 401)
	request("GET", fan, other.Slug, "session1", "", 401)
	request("GET", admin, "", "", "", 401)
	request("GET", admin, "", staff, "", 403)
	request("PUT", admin+"/settings", "", staff, enabled, 403)
	request("PATCH", admin+"/enrollments/1", "", staff, "{}", 403)
	if state, docs := readState(); state.BannerVisible || docs != nil {
		t.Fatalf("banner enabled by default: %+v / %+v", state, docs)
	}
	request("PUT", clubConfig, "", super, enabled, 204)
	if state, _ := readState(); state.BannerVisible {
		t.Fatal("club flag bypassed the global flag")
	}
	request("PUT", admin+"/settings", "", super, enabled, 204)
	state, docs := readState()
	if !state.BannerVisible || docs == nil || docs.PrivacyVersion == "" || docs.ConsentVersion == "" {
		t.Fatalf("missing banner or legal documents: %+v / %+v", state, docs)
	}

	if _, err := rt.db.SQLConn().Exec(`UPDATE fan_profiles SET phone_verified_at=NULL WHERE nickname='Fan 2';
		UPDATE fan_profiles SET registration_pending=1 WHERE nickname='Fan 3';`); err != nil {
		t.Fatal(err)
	}
	var legacy database.FanStoriesState
	decodeChatTest(t, request("GET", fan, ctx.OrganizationSlug, "session2", "", 200), &legacy)
	if !legacy.BannerVisible {
		t.Fatal("a completed legacy profile with an authenticated session must see the banner")
	}
	request("GET", fan, ctx.OrganizationSlug, "session3", "", 401)
	request("POST", fan+"/signals", ctx.OrganizationSlug, "session1", `{"event":"fan_stories_banner_viewed"}`, 204)
	request("POST", fan+"/signals", ctx.OrganizationSlug, "session1", `{"event":"fan_stories_banner_clicked"}`, 204)
	request("POST", fan+"/signals", ctx.OrganizationSlug, "session1", `{"event":"fan_stories_not_now_clicked"}`, 204)
	request("POST", fan+"/signals", ctx.OrganizationSlug, "session1", `{"event":"fan_stories_joined"}`, 400)
	if state, _ := readState(); !state.BannerVisible || state.CanWithdraw {
		t.Fatalf("Not now altered the enrollment: %+v", state)
	}
	request("POST", fan, ctx.OrganizationSlug, "session1", `{"privacy_version":"older","consent_version":"older"}`, 409)
	accept := fmt.Sprintf(`{"privacy_version":%q,"consent_version":%q}`, docs.PrivacyVersion, docs.ConsentVersion)
	request("POST", fan, other.Slug, "session1", accept, 401)
	var repeats sync.WaitGroup
	for i := 0; i < 3; i++ {
		repeats.Add(1)
		go func() {
			defer repeats.Done()
			request("POST", fan, ctx.OrganizationSlug, "session1", accept, 204)
		}()
	}
	repeats.Wait()
	if state, _ := readState(); state.BannerVisible || !state.CanWithdraw {
		t.Fatalf("incorrect state after joining: %+v", state)
	}

	db := rt.db.SQLConn()
	var fanID int
	var privacy, consent string
	if err := db.QueryRow(`SELECT fan_id,privacy_version,consent_version FROM fan_stories_enrollments`).
		Scan(&fanID, &privacy, &consent); err != nil || privacy != docs.PrivacyVersion || consent != docs.ConsentVersion {
		t.Fatalf("consent audit record is incomplete: %q %q %v", privacy, consent, err)
	}
	if _, err := db.Exec(`INSERT INTO engagement_report_signals
		(event_id,signal_id,name,session_id,device_key,fan_id,occurred_at,metadata)
		VALUES (?,'game','game_completed','session','device',?,'2026-11-15T12:00:00Z','{}'),
			(?,'view','page_view','session','device',?,'2026-11-15T12:01:00Z','{}')`, eventID, fanID, eventID, fanID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`UPDATE votes SET user_id=? WHERE event_id=? AND device_id='device1'`, fanID, eventID); err != nil {
		t.Fatal(err)
	}

	result := dashboard("?q=Fan&status=available&sort=matches")
	if result.Total != 1 || result.Metrics.Viewed != 1 || result.Metrics.Clicked != 1 || result.Metrics.Joined != 1 ||
		result.Metrics.JoinRate == nil || *result.Metrics.JoinRate != 1 {
		t.Fatalf("incorrect deduplicated funnel: %+v", result)
	}
	item := result.Enrollments[0]
	if item.Nickname != "Fan 1" || item.Contact == "" || item.Matches != 1 || item.Interactions == nil || *item.Interactions != 1 || item.LastActivity == "" {
		t.Fatalf("incorrect profile or engagement: %+v", item)
	}
	if scoped := dashboard(fmt.Sprintf("?organization_id=%d", otherID)); scoped.Total != 0 || scoped.Metrics.Joined != 0 || scoped.Metrics.Viewed != 0 {
		t.Fatalf("another club leaked: %+v", scoped)
	}

	entryPath := fmt.Sprintf("%s/enrollments/%d", admin, item.ID)
	request("PATCH", entryPath, "", super, `{"revision":1,"status":"scheduled"}`, 422)
	request("PATCH", entryPath, "", super, `{"revision":1,"status":"interviewed","eligibility_confirmed":true,"notes":"Completata"}`, 204)
	request("PATCH", entryPath, "", super, `{"revision":1,"status":"not_selected"}`, 409)
	result = dashboard("?status=interviewed")
	if result.Metrics.Contacted != 1 || result.Metrics.Interviewed != 1 || !result.Enrollments[0].EligibilityConfirmed {
		t.Fatalf("milestones not persisted: %+v", result)
	}
	request("PUT", admin+"/settings", "", super, disabled, 204)
	if state, _ := readState(); !state.CanWithdraw {
		t.Fatal("withdrawal disappeared after disabling the feature")
	}
	request("DELETE", fan, ctx.OrganizationSlug, "session1", "", 204)
	request("DELETE", fan, ctx.OrganizationSlug, "session1", "", 204)
	request("PUT", admin+"/settings", "", super, enabled, 204)
	request("POST", fan, ctx.OrganizationSlug, "session1", accept, 409)
	request("PATCH", entryPath, "", super, `{"revision":3,"status":"available"}`, 409)

	result = dashboard("?status=withdrawn")
	if result.Total != 1 || result.Enrollments[0].Contact != "" || result.Enrollments[0].Notes != "" ||
		result.Metrics.Contacted != 1 || result.Metrics.Interviewed != 1 {
		t.Fatalf("incorrect withdrawal or historical milestones: %+v", result)
	}

	var payloads []map[string]interface{}
	client := &http.Client{Transport: votingTransport(func(r *http.Request) (*http.Response, error) {
		var payload map[string]interface{}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			return nil, err
		}
		payloads = append(payloads, payload)
		status := 200
		if len(payloads) == 1 {
			status = 503
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader("{}"))}, nil
	})}
	if err := flushFanStoriesCaptures(context.Background(), db, client, fanStoriesPostHogEndpoint, "test-project-token"); err == nil {
		t.Fatal("failed delivery was marked successful")
	}
	if err := flushFanStoriesCaptures(context.Background(), db, client, fanStoriesPostHogEndpoint, "test-project-token"); err != nil {
		t.Fatal(err)
	}
	if len(payloads) != 7 || payloads[0]["uuid"] != payloads[1]["uuid"] {
		t.Fatalf("delivery did not retry the same anonymous event: %v", payloads)
	}
	events := map[string]bool{}
	for _, payload := range payloads[1:] {
		props := payload["properties"].(map[string]interface{})
		if len(props) != 4 || props["organization_slug"] != ctx.OrganizationSlug || props["$process_person_profile"] != false ||
			payload["distinct_id"] != payload["uuid"] {
			t.Fatalf("unexpected analytics payload: %v", payload)
		}
		events[payload["event"].(string)] = true
	}
	if len(events) != 6 {
		t.Fatalf("expected all six events, got %v", events)
	}
}
