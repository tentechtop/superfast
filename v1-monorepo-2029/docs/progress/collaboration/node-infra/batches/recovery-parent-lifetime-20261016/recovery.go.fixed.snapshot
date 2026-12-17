// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package recovery

import (
	"encoding/hex"
	"errors"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	signedjournal "superfast.local/node/account-signed-journal-candidate"
	"superfast.local/node/infra-runtime/internal/boot"
	"superfast.local/node/internal/protocol/accountjournal"
	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/durablelog"
)

var (
	ErrEnrollment = errors.New("recovery: explicit enrollment on the first boot is required")
	ErrHistory    = errors.New("recovery: missing, regressed or rewritten journal history")
	ErrClosed     = errors.New("recovery: session closed")
)

const JournalDirectory = "development-account-journal-v1"
const JournalName = "accounts.log"

type Status struct {
	Meaning            string `json:"meaning"`
	Trust              string `json:"trust"`
	JournalID          string `json:"journalId"`
	BootstrapID        string `json:"bootstrapId"`
	LocalStateID       string `json:"localStateId"`
	Revision           string `json:"revision"`
	AccountCount       int    `json:"accountCount"`
	FileBytes          string `json:"fileBytes"`
	FileHash           string `json:"fileHash"`
	Recovery           string `json:"recovery"`
	LocalDurable       bool   `json:"localDurable"`
	Finalized          bool   `json:"finalized"`
	ProductionAccepted bool   `json:"productionAccepted"`
	FundsAuthorized    bool   `json:"fundsAuthorized"`
}

type recoveryCore struct {
	mu       sync.Mutex
	journal  *signedjournal.Store
	status   Status
	closed   bool
	closeErr error
	storage  *boot.Session
}
type Session struct{ core *recoveryCore }

