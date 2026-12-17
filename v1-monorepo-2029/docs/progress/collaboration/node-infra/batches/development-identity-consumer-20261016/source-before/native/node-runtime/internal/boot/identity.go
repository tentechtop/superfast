// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"errors"
	"os"
)

var (
	ErrIdentity = errors.New("infra: incomplete, missing or mismatched local initialization identity; no automatic reset")
	ErrLocked   = errors.New("infra: data root already owned")
)

const identityName = "infra-identity-v1"
const completionName = "infra-initialized-v1"
const identityKey = "superfast/infra/identity/v1"

type initialization struct {
	first                     record
	pending, emptyKV, resumed bool
}

// Private fault/process seam. Public Open cannot accept an observer.
type stageObserver func(string) error

// Private initialization fault seam; production entry points always pass nil.
type initializationHooks struct {
	identity, completion *faultLatchIO
	mkdir                func(string, string, os.FileMode) error
	syncDir              func(string, string) error
	faultIO              *faultLatchIO
	faultObserver        stageObserver
}

func (c *core) stopInitialization(cause error) error {
	c.unknown = true
	if c.faultTried {
		c.terminalErr = errors.Join(c.terminalErr, ErrUnknown, cause)
		return c.terminalErr
	}
	c.faultTried = true
	err := saveInitializationFault(c.guard, c.current, cause, c.faultIO, c.faultObserver)
	c.terminalErr = errors.Join(c.terminalErr, err)
	return err
}

func atStage(observer stageObserver, stage string) error {
	if observer != nil {
		if err := observer(stage); err != nil {
			return errors.Join(ErrUnknown, err)
		}
	}
	return nil
}

func decodeIdentity(raw []byte) (record, error) {
	r, err := decode(raw)
	if err != nil || r.Boot != 1 || r.Clean {
		return record{}, ErrIdentity
	}
	return r, nil
}
