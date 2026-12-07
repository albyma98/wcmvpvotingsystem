package founder

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"os"
	"regexp"
	"strings"
	"unicode"
)

type OrgLabel struct {
	Name string `json:"name,omitempty"`
	Slug string `json:"slug,omitempty"`
}

// Labels are optional and must be vetted by the owner of the configuration.
// Database-provided names and slugs are never copied into MCP responses.
type Config struct {
	Organizations map[int64]OrgLabel `json:"organizations"`
	Teams         map[int64]string   `json:"teams,omitempty"`
}

var slugPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,62}$`)

func ReadConfig(path string) (Config, error) {
	var cfg Config
	f, err := os.Open(path)
	if err != nil {
		return cfg, err
	}
	defer f.Close()
	const limit = 64 * 1024
	raw, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || len(raw) > limit || decodeObject(raw, &cfg) != nil {
		return cfg, errors.New("invalid founder configuration")
	}
	return cfg, cfg.validate()
}

func (c Config) validate() error {
	if len(c.Organizations) == 0 || len(c.Organizations) > 256 || len(c.Teams) > 512 {
		return errors.New("configuration must allow at least one organization and stay within the catalog limits")
	}
	for id, label := range c.Organizations {
		if id <= 0 || !validLabel(label.Name) || (label.Slug != "" && !slugPattern.MatchString(label.Slug)) {
			return errors.New("invalid organization ID or approved label")
		}
	}
	for id, label := range c.Teams {
		if id <= 0 || !validLabel(label) {
			return errors.New("invalid team ID or approved label")
		}
	}
	return nil
}

func validLabel(s string) bool {
	if len(s) > 96 || strings.TrimSpace(s) != s {
		return false
	}
	for _, r := range s {
		if !unicode.IsLetter(r) && !unicode.IsDigit(r) && !strings.ContainsRune(" .-'’&", r) {
			return false
		}
	}
	return true
}

func decodeObject(raw []byte, target any) error {
	raw = bytes.TrimSpace(raw)
	if len(raw) == 0 || raw[0] != '{' || !json.Valid(raw) {
		return errors.New("expected a JSON object")
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	return decoder.Decode(target)
}
