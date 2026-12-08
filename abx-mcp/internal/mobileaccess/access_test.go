package mobileaccess

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"io"
	"log"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/founder"
	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/mobilepilot"
	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
	"github.com/golang-jwt/jwt/v5"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const host = "mcp.example.test"
const audience = "https://" + host + "/mcp"

var identity = OAuth{
	Issuer: "https://test.us.auth0.com/", ClientID: "claude-app", FounderID: "google-oauth2|founder",
}

func signingKey(t *testing.T, dir string) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	writeJWKS(t, dir, key)
	return key
}

func writeJWKS(t *testing.T, dir string, key *rsa.PrivateKey) {
	t.Helper()
	jwk := map[string]string{
		"kid": "test-key", "kty": "RSA", "alg": "RS256", "use": "sig",
		"n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()),
		"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes()),
	}
	data, err := json.Marshal(map[string]any{"keys": []any{jwk}})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "jwks.json"), data, 0o600); err != nil {
		t.Fatal(err)
	}
}

func accessToken(t *testing.T, key *rsa.PrivateKey, mutate func(*accessClaims)) string {
	t.Helper()
	now := time.Now()
	claims := accessClaims{
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer: identity.Issuer, Subject: identity.FounderID, Audience: jwt.ClaimStrings{audience},
			ExpiresAt: jwt.NewNumericDate(now.Add(time.Minute)), IssuedAt: jwt.NewNumericDate(now),
		},
		ClientID: identity.ClientID, Scope: scope,
	}
	if mutate != nil {
		mutate(&claims)
	}
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	token.Header["kid"] = "test-key"
	encoded, err := token.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return encoded
}

func TestAuth0FounderToken(t *testing.T) {
	dir := t.TempDir()
	key := signingKey(t, dir)
	v := verifier{identity, audience, filepath.Join(dir, "jwks.json"), filepath.Join(dir, "disabled")}
	request := func(token string) *http.Request {
		req := httptest.NewRequest(http.MethodPost, audience, nil)
		req.Header.Set("Authorization", "Bearer "+token)
		return req
	}
	good := request(accessToken(t, key, nil))
	if !v.allows(good) {
		t.Fatal("valid founder token denied")
	}
	cases := map[string]func(*accessClaims){
		"wrong subject":  func(c *accessClaims) { c.Subject = "google-oauth2|someone-else" },
		"wrong issuer":   func(c *accessClaims) { c.Issuer = "https://elsewhere.auth0.com/" },
		"wrong audience": func(c *accessClaims) { c.Audience = jwt.ClaimStrings{"https://other.example.test"} },
		"wrong client":   func(c *accessClaims) { c.ClientID = "another-client" },
		"wrong scope":    func(c *accessClaims) { c.Scope = scope + ":invalid" },
		"expired":        func(c *accessClaims) { c.ExpiresAt = jwt.NewNumericDate(time.Now().Add(-time.Hour)) },
		"missing expiry": func(c *accessClaims) { c.ExpiresAt = nil },
		"missing issue":  func(c *accessClaims) { c.IssuedAt = nil },
		"not yet valid":  func(c *accessClaims) { c.NotBefore = jwt.NewNumericDate(time.Now().Add(time.Hour)) },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			if v.allows(request(accessToken(t, key, mutate))) {
				t.Fatal("invalid token was accepted")
			}
		})
	}
	good.Header.Add("Authorization", good.Header.Get("Authorization"))
	if v.allows(good) {
		t.Fatal("duplicate authorization was accepted")
	}
	if err := os.WriteFile(v.disabled, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if v.allows(request(accessToken(t, key, nil))) {
		t.Fatal("disabled endpoint accepted a token")
	}
	if err := os.Remove(v.disabled); err != nil {
		t.Fatal(err)
	}
	second := signingKey(t, dir)
	if v.allows(request(accessToken(t, key, nil))) || !v.allows(request(accessToken(t, second, nil))) {
		t.Fatal("local signing key rotation did not take effect")
	}
}

