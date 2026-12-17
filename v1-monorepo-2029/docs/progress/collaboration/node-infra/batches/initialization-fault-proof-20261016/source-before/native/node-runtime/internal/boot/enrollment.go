// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
)

var ErrEnrollmentRequired = errors.New("infra: first explicit enrollment or prior complete enrollment binding required")
var ErrEnrollmentConfig = errors.New("infra: enrollment root or configuration mismatch")
var ErrEnrollmentIncomplete = errors.New("infra: incomplete enrollment binding; no automatic recreation")
var ErrEnrollmentHistory = errors.New("infra: enrolled initial journal image changed or missing")
var ErrEnrollmentKnownHistory = errors.New("infra: prior complete enrollment image hazard")
var ErrEnrollmentBusy = errors.New("infra: enrollment already owned")

const enrollmentIntentName = "infra-enrollment-intent-v1"
const enrollmentImageName = "infra-enrollment-image-v1"
const enrollmentJournalDir = "development-account-journal-v1"
const enrollmentJournalName = "accounts.log"

type EnrollmentBinding struct{ Namespace, BootstrapID, JournalID [32]byte }
type enrollmentIntent struct {
	first            record
	rootDev, rootIno uint64
	binding          EnrollmentBinding
	size             uint64
	hash             [32]byte
	existed          bool
	logDev, logIno   uint64
}
type enrollmentImage struct {
	intent                         enrollmentIntent
	dirDev, dirIno, logDev, logIno uint64
}
type EnrollmentHandle struct {
	core              *core
	intent            enrollmentIntent
	resumed, finished bool
}

func encodeEnrollment(e enrollmentIntent) []byte {
	b := make([]byte, 422)
	copy(b, "SFENRL01")
	binary.LittleEndian.PutUint16(b[8:10], 1)
	copy(b[10:221], encode(e.first))
	binary.LittleEndian.PutUint64(b[221:229], e.rootDev)
	binary.LittleEndian.PutUint64(b[229:237], e.rootIno)
	copy(b[237:269], e.binding.Namespace[:])
	copy(b[269:301], e.binding.BootstrapID[:])
	copy(b[301:333], e.binding.JournalID[:])
	binary.LittleEndian.PutUint64(b[333:341], e.size)
	copy(b[341:373], e.hash[:])
	if e.existed {
		b[373] = 1
	}
	binary.LittleEndian.PutUint64(b[374:382], e.logDev)
	binary.LittleEndian.PutUint64(b[382:390], e.logIno)
	sum := sha256.Sum256(b[:390])
	copy(b[390:], sum[:])
	return b
}
func decodeEnrollment(b []byte) (e enrollmentIntent, err error) {
	if len(b) != 422 || string(b[:8]) != "SFENRL01" || binary.LittleEndian.Uint16(b[8:10]) != 1 || b[373] > 1 {
		return e, ErrEnrollmentIncomplete
	}
	sum := sha256.Sum256(b[:390])
	if !bytes.Equal(sum[:], b[390:]) {
		return e, ErrEnrollmentIncomplete
	}
	e.first, err = decodeIdentity(b[10:221])
	if err != nil {
		return e, ErrEnrollmentIncomplete
	}
	e.rootDev = binary.LittleEndian.Uint64(b[221:229])
	e.rootIno = binary.LittleEndian.Uint64(b[229:237])
	copy(e.binding.Namespace[:], b[237:269])
	copy(e.binding.BootstrapID[:], b[269:301])
	copy(e.binding.JournalID[:], b[301:333])
	e.size = binary.LittleEndian.Uint64(b[333:341])
	copy(e.hash[:], b[341:373])
	e.existed = b[373] == 1
	e.logDev = binary.LittleEndian.Uint64(b[374:382])
	e.logIno = binary.LittleEndian.Uint64(b[382:390])
	if e.rootIno == 0 || e.binding.Namespace == [32]byte{} || e.binding.BootstrapID == [32]byte{} || e.binding.JournalID == [32]byte{} || e.size < 138 || e.size > 64<<20 || e.hash == [32]byte{} || e.existed && e.logIno == 0 || !e.existed && (e.logDev != 0 || e.logIno != 0) {
		return enrollmentIntent{}, ErrEnrollmentIncomplete
	}
	return e, nil
}
func encodeEnrollmentImage(e enrollmentImage) []byte {
	b := make([]byte, 496)
	copy(b, "SFENIM01")
	binary.LittleEndian.PutUint16(b[8:10], 1)
	copy(b[10:432], encodeEnrollment(e.intent))
	for i, v := range []uint64{e.dirDev, e.dirIno, e.logDev, e.logIno} {
		binary.LittleEndian.PutUint64(b[432+i*8:], v)
	}
	sum := sha256.Sum256(b[:464])
	copy(b[464:], sum[:])
	return b
}
func decodeEnrollmentImage(b []byte) (e enrollmentImage, err error) {
	if len(b) != 496 || string(b[:8]) != "SFENIM01" || binary.LittleEndian.Uint16(b[8:10]) != 1 {
		return e, ErrEnrollmentIncomplete
	}
	sum := sha256.Sum256(b[:464])
	if !bytes.Equal(sum[:], b[464:]) {
		return e, ErrEnrollmentIncomplete
	}
	e.intent, err = decodeEnrollment(b[10:432])
	if err != nil {
		return e, err
	}
	e.dirDev = binary.LittleEndian.Uint64(b[432:440])
	e.dirIno = binary.LittleEndian.Uint64(b[440:448])
	e.logDev = binary.LittleEndian.Uint64(b[448:456])
	e.logIno = binary.LittleEndian.Uint64(b[456:464])
	if e.dirIno == 0 || e.logIno == 0 {
		return enrollmentImage{}, ErrEnrollmentIncomplete
	}
	return e, nil
}

