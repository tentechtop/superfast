// Package runtime exposes process facts, never simulated chain facts.
package runtime

import (
	"crypto/rand"
	"encoding/hex"
	"os"
	"runtime"
	"strconv"
	"time"

	"superfast.local/node/internal/contract"
)

const SoftwareVersion = "0.0.1-dev"

type Service struct {
	started    time.Time
	instanceID string
}

func New() (*Service, error) {
	var id [32]byte
	if _, err := rand.Read(id[:]); err != nil {
		return nil, err
	}
	return &Service{started: time.Now(), instanceID: hex.EncodeToString(id[:])}, nil
}

func (s *Service) Snapshot() contract.RuntimeStatus {
	return contract.RuntimeStatus{
		ApiVersion:      "superfast.runtime.v1",
		SoftwareVersion: SoftwareVersion,
		InstanceId:      s.instanceID,
		Process: contract.RuntimeStatusProcess{
			Pid: os.Getpid(), StartedAt: s.started.UTC().Format(time.RFC3339Nano),
			UptimeMs: strconv.FormatInt(time.Since(s.started).Milliseconds(), 10),
			Os:       runtime.GOOS, Arch: runtime.GOARCH,
		},
		Chain:        nil,
		Capabilities: contract.RuntimeStatusCapabilities{},
	}
}
