package mobilepilot

import (
	"context"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync/atomic"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"golang.org/x/time/rate"
)

const (
	maxRequestBytes = 16 * 1024
	maxConnections  = 32
	requestBudget   = 5 * time.Second
)

var publicHost = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$`)

func ValidHost(host string) bool { return len(host) <= 253 && publicHost.MatchString(host) }

const ResourceMetadataPath = "/.well-known/oauth-protected-resource/mcp"

type endpoint struct {
	host, challenge string
	authorize       func(*http.Request) bool
	discovery       http.Handler
	audit           *log.Logger
	preAuth         *rate.Limiter
	founder         *rate.Limiter
	overloadAudit   *rate.Limiter
	inFlight        chan struct{}
	next            http.Handler
}

func newEndpoint(host, credentials string, audit *log.Logger, next http.Handler) *endpoint {
	return NewProtectedEndpoint(host, `Bearer realm="abx-mobile-pilot"`, func(r *http.Request) bool {
		return bearerAllowed(credentials, r.Header.Values("Authorization"), time.Now())
	}, nil, audit, next)
}

// NewProtectedEndpoint applies the same admission controls to both mobile services.
func NewProtectedEndpoint(host, challenge string, authorize func(*http.Request) bool, discovery http.Handler, audit *log.Logger, next http.Handler) *endpoint {
	return &endpoint{
		host: host, challenge: challenge, authorize: authorize, discovery: discovery, audit: audit,
		preAuth: rate.NewLimiter(2, 24), founder: rate.NewLimiter(1, 12),
		overloadAudit: rate.NewLimiter(1, 1),
		inFlight:      make(chan struct{}, 4), next: next,
	}
}

func (e *endpoint) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	w.Header().Set("Cache-Control", "no-store")
	outcome := "authenticated"
	defer func() {
		// Sample overload events so the logs cannot amplify a request flood.
		if outcome == "overloaded" && !e.overloadAudit.Allow() {
			return
		}
		component := "mobile_pilot"
		if e.discovery != nil {
			component = "mobile_access"
		}
		e.audit.Printf("component=%s outcome=%s duration_ms=%d", component, outcome, time.Since(start).Milliseconds())
	}()

	if !e.preAuth.Allow() {
		outcome = "overloaded"
		retry(w, http.StatusTooManyRequests)
		return
	}
	path := r.URL.EscapedPath()
	discovery := e.discovery != nil && path == ResourceMetadataPath
	if (!strings.EqualFold(r.Host, e.host) && !strings.EqualFold(r.Host, e.host+":443")) ||
		(path != "/mcp" && !discovery) || r.URL.ForceQuery || r.URL.RawQuery != "" {
		outcome = "route_rejected"
		http.NotFound(w, r)
		return
	}
	origins := r.Header.Values("Origin")
	if len(origins) > 0 && (len(origins) != 1 ||
		(origins[0] != "https://"+e.host && origins[0] != "https://"+e.host+":443")) {
		outcome = "origin_rejected"
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	if discovery {
		outcome = "discovery"
		e.discovery.ServeHTTP(w, r)
		return
	}
	if !e.authorize(r) {
		outcome = "unauthorized"
		w.Header().Set("WWW-Authenticate", e.challenge)
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	if !e.founder.Allow() {
		outcome = "overloaded"
		retry(w, http.StatusTooManyRequests)
		return
	}
	if r.Method != http.MethodPost {
		outcome = "method_rejected"
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}
	if r.ContentLength > maxRequestBytes {
		outcome = "body_too_large"
		http.Error(w, "Request Entity Too Large", http.StatusRequestEntityTooLarge)
		return
	}
	if r.Header.Get("Content-Encoding") != "" {
		outcome = "encoding_rejected"
		http.Error(w, "Unsupported Media Type", http.StatusUnsupportedMediaType)
		return
	}
	select {
	case e.inFlight <- struct{}{}:
		defer func() { <-e.inFlight }()
	default:
		outcome = "overloaded"
		retry(w, http.StatusServiceUnavailable)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), requestBudget)
	defer cancel()
	e.next.ServeHTTP(w, r.WithContext(ctx))
}

func retry(w http.ResponseWriter, code int) {
	w.Header().Set("Retry-After", "1")
	http.Error(w, http.StatusText(code), code)
}

// Serve runs HTTP exclusively on the Unix socket. The directory is provisioned
// for this process and mounted read-only in Caddy. Exit closes the listener,
// including on an expired graceful shutdown.
func Serve(ctx context.Context, socket, host, credentials string, audit *log.Logger, server *mcp.Server) error {
	if !ValidHost(host) {
		return errors.New("invalid pilot hostname")
	}
	return ServeUnix(ctx, socket, newEndpoint(host, credentials, audit, Streamable(server)))
}

func Streamable(server *mcp.Server) http.Handler {
	return mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, &mcp.StreamableHTTPOptions{
		Stateless:                    true,
		JSONResponse:                 true,
		MaxRequestBodyBytes:          maxRequestBytes,
		PropagateRequestCancellation: true,
	})
}

func ServeUnix(ctx context.Context, socket string, handler http.Handler) error {
	listener, err := net.ListenUnix("unix", &net.UnixAddr{Name: socket, Net: "unix"})
	if err != nil {
		return err
	}
	defer listener.Close()
	if err := os.Chmod(socket, 0o660); err != nil {
		return err
	}
	var connections atomic.Int32
	httpServer := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 2 * time.Second,
		ReadTimeout:       4 * time.Second,
		WriteTimeout:      8 * time.Second,
		IdleTimeout:       15 * time.Second,
		MaxHeaderBytes:    8 * 1024,
		ErrorLog:          log.New(io.Discard, "", 0),
		ConnState: func(conn net.Conn, state http.ConnState) {
			switch state {
			case http.StateNew:
				if connections.Add(1) > maxConnections {
					conn.Close()
				}
			case http.StateClosed, http.StateHijacked:
				connections.Add(-1)
			}
		},
	}
	done := make(chan error, 1)
	go func() { done <- httpServer.Serve(listener) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 6*time.Second)
		defer cancel()
		if err := httpServer.Shutdown(shutdown); err != nil {
			httpServer.Close()
			<-done
			return err
		}
		<-done
		return nil
	}
}