// Open reuses the complete signed-journal verifier/replayer, then checks that
// history extends the remembered prefix. It exposes no Submit or signing API.
func Open(root string, file File, enroll bool, storage *boot.Session) (session *Session, result error) {
	before, exists, err := storage.LoadReplayPoint()
	if err != nil {
		return nil, err
	}
	bootStatus, err := storage.Snapshot()
	if err != nil {
		return nil, err
	}
	network := file.Given.Scope.Network
	if file.Format != ConfigFormat || hex.EncodeToString(network.NetworkID[:]) != bootStatus.NetworkID || hex.EncodeToString(network.ChainIDLE[:]) != bootStatus.ChainIDLE || hex.EncodeToString(network.GenesisHash[:]) != bootStatus.GenesisHash {
		return nil, ErrConfig
	}
	if exists && enroll {
		return nil, ErrEnrollment
	}
	var enrollment *boot.EnrollmentHandle
	if !exists {
		binding, err := enrollmentBinding(file)
		if err != nil {
			return nil, err
		}
		enrollment, err = storage.BeginDevelopmentEnrollment(root, binding, enroll)
		if err != nil {
			return nil, enrollmentError(storage, err)
		}
		defer enrollment.Close()
	}
	// Reject a different supplied bootstrap before interpreting any journal
	// failure. A configuration typo must not become a permanent history HALT.
	if exists {
		base, err := accountjournal.DevelopmentBootstrapID(file.Namespace, file.Given)
		if err != nil || base != before.BootstrapID {
			return nil, ErrConfig
		}
		defer func() {
			if session == nil && (errors.Is(result, ErrHistory) || errors.Is(result, boot.ErrReplayHistory)) {
				if err := storage.HaltKnownHistory(); err != nil {
					result = errors.Join(result, err)
				} else {
					result = errors.Join(result, boot.ErrHalted)
				}
			}
		}()
	}
	if enrollment != nil && enrollment.Resumed() {
		defer func() {
			if session == nil && (errors.Is(result, ErrHistory) || errors.Is(result, boot.ErrEnrollmentHistory)) {
				if err := storage.HaltKnownHistory(); err != nil {
					result = errors.Join(result, err)
				} else {
					result = errors.Join(result, boot.ErrHalted)
				}
			}
		}()
	}
	dir, err := prepareJournalDirectory(root, false)
	if err != nil {
		if !errors.Is(err, ErrHistory) {
			return nil, storage.ReportDevelopmentFailure(err)
		}
		return nil, err
	}
	journalPath := filepath.Join(dir, JournalName)
	if exists || enrollment != nil && enrollment.Resumed() {
		if err := requireJournal(journalPath); err != nil {
			return nil, err
		}
	}
	j, err := signedjournal.OpenDevelopment(dir, JournalName, file.Namespace, file.Given, durablelog.DefaultLimits())
	if err != nil {
		if knownJournalHistoryFault(err) {
			return nil, errors.Join(ErrHistory, err)
		}
		var failure *signedjournal.Error
		if errors.As(err, &failure) && (failure.Code == "LOG_IO" || failure.Code == "LOG_INTERNAL" || failure.Code == "LOG_POISONED") {
			return nil, storage.ReportDevelopmentFailure(err)
		}
		return nil, err
	}
	defer func() {
		if session == nil {
			if err := j.Close(); err != nil {
				result = errors.Join(result, storage.ReportDevelopmentFailure(err))
			}
		}
	}()
	view, err := j.Snapshot()
	if err != nil {
		return nil, err
	}
	stateID, err := accountjournal.DevelopmentBootstrapID(file.Namespace, accountledger.DevelopmentState{Scope: view.Scope, Parameters: view.Parameters, Accounts: view.Accounts, FeeTotalLE: view.FeeTotalLE})
	if err != nil {
		return nil, err
	}
	point := boot.ReplayPoint{JournalID: view.JournalID, BootstrapID: view.BaseBootstrapID, StateID: stateID, Revision: view.Revision}
	point.FileBytes, point.FileHash, err = journalIdentity(journalPath, before, exists)
	if err != nil {
		return nil, err
	}
	mode := "enrolled"
	if exists {
		mode = "replayed_same_prefix"
		if point.Revision > before.Revision {
			mode = "replayed_extended_prefix"
		}
	}
	if enrollment != nil {
		if enrollment.Resumed() {
			mode = "resumed_enrollment"
		}
		if err := enrollment.Seal(); err != nil {
			return nil, enrollmentError(storage, err)
		}
	}
	next := &Session{core: &recoveryCore{journal: j, storage: storage, status: Status{
		Meaning: "development_signed_state_recovery", Trust: "unverified_development_state",
		JournalID: hex.EncodeToString(point.JournalID[:]), BootstrapID: hex.EncodeToString(point.BootstrapID[:]), LocalStateID: hex.EncodeToString(stateID[:]),
		Revision: strconv.FormatUint(point.Revision, 10), AccountCount: len(view.Accounts), FileBytes: strconv.FormatUint(point.FileBytes, 10), FileHash: hex.EncodeToString(point.FileHash[:]), Recovery: mode, LocalDurable: true,
	}}}
	if enrollment != nil {
		err = enrollment.Commit(point)
	} else {
		err = storage.CommitReplayPoint(before, exists, point)
	}
	if err != nil {
		return nil, err
	}
	return next, nil
}

func knownJournalHistoryFault(err error) bool {
	var e *signedjournal.Error
	if !errors.As(err, &e) || e == nil {
		return false
	}
	switch e.Code {
	case "LOG_PATH", "LOG_HEADER", "LOG_CORRUPT":
		return true
	}
	return strings.HasPrefix(e.Code, "REPLAY_") && e.Code != "REPLAY_INTERNAL"
}

// Snapshot refuses a stopped parent without closing the owned journal. A read
// overlapping parent termination may linearize at the parent's health check.
func (s *Session) Snapshot() (signedjournal.StateView, Status, error) {
	if s == nil || s.core == nil {
		return signedjournal.StateView{}, Status{}, ErrClosed
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return signedjournal.StateView{}, Status{}, ErrClosed
	}
	if _, err := c.storage.Snapshot(); err != nil {
		return signedjournal.StateView{}, Status{}, err
	}
	v, err := c.journal.Snapshot()
	if err != nil {
		return signedjournal.StateView{}, Status{}, err
	}
	return v, c.status, nil
}
func (s *Session) Close() error {
	if s == nil || s.core == nil {
		return nil
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return c.closeErr
	}
	c.closed = true
	c.closeErr = c.journal.Close()
	if c.closeErr != nil {
		c.closeErr = c.storage.ReportDevelopmentFailure(c.closeErr)
	}
	return c.closeErr
}
