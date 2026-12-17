package recovery

import (
	"crypto/sha256"
	"encoding/binary"
	"errors"

	accountproof "superfast.local/node/account-proof-candidate"
	"superfast.local/node/infra-runtime/internal/boot"
	"superfast.local/node/internal/protocol/accountjournal"
)

func enrollmentBinding(file File) (boot.EnrollmentBinding, error) {
	base, err := accountjournal.DevelopmentBootstrapID(file.Namespace, file.Given)
	if err != nil {
		return boot.EnrollmentBinding{}, ErrConfig
	}
	// Exact existing signedjournal domain, verified again against its StateView.
	// No bootstrap/account/signature algorithm is implemented here.
	var domain [44]byte
	copy(domain[:8], "SFASJID1")
	binary.LittleEndian.PutUint16(domain[8:10], 1)
	binary.LittleEndian.PutUint16(domain[10:12], accountproof.SignatureSuite)
	copy(domain[12:], base[:])
	return boot.EnrollmentBinding{Namespace: file.Namespace, BootstrapID: base, JournalID: sha256.Sum256(domain[:])}, nil
}
func enrollmentError(storage *boot.Session, err error) error {
	if errors.Is(err, boot.ErrEnrollmentConfig) {
		return errors.Join(ErrConfig, err)
	}
	if errors.Is(err, boot.ErrEnrollmentRequired) {
		return errors.Join(ErrEnrollment, err)
	}
	if errors.Is(err, boot.ErrEnrollmentKnownHistory) {
		if stop := storage.HaltKnownHistory(); stop != nil {
			return errors.Join(err, stop)
		}
		return errors.Join(err, boot.ErrHalted)
	}
	return err
}
