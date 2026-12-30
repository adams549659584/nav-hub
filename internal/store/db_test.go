package store

import (
	"context"
	"encoding/json"
	"path/filepath"
	"testing"
)

func openTestDB(t *testing.T) *DB {
	t.Helper()
	dsn := "file:" + filepath.Join(t.TempDir(), "test.db") + "?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)"
	db, err := Open(dsn)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func TestLoadSettingsRawAndFallbacks(t *testing.T) {
	ctx := context.Background()
	db := openTestDB(t)

	// Missing settings row defaults to {}.
	cfg, err := db.LoadConfig(ctx)
	if err != nil {
		t.Fatalf("LoadConfig (empty): %v", err)
	}
	if string(cfg.Settings) != "{}" {
		t.Fatalf("expected {}, got %q", string(cfg.Settings))
	}

	cases := []struct {
		name    string
		payload string
		want    string
	}{
		{name: "valid object", payload: `{"siteTitle":"Nav","cols":6}`, want: `{"siteTitle":"Nav","cols":6}`},
		{name: "valid object with whitespace", payload: "  {\"a\":1} \n", want: `{"a":1}`},
		{name: "empty string", payload: "", want: "{}"},
		{name: "whitespace only", payload: "   \t\n", want: "{}"},
		{name: "null", payload: "null", want: "{}"},
		{name: "malformed json", payload: `{"broken":`, want: "{}"},
		{name: "json array", payload: `[1,2,3]`, want: "{}"},
		{name: "json string", payload: `"hello"`, want: "{}"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := db.sql.ExecContext(ctx,
				`INSERT INTO settings (id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`,
				tc.payload); err != nil {
				t.Fatalf("insert settings: %v", err)
			}
			got, err := db.LoadConfig(ctx)
			if err != nil {
				t.Fatalf("LoadConfig: %v", err)
			}
			if string(got.Settings) != tc.want {
				t.Fatalf("got settings %q, want %q", string(got.Settings), tc.want)
			}
			// Verify resulting SiteConfig always marshals cleanly.
			if _, err := json.Marshal(got); err != nil {
				t.Fatalf("json.Marshal(SiteConfig): %v", err)
			}
		})
	}
}

func TestSaveAndLoadConfigRoundTrip(t *testing.T) {
	ctx := context.Background()
	db := openTestDB(t)

	// Nil settings defaults to {}.
	if err := db.SaveConfig(ctx, &SiteConfig{
		Categories: []Category{{ID: 1, Code: "common", Name: "Common", Icon: "Star"}},
		Shortcuts:  []Shortcut{{ID: 1, CategoryIDs: []int64{1}, Name: "Go", URL: "https://go.dev"}},
		Settings:   nil,
	}); err != nil {
		t.Fatalf("SaveConfig(nil settings): %v", err)
	}
	loaded, err := db.LoadConfig(ctx)
	if err != nil {
		t.Fatalf("LoadConfig: %v", err)
	}
	if string(loaded.Settings) != "{}" {
		t.Fatalf("expected {}, got %q", string(loaded.Settings))
	}

	// Formatted JSON settings is compacted and round-trips cleanly.
	if err := db.SaveConfig(ctx, &SiteConfig{
		Categories: []Category{{ID: 1, Code: "common", Name: "Common", Icon: "Star"}},
		Shortcuts:  []Shortcut{{ID: 1, CategoryIDs: []int64{1}, Name: "Go", URL: "https://go.dev"}},
		Settings:   json.RawMessage("{\n  \"siteTitle\": \"My Hub\",\n  \"cols\": 5\n}"),
	}); err != nil {
		t.Fatalf("SaveConfig(valid settings): %v", err)
	}
	loaded, err = db.LoadConfig(ctx)
	if err != nil {
		t.Fatalf("LoadConfig: %v", err)
	}
	if string(loaded.Settings) != `{"siteTitle":"My Hub","cols":5}` {
		t.Fatalf("unexpected compacted settings: %q", string(loaded.Settings))
	}

	// Invalid settings returns an error.
	if err := db.SaveConfig(ctx, &SiteConfig{
		Categories: []Category{{ID: 1, Code: "common", Name: "Common", Icon: "Star"}},
		Settings:   json.RawMessage(`["not","an","object"]`),
	}); err == nil {
		t.Fatalf("expected error for non-object settings")
	}
}