func publishFixture(t *testing.T, root, version string, corrupt bool) {
	t.Helper()
	fixture := filepath.Join(t.TempDir(), "synthetic")
	if err := mobilepilot.BuildSnapshot(t.Context(), fixture); err != nil {
		t.Fatal(err)
	}
	if err := snapshot.CreateWithMetadata(t.Context(), filepath.Join(fixture, "arenaboostx.sqlite"),
		filepath.Join(root, version), nil, snapshot.Metadata{
			Profile: snapshot.Analytics, AnalyticsSchema: snapshot.AnalyticsVersion,
		}); err != nil {
		t.Fatal(err)
	}
	if corrupt {
		if err := os.WriteFile(filepath.Join(root, version, "manifest.json"), []byte("{}"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	tmp := filepath.Join(root, "candidate")
	if err := os.Symlink(version, tmp); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(tmp, filepath.Join(root, "latest")); err != nil {
		t.Fatal(err)
	}
}

func fixtureConfig() founder.Config {
	return founder.Config{Organizations: map[int64]founder.OrgLabel{
		1: {Name: "Club Sintetico Pilot"},
	}}
}

func TestSnapshotSwitchPreservesLastValid(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the mobile access service runs on Linux")
	}
	root := t.TempDir()
	audit := log.New(io.Discard, "", 0)
	s := &snapshots{root: root, config: fixtureConfig(), audit: audit}
	first, invalid, latest := "20261208T220000Z-1", "20261209T220000Z-2", "20261210T220000Z-3"
	publishFixture(t, root, first, false)
	if ok, err := s.refresh(t.Context()); !ok || err != nil {
		t.Fatal("initial snapshot failed:", err)
	}
	defer s.close()
	publishFixture(t, root, invalid, true)
	if ok, err := s.refresh(t.Context()); ok || err == nil || s.version != first {
		t.Fatal("broken snapshot replaced the reader")
	}
	publishFixture(t, root, latest, false)
	if ok, err := s.refresh(t.Context()); !ok || err != nil || s.version != latest {
		t.Fatal("valid snapshot did not replace the reader:", err)
	}
}

func TestOAuthDiscoveryAndStreamableHTTP(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the mobile access service runs on Linux")
	}
	dir, err := os.MkdirTemp("", "abx-access-")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	publishFixture(t, dir, "20261208T220000Z-1", false)
	key := signingKey(t, dir)
	socket := filepath.Join(dir, "mcp.sock")
	audit := log.New(io.Discard, "", 0)
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() { done <- Serve(ctx, host, socket, dir, dir, fixtureConfig(), identity, audit) }()
	defer func() {
		cancel()
		if err := <-done; err != nil {
			t.Error(err)
		}
	}()
	for deadline := time.Now().Add(2 * time.Second); ; {
		if _, err := os.Stat(socket); err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("socket not ready")
		}
		time.Sleep(10 * time.Millisecond)
	}

	tr := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", socket)
	}}
	defer tr.CloseIdleConnections()
	client := &http.Client{Transport: tr, Timeout: 3 * time.Second}
	base := "http://" + host
	unauthed, err := client.Get(base + "/mcp")
	if err != nil {
		t.Fatal(err)
	}
	unauthed.Body.Close()
	if unauthed.StatusCode != 401 || !strings.Contains(unauthed.Header.Get("WWW-Authenticate"), "https://"+host+mobilepilot.ResourceMetadataPath) {
		t.Fatal("missing MCP OAuth challenge")
	}
	discovery, err := client.Get(base + mobilepilot.ResourceMetadataPath)
	if err != nil {
		t.Fatal(err)
	}
	defer discovery.Body.Close()
	var metadata struct {
		Resource string   `json:"resource"`
		Issuers  []string `json:"authorization_servers"`
	}
	if err := json.NewDecoder(discovery.Body).Decode(&metadata); err != nil || discovery.StatusCode != 200 ||
		metadata.Resource != audience || len(metadata.Issuers) != 1 || metadata.Issuers[0] != identity.Issuer {
		t.Fatal("incorrect OAuth protected resource metadata")
	}

	body := []byte(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_organizations","arguments":{}}}`)
	req, err := http.NewRequest(http.MethodPost, base+"/mcp", bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer "+accessToken(t, key, nil))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	req.Header.Set("MCP-Protocol-Version", "2025-11-25")
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	result, err := io.ReadAll(resp.Body)
	if err != nil || resp.StatusCode != 200 || !bytes.Contains(result, []byte(`"name":"Club Sintetico Pilot"`)) {
		t.Fatalf("OAuth authenticated tool failed: %s (%v)", result, err)
	}
	t.Run("analytics_transport_parity", func(t *testing.T) {
		binary := os.Getenv("ABX_STDIO_TEST_BINARY")
		if binary == "" {
			t.Skip("set ABX_STDIO_TEST_BINARY to a local abx-mcp build")
		}
		cfg := filepath.Join(dir, "test-config.json")
		config, err := json.Marshal(fixtureConfig())
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(cfg, config, 0o600); err != nil {
			t.Fatal(err)
		}
		remote := mcp.NewClient(&mcp.Implementation{Name: "parity-test", Version: "1"}, nil)
		stdio, err := remote.Connect(t.Context(), &mcp.CommandTransport{
			Command: exec.Command(binary, "-snapshot", filepath.Join(dir, "20261208T220000Z-1"), "-config", cfg),
		}, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer stdio.Close()
		period := map[string]string{"from": "2025-03-01", "to": "2025-04-01"}
		tools := []*mcp.CallToolParams{
			{Name: "get_matchday_kpis", Arguments: map[string]any{"org_id": 1, "event_id": 101}},
			{Name: "get_report_coverage", Arguments: map[string]any{"org_id": 1, "periodo": period}},
			{Name: "get_metric_series", Arguments: map[string]any{"org_id": 1, "periodo": period,
				"metric_codes": []string{"mvp.ballots", "acquisition.managed_qr_conversion"}, "grain": "month"}},
		}
		for i, tool := range tools {
			local, err := stdio.CallTool(t.Context(), tool)
			if err != nil || local.IsError {
				t.Fatalf("stdio %s: %v", tool.Name, err)
			}
			params, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": i + 2, "method": "tools/call", "params": tool})
			if err != nil {
				t.Fatal(err)
			}
			req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, base+"/mcp", bytes.NewReader(params))
			if err != nil {
				t.Fatal(err)
			}
			req.Header = resp.Request.Header.Clone()
			reply, err := client.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			var body struct {
				Result struct {
					Structured map[string]any `json:"structuredContent"`
					IsError    bool           `json:"isError"`
				} `json:"result"`
			}
			err = json.NewDecoder(reply.Body).Decode(&body)
			reply.Body.Close()
			if err != nil || reply.StatusCode != http.StatusOK || body.Result.IsError || body.Result.Structured == nil {
				t.Fatalf("HTTP %s: status=%d err=%v", tool.Name, reply.StatusCode, err)
			}
			raw, err := json.Marshal(local.StructuredContent)
			if err != nil {
				t.Fatal(err)
			}
			var want map[string]any
			if err := json.Unmarshal(raw, &want); err != nil {
				t.Fatal(err)
			}
			delete(want, "read_at")
			delete(body.Result.Structured, "read_at")
			if !reflect.DeepEqual(want, body.Result.Structured) || want["snapshot_generation_id"] == "" {
				t.Fatalf("structured reply differs across transports for %s", tool.Name)
			}
		}
	})
}
