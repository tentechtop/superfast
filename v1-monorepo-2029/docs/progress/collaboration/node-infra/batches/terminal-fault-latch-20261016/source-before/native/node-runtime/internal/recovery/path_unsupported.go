//go:build !linux

package recovery

import "superfast.local/node/infra-runtime/internal/boot"

func prepareJournalDirectory(string, bool) (string, error) { return "", boot.ErrUnsupported }
func requireJournal(string) error                          { return boot.ErrUnsupported }
func journalIdentity(string, boot.ReplayPoint, bool) (uint64, [32]byte, error) {
	return 0, [32]byte{}, boot.ErrUnsupported
}
