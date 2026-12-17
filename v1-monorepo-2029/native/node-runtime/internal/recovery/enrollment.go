package recovery

import (
	"errors"

	signedjournal "superfast.local/node/account-signed-journal-candidate"
	"superfast.local/node/infra-runtime/internal/boot"
)

func enrollmentBinding(file File) (boot.EnrollmentBinding, error) {
	base, journal, err := signedjournal.DevelopmentIdentity(file.Namespace, file.Given)
	if err != nil {
		return boot.EnrollmentBinding{}, ErrConfig
	}
	return boot.EnrollmentBinding{Namespace: file.Namespace, BootstrapID: base, JournalID: journal}, nil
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
