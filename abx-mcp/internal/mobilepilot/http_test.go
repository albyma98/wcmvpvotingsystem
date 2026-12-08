package mobilepilot

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/founder"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"golang.org/x/time/rate"
)

const (
	testHost = "pilot.example.test"
	testURL  = "http://" + testHost + "/mcp"
)

var testToken = strings.Repeat("12", 32)

func writeCredential(t *testing.T, path, key string, expires time.Time) {
	t.Helper()
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, []byte(fmt.Sprintf("%x %s\n", sha256.Sum256([]byte(key)), expires.Format(time.RFC3339))), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(tmp, path); err != nil {
		t.Fatal(err)
	}
}

func testRequest(key string) *http.Request {
	req := httptest.NewRequest(http.MethodPost, testURL, nil)
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	return req
}

func TestBearerRevocationAndExpiry(t *testing.T) {
	path := filepath.Join(t.TempDir(), "bearer")
	var logs bytes.Buffer
	handler := newEndpoint(testHost, path, log.New(&logs, "", 0), http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	check := func(req *http.Request, code int) {
		t.Helper()
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != code || (code == 401 && w.Header().Get("WWW-Authenticate") == "") {
			t.Fatalf("got %d, want %d", w.Code, code)
		}
	}
	now := time.Now()
	check(testRequest(testToken), 401)
	writeCredential(t, path, testToken, now.Add(time.Hour))
	check(testRequest(""), 401)
	check(testRequest(strings.Repeat("34", 32)), 401)
	check(testRequest(testToken), 204)
	duplicate := testRequest(testToken)
	duplicate.Header.Add("Authorization", "Bearer "+testToken)
	check(duplicate, 401)
	newKey := strings.Repeat("ab", 32)
	writeCredential(t, path, newKey, now.Add(time.Hour))
	check(testRequest(testToken), 401)
	check(testRequest(newKey), 204)
	writeCredential(t, path, newKey, now.Add(-time.Hour))
	check(testRequest(newKey), 401)
	if err := os.WriteFile(path, []byte("INVALID-DO-NOT-LOG"), 0o600); err != nil {
		t.Fatal(err)
	}
	check(testRequest(newKey), 401)
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	check(testRequest(newKey), 401)
	for _, forbidden := range []string{testToken, newKey, "INVALID-DO-NOT-LOG"} {
		if strings.Contains(logs.String(), forbidden) {
			t.Fatal("audit contains request or credential data")
		}
	}
}

func TestHTTPGuardsAndRateLimits(t *testing.T) {
	path := filepath.Join(t.TempDir(), "bearer")
	writeCredential(t, path, testToken, time.Now().Add(time.Hour))
	handler := newEndpoint(testHost, path, log.New(io.Discard, "", 0), http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, ok := r.Context().Deadline(); !ok {
			t.Error("missing request deadline")
		}
		w.WriteHeader(http.StatusNoContent)
	}))

	cases := []struct {
		name   string
		mutate func(*http.Request)
		want   int
	}{
		{"wrong host", func(r *http.Request) { r.Host = "other.example.test" }, 404},
		{"wrong path", func(r *http.Request) { r.URL.Path = "/internal" }, 404},
		{"query token", func(r *http.Request) { r.URL.RawQuery = "token=example" }, 404},
		{"bad origin", func(r *http.Request) { r.Header.Set("Origin", "https://other.example.test") }, 403},
		{"null origin", func(r *http.Request) { r.Header.Set("Origin", "null") }, 403},
		{"duplicate origin", func(r *http.Request) { r.Header["Origin"] = []string{"https://" + testHost, "https://" + testHost} }, 403},
		{"same origin", func(r *http.Request) { r.Header.Set("Origin", "https://"+testHost) }, 204},
		{"GET", func(r *http.Request) { r.Method = "GET" }, 405},
		{"DELETE", func(r *http.Request) { r.Method = "DELETE" }, 405},
		{"oversize", func(r *http.Request) { r.ContentLength = maxRequestBytes + 1 }, 413},
		{"compressed", func(r *http.Request) { r.Header.Set("Content-Encoding", "gzip") }, 415},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := testRequest(testToken)
			tc.mutate(req)
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			if w.Code != tc.want {
				t.Fatalf("status = %d, want %d", w.Code, tc.want)
			}
		})
	}
	handler.founder = rate.NewLimiter(0, 0)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, testRequest(testToken))
	if w.Code != 429 || w.Header().Get("Retry-After") != "1" {
		t.Fatalf("founder limit status = %d", w.Code)
	}
	handler.preAuth = rate.NewLimiter(0, 0)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, testRequest(""))
	if w.Code != 429 {
		t.Fatalf("pre-auth limit status = %d", w.Code)
	}
}

func TestHTTPConcurrencyBound(t *testing.T) {
	path := filepath.Join(t.TempDir(), "bearer")
	writeCredential(t, path, testToken, time.Now().Add(time.Hour))
	ready := make(chan struct{}, 4)
	release := make(chan struct{})
	handler := newEndpoint(testHost, path, log.New(io.Discard, "", 0), http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		ready <- struct{}{}
		<-release
		w.WriteHeader(http.StatusNoContent)
	}))
	statuses := make(chan int, 4)
	for range 4 {
		go func() {
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, testRequest(testToken))
			statuses <- w.Code
		}()
	}
	for range 4 {
		<-ready
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, testRequest(testToken))
	close(release)
	if w.Code != 503 {
		t.Fatalf("over capacity status = %d", w.Code)
	}
	for range 4 {
		if status := <-statuses; status != 204 {
			t.Fatalf("admitted request status = %d", status)
		}
	}
}

