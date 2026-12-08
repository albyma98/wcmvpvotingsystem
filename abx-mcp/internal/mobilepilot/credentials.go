package mobilepilot

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"io"
	"os"
	"strings"
	"time"
)

const credentialFileLimit = 256

// bearerAllowed opens the current file on every request. Atomic replacement or
// removal from the credentials directory changes admission for the next request.
func bearerAllowed(path string, values []string, now time.Time) bool {
	if len(values) != 1 {
		return false
	}
	scheme, token, ok := strings.Cut(values[0], " ")
	if !ok || !strings.EqualFold(scheme, "Bearer") || len(token) != sha256.Size*2 {
		return false
	}
	if _, err := hex.DecodeString(token); err != nil {
		return false
	}

	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() {
		return false
	}
	file, err := os.Open(path)
	if err != nil {
		return false
	}
	defer file.Close()

	raw, err := io.ReadAll(io.LimitReader(file, credentialFileLimit+1))
	if err != nil || len(raw) > credentialFileLimit {
		return false
	}
	fields := strings.Fields(string(raw))
	if len(fields) != 2 || len(fields[0]) != sha256.Size*2 {
		return false
	}
	digest, err := hex.DecodeString(fields[0])
	if err != nil {
		return false
	}
	expires, err := time.Parse(time.RFC3339, fields[1])
	if err != nil || !now.Before(expires) {
		return false
	}
	got := sha256.Sum256([]byte(token))
	return subtle.ConstantTimeCompare(digest, got[:]) == 1
}
