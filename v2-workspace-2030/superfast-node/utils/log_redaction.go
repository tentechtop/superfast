package utils

import (
	"log/slog"
	"strings"
)

func sensitiveLogKey(key string) bool {
	key = strings.ToLower(strings.ReplaceAll(strings.ReplaceAll(key, "-", "_"), " ", "_"))
	switch key {
	case "password", "passwd", "secret", "private_key", "privatekey", "private_key_base64", "mnemonic", "seed", "seed_base64", "authorization", "token", "access_token", "refresh_token", "pairing_token", "request_body":
		return true
	}
	return strings.HasSuffix(key, "_seed") || strings.HasSuffix(key, "_password") || strings.HasSuffix(key, "_private_key")
}

func redactLogAttr(_ []string, attr slog.Attr) slog.Attr {
	if attr.Key == slog.SourceKey {
		_, builtin := attr.Value.Any().(*slog.Source)
		if !builtin {
			attr.Key = "event_source"
		}
	}
	if sensitiveLogKey(attr.Key) {
		return slog.String(attr.Key, "[REDACTED]")
	}
	if attr.Value.Kind() == slog.KindAny {
		switch value := attr.Value.Any().(type) {
		case map[string]any:
			attr.Value = slog.AnyValue(redactLogMap(value, 0))
		case map[string]string:
			copy := make(map[string]string, len(value))
			for k, v := range value {
				if sensitiveLogKey(k) {
					v = "[REDACTED]"
				}
				copy[k] = v
			}
			attr.Value = slog.AnyValue(copy)
		}
	}
	return attr
}
func redactLogMap(value map[string]any, depth int) map[string]any {
	copy := make(map[string]any, len(value))
	for k, v := range value {
		if sensitiveLogKey(k) {
			copy[k] = "[REDACTED]"
			continue
		}
		if nested, ok := v.(map[string]any); ok {
			if depth >= 8 {
				copy[k] = "[DEPTH_LIMIT]"
			} else {
				copy[k] = redactLogMap(nested, depth+1)
			}
			continue
		}
		copy[k] = v
	}
	return copy
}