type authorizedTransport struct{ inner http.RoundTripper }

func (a authorizedTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+testToken)
	return a.inner.RoundTrip(r)
}

func TestUnixStreamableHTTP(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the mobile pilot runs on Linux")
	}
	dir, err := os.MkdirTemp("", "abx-uds-")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	published := filepath.Join(dir, "snapshot")
	if err := BuildSnapshot(t.Context(), published); err != nil {
		t.Fatal(err)
	}
	store, err := Open(t.Context(), published)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	socket := filepath.Join(dir, "mcp.sock")
	credentials := filepath.Join(dir, "bearer")
	writeCredential(t, credentials, testToken, time.Now().Add(time.Hour))
	logger := log.New(io.Discard, "", 0)
	ctx, stop := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() { done <- Serve(ctx, socket, testHost, credentials, logger, founder.NewServer(store, logger)) }()
	defer func() {
		stop()
		if err := <-done; err != nil {
			t.Error(err)
		}
	}()
	for deadline := time.Now().Add(time.Second); ; {
		info, err := os.Stat(socket)
		if err == nil && info.Mode().Perm() == 0o660 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("socket not ready")
		}
		time.Sleep(5 * time.Millisecond)
	}

	transport := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", socket)
	}}
	defer transport.CloseIdleConnections()
	httpClient := &http.Client{Transport: authorizedTransport{transport}, Timeout: 3 * time.Second}
	client := mcp.NewClient(&mcp.Implementation{Name: "pilot-test", Version: "1"}, nil)
	session, err := client.Connect(t.Context(), &mcp.StreamableClientTransport{
		Endpoint: testURL, HTTPClient: httpClient, DisableStandaloneSSE: true,
	}, &mcp.ClientSessionOptions{ProtocolVersion: "2025-11-25"})
	if err != nil {
		t.Fatal(err)
	}
	defer session.Close()
	catalog, err := session.ListTools(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, tool := range catalog.Tools {
		names = append(names, tool.Name)
	}
	want := []string{"get_event_status", "get_event_voting_summary", "get_matchday_kpis", "get_metric_series",
		"get_organization_overview", "get_report_coverage", "get_report_snapshot", "list_events", "list_organizations"}
	slices.Sort(names)
	if !slices.Equal(names, want) {
		t.Fatalf("catalog: %v", names)
	}

	cases := []struct {
		name      string
		input     map[string]any
		fragments []string
		isError   bool
	}{
		{"list_organizations", map[string]any{}, []string{`"name":"Club Sintetico Pilot"`}, false},
		{"list_events", map[string]any{"org_id": 1, "periodo": map[string]string{"from": "2025-03-01", "to": "2025-04-01"}}, []string{`"event_id":101`}, false},
		{"get_event_status", map[string]any{"org_id": 1, "event_id": 101}, []string{`"event_id":101`}, false},
		{"get_organization_overview", map[string]any{"org_id": 1}, []string{`"value":24`}, false},
		{"get_event_voting_summary", map[string]any{"org_id": 1, "event_id": 101, "group_by": "team"}, []string{`"value":24`, `"ballots":12`}, false},
		{"get_report_snapshot", map[string]any{"org_id": 1, "event_id": 101, "profile": "executive"}, []string{`"value":37`, `"status":"suppressed"`}, false},
		{"get_matchday_kpis", map[string]any{"org_id": 1, "event_id": 101, "sections": []string{"acquisition"}}, []string{`"value":40`, `"basis":"recalculated_offline"`}, false},
		{"get_report_coverage", map[string]any{"org_id": 1, "periodo": map[string]string{"from": "2025-03-01", "to": "2025-04-01"}}, []string{`"publishable_metrics":2`}, false},
		{"get_metric_series", map[string]any{"org_id": 1, "periodo": map[string]string{"from": "2025-03-01", "to": "2025-04-01"},
			"grain": "month", "metric_codes": []string{"mvp.ballots"}}, []string{`"status":"suppressed"`, `"eligible_events":2`}, false},
		{"get_event_status", map[string]any{"org_id": 2, "event_id": 201}, []string{`not_found`}, true},
		{"get_event_voting_summary", map[string]any{"org_id": 1, "event_id": 102}, []string{`"status":"suppressed"`}, false},
	}
	for i, tc := range cases {
		if i >= 6 {
			// The longer catalog probe must stay within the same founder budget as a client.
			time.Sleep(time.Second)
		}
		result, err := session.CallTool(t.Context(), &mcp.CallToolParams{Name: tc.name, Arguments: tc.input})
		if err != nil {
			t.Fatal(err)
		}
		raw, err := json.Marshal(result.StructuredContent)
		if err != nil {
			t.Fatal(err)
		}
		if result.IsError != tc.isError || !bytes.Contains(raw, []byte(`"data_source":"snapshot"`)) {
			t.Fatalf("%s: %s", tc.name, raw)
		}
		for _, fragment := range tc.fragments {
			if !bytes.Contains(raw, []byte(fragment)) {
				t.Fatalf("%s: wanted %s in %s", tc.name, fragment, raw)
			}
		}
	}

	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, testURL, strings.NewReader(strings.Repeat(" ", maxRequestBytes+1)))
	if err != nil {
		t.Fatal(err)
	}
	req.ContentLength = -1
	req.Header.Set("Accept", "application/json, text/event-stream")
	req.Header.Set("Content-Type", "application/json")
	resp, err := httpClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 413 {
		t.Fatalf("chunked oversize status = %d", resp.StatusCode)
	}
}
