// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import "errors"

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
