package rpc

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestNotificationsExecuteWithoutResponse(t *testing.T) {
	for _, body := range []string{`{"jsonrpc":"2.0","method":"ping"}`, `[{"jsonrpc":"2.0","method":"ping"},{"jsonrpc":"2.0","method":"ping"}]`} {
		calls := 0
		router := NewRouter()
		_ = router.Register("ping", func(context.Context, json.RawMessage) (any, *Error) { calls++; return nil, nil })
		s := NewServer(ServerConfig{}, router)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/", bytes.NewBufferString(body)))
		if w.Code != http.StatusNoContent || w.Body.Len() != 0 || calls == 0 {
			t.Fatalf("notification: status=%d body=%s calls=%d", w.Code, w.Body.String(), calls)
		}
	}
}

func TestBatchSeparatesInvalidEntriesAndNotifications(t *testing.T) {
	router := NewRouter()
	_ = router.Register("ping", func(context.Context, json.RawMessage) (any, *Error) { return nil, nil })
	s := NewServer(ServerConfig{}, router)
	for _, body := range []string{`[]`, `[1,{"jsonrpc":"2.0","method":"ping"},{"jsonrpc":"2.0","id":7,"method":"ping"}]`} {
		out, err := HandleRawRequest(context.Background(), s.router, []byte(body), 32)
		if err != nil {
			t.Fatal(err)
		}
		if body == "[]" {
			var response Response
			if err := json.Unmarshal(out, &response); err != nil || response.Error == nil {
				t.Fatal("empty batch must return one error object")
			}
			continue
		}
		var responses []map[string]json.RawMessage
		if err := json.Unmarshal(out, &responses); err != nil {
			t.Fatal(err)
		}
		if len(responses) != 2 || string(responses[0]["id"]) != "null" || string(responses[1]["id"]) != "7" || string(responses[1]["result"]) != "null" {
			t.Fatalf("unexpected responses: %s", out)
		}
	}
}
