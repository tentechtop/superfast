//go:build !linux

package boot

func beginEnrollment(*core, string, EnrollmentBinding, bool) (*EnrollmentHandle, error) {
	return nil, ErrUnsupported
}
func sealEnrollment(*core, *EnrollmentHandle) error                { return ErrUnsupported }
func verifyEnrollmentImage(directoryGuard, enrollmentIntent) error { return ErrUnsupported }
func enrollmentPresent(directoryGuard) (bool, error)               { return false, ErrUnsupported }
