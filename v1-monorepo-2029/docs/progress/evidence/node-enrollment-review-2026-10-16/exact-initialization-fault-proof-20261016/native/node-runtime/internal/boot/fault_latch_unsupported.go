//go:build !linux

package boot

import "errors"

type faultLatchIO struct{}

func checkFaultLatch(directoryGuard) error { return ErrUnsupported }
func saveTerminalFault(directoryGuard, record, faultKind, error, *faultLatchIO, stageObserver) error {
	return errors.Join(ErrUnknown, ErrUnsupported)
}
