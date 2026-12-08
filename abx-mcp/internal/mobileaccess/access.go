package mobileaccess

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/founder"
	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/mobilepilot"
	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

var versionName = regexp.MustCompile(`^[0-9]{8}T[0-9]{6}Z-[0-9]+$`)

type snapshots struct {
	root   string
	config founder.Config
	audit  *log.Logger

	mu      sync.RWMutex
	version string
	store   *founder.Store
	handler http.Handler
}

func (s *snapshots) refresh(ctx context.Context) (bool, error) {
	version, err := os.Readlink(filepath.Join(s.root, "latest"))
	if err != nil || !versionName.MatchString(version) {
		return false, errors.New("invalid published snapshot pointer")
	}
	s.mu.RLock()
	current := s.version
	s.mu.RUnlock()
	if version == current {
		return false, nil
	}
	dir := filepath.Join(s.root, version)
	if info, err := os.Lstat(dir); err != nil || !info.IsDir() {
		return false, errors.New("published snapshot directory not available")
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	store, err := founder.OpenHTTP(ctx, dir, s.config, snapshot.Analytics, snapshot.MobileMinimized)
	if err != nil {
		return false, err
	}
	handler := mobilepilot.Streamable(founder.NewServer(store, s.audit))
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.store != nil {
		s.store.Close()
	}
	s.version, s.store, s.handler = version, store, handler
	return true, nil
}

func (s *snapshots) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	s.handler.ServeHTTP(w, r)
}

func (s *snapshots) close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.store.Close()
}

func Serve(ctx context.Context, host, socket, authDir, root string, config founder.Config, oauth OAuth, audit *log.Logger) error {
	if !mobilepilot.ValidHost(host) {
		return errors.New("invalid mobile access hostname")
	}
	s := &snapshots{root: root, config: config, audit: audit}
	if _, err := s.refresh(ctx); err != nil {
		return errors.New("cannot open first published snapshot")
	}
	defer s.close()

	ctx, cancel := context.WithCancel(ctx)
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				updated, err := s.refresh(ctx)
				switch {
				case err != nil:
					audit.Print("snapshot_refresh=failed")
				case updated:
					audit.Print("snapshot_refresh=installed")
				}
			}
		}
	}()
	defer func() {
		cancel()
		<-finished
	}()

	origin := "https://" + host
	resource := origin + "/mcp"
	v := verifier{oauth, resource, filepath.Join(authDir, "jwks.json"), filepath.Join(authDir, "disabled")}
	challenge := `Bearer resource_metadata="` + origin + mobilepilot.ResourceMetadataPath + `", scope="` + scope + `"`
	discovery := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodHead {
			return
		}
		json.NewEncoder(w).Encode(map[string]any{
			"resource":                 resource,
			"authorization_servers":    []string{oauth.Issuer},
			"scopes_supported":         []string{scope},
			"bearer_methods_supported": []string{"header"},
		})
	})
	return mobilepilot.ServeUnix(ctx, socket, mobilepilot.NewProtectedEndpoint(host, challenge, v.allows, discovery, audit, s))
}