func (s *Session) BeginDevelopmentEnrollment(root string, binding EnrollmentBinding, requested bool) (*EnrollmentHandle, error) {
	if s == nil || s.core == nil {
		return nil, ErrClosed
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.replayUsable(); err != nil {
		return nil, err
	}
	if c.enrollment != nil {
		return nil, ErrEnrollmentBusy
	}
	_, found, err := c.loadReplay()
	if err != nil {
		return nil, err
	}
	if found {
		return nil, ErrReplayCAS
	}
	h, err := beginEnrollment(c, root, binding, requested)
	if err != nil {
		return nil, err
	}
	c.enrollment = h
	return h, nil
}
func (h *EnrollmentHandle) Resumed() bool { return h != nil && h.resumed }
func (h *EnrollmentHandle) Seal() error {
	if h == nil || h.core == nil {
		return ErrClosed
	}
	c := h.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.enrollment != h || h.finished {
		return ErrEnrollmentBusy
	}
	if err := c.replayUsable(); err != nil {
		return err
	}
	err := sealEnrollment(c, h)
	if errors.Is(err, ErrUnknown) {
		return c.stopPersistence(faultEnrollment, c.current, err)
	}
	return err
}
func (h *EnrollmentHandle) Commit(point ReplayPoint) error {
	if h == nil || h.core == nil {
		return ErrClosed
	}
	c := h.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.enrollment != h || h.finished {
		return ErrEnrollmentBusy
	}
	if err := c.replayUsable(); err != nil {
		return err
	}
	if !point.valid() {
		return ErrReplayPoint
	}
	if point.JournalID != h.intent.binding.JournalID || point.BootstrapID != h.intent.binding.BootstrapID || point.FileBytes != h.intent.size || point.FileHash != h.intent.hash {
		return ErrEnrollmentHistory
	}
	if err := verifyEnrollmentImage(c.guard, h.intent); err != nil {
		if errors.Is(err, ErrUnknown) {
			return c.stopPersistence(faultEnrollment, c.current, err)
		}
		return err
	}
	_, exists, err := c.loadReplay()
	if err != nil {
		return err
	}
	if exists {
		return ErrReplayCAS
	}
	if err := atStage(c.enrollmentObserver, "enrollment_before_point"); err != nil {
		return c.stopPersistence(faultEnrollment, c.current, err)
	}
	if err := c.persistReplay(ReplayPoint{}, false, point); err != nil {
		return err
	}
	if err := atStage(c.enrollmentObserver, "enrollment_point_ack"); err != nil {
		return c.stopPersistence(faultEnrollment, c.current, err)
	}
	h.finished = true
	c.enrollment = nil
	return nil
}

func (s *Session) HasDevelopmentEnrollment() (bool, error) {
	if s == nil || s.core == nil {
		return false, ErrClosed
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.replayUsable(); err != nil {
		return false, err
	}
	return enrollmentPresent(c.guard)
}
func (h *EnrollmentHandle) Close() {
	if h == nil || h.core == nil {
		return
	}
	c := h.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.enrollment == h {
		c.enrollment = nil
	}
	h.finished = true
}

// Internal node consumer reports an observed development-journal IO/Close error.
// This cannot authorize transactions and exposes no injected IO or reset option.
func (s *Session) ReportDevelopmentFailure(cause error) error {
	if cause == nil {
		return nil
	}
	if s == nil || s.core == nil {
		return errors.Join(ErrClosed, cause)
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return errors.Join(ErrClosed, cause)
	}
	return c.stopPersistence(faultEnrollment, c.current, cause)
}
