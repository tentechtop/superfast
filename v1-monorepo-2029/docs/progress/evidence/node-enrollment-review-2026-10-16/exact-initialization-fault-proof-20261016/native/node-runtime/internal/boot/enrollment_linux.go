//go:build linux

package boot

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"io"
	"os"
	"path/filepath"
	"syscall"
)

func enrollmentHeader(g directoryGuard, b EnrollmentBinding) []byte {
	raw := make([]byte, 138)
	copy(raw, "SFDLOG01")
	binary.LittleEndian.PutUint16(raw[8:10], 1)
	copy(raw[10:42], g.first.Network.NetworkID[:])
	copy(raw[42:74], g.first.Network.ChainIDLE[:])
	copy(raw[74:106], g.first.Network.GenesisHash[:])
	copy(raw[106:], b.JournalID[:])
	return raw
}
func readEnrollmentFile(g directoryGuard, name string, size int, sync bool) ([]byte, error) {
	f, info, err := openReplayFile(filepath.Join(g.root, name))
	if err != nil {
		return nil, errors.Join(ErrEnrollmentIncomplete, err)
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, int64(size)+1))
	if err != nil || info.Size() != int64(size) || len(b) != size {
		return nil, errors.Join(ErrEnrollmentIncomplete, err)
	}
	if sync {
		if err := errors.Join(f.Sync(), syncDirectory(g.root)); err != nil {
			return nil, errors.Join(ErrUnknown, err)
		}
	}
	if err := f.Close(); err != nil {
		return nil, errors.Join(ErrUnknown, err)
	}
	return b, nil
}
func writeEnrollmentFile(c *core, name, stage string, b []byte) (result error) {
	if err := c.guard.check(); err != nil {
		return err
	}
	open := func(p string) (faultFile, error) {
		fd, err := syscall.Open(p, syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
		if err != nil {
			return nil, err
		}
		return os.NewFile(uintptr(fd), "enrollment-create"), nil
	}
	syncDir := syncDirectory
	if ops := c.enrollmentIO; ops != nil {
		if ops.open != nil {
			open = ops.open
		}
		if ops.syncDir != nil {
			syncDir = ops.syncDir
		}
	}
	f, err := open(filepath.Join(c.guard.root, name))
	if err != nil {
		return err
	}
	closed := false
	defer func() {
		if !closed {
			result = errors.Join(result, f.Close())
		}
	}()
	if err := atStage(c.enrollmentObserver, stage+"_opened"); err != nil {
		return err
	}
	n, err := f.Write(b)
	if err != nil || n != len(b) {
		return errors.Join(err, io.ErrShortWrite)
	}
	if err := atStage(c.enrollmentObserver, stage+"_written"); err != nil {
		return err
	}
	if err := errors.Join(f.Sync(), syncDir(c.guard.root)); err != nil {
		return err
	}
	err = f.Close()
	closed = true
	if err != nil {
		return err
	}
	if err := c.guard.check(); err != nil {
		return err
	}
	got, err := readEnrollmentFile(c.guard, name, len(b), false)
	if err != nil || !bytes.Equal(got, b) {
		return errors.Join(ErrEnrollmentIncomplete, err)
	}
	return atStage(c.enrollmentObserver, stage+"_synced")
}
func enrollmentProbe(g directoryGuard, b EnrollmentBinding) (uint64, [32]byte, uint64, uint64, error) {
	f, info, err := openReplayFile(filepath.Join(g.root, enrollmentJournalDir, enrollmentJournalName))
	if err != nil {
		return 0, [32]byte{}, 0, 0, errors.Join(ErrEnrollmentHistory, err)
	}
	defer f.Close()
	if info.Size() < 138 || info.Size() > 64<<20 {
		return 0, [32]byte{}, 0, 0, ErrEnrollmentHistory
	}
	header := make([]byte, 138)
	if _, err := io.ReadFull(f, header); err != nil || !bytes.Equal(header, enrollmentHeader(g, b)) {
		return 0, [32]byte{}, 0, 0, ErrEnrollmentConfig
	}
	hash := sha256.New()
	hash.Write(header)
	n, err := io.Copy(hash, io.LimitReader(f, info.Size()+1))
	if err != nil || n != info.Size()-138 {
		return 0, [32]byte{}, 0, 0, errors.Join(ErrEnrollmentHistory, err)
	}
	after, err := f.Stat()
	if err != nil || after.Size() != info.Size() || after.ModTime() != info.ModTime() {
		return 0, [32]byte{}, 0, 0, ErrEnrollmentHistory
	}
	var sum [32]byte
	copy(sum[:], hash.Sum(nil))
	st := info.Sys().(*syscall.Stat_t)
	if err := f.Close(); err != nil {
		return 0, [32]byte{}, 0, 0, errors.Join(ErrUnknown, err)
	}
	return uint64(info.Size()), sum, uint64(st.Dev), st.Ino, nil
}
func beginEnrollment(c *core, root string, binding EnrollmentBinding, requested bool) (*EnrollmentHandle, error) {
	g := c.guard
	if root != g.root || binding.Namespace == [32]byte{} || binding.BootstrapID == [32]byte{} || binding.JournalID == [32]byte{} {
		return nil, ErrEnrollmentConfig
	}
	if _, err := os.Lstat(filepath.Join(root, enrollmentIntentName)); err == nil {
		raw, err := readEnrollmentFile(g, enrollmentIntentName, 422, false)
		if err != nil {
			if errors.Is(err, ErrUnknown) {
				return nil, c.stopPersistence(faultEnrollment, c.current, err)
			}
			return nil, err
		}
		e, err := decodeEnrollment(raw)
		if err != nil {
			return nil, err
		}
		st := g.rootInfo.Sys().(*syscall.Stat_t)
		if e.first != g.first || e.rootDev != uint64(st.Dev) || e.rootIno != st.Ino || e.binding != binding {
			return nil, ErrEnrollmentConfig
		}
		if _, err := readEnrollmentFile(g, enrollmentIntentName, 422, true); err != nil {
			return nil, c.stopPersistence(faultEnrollment, c.current, err)
		}
		if err := verifyEnrollmentImage(g, e); err != nil {
			if errors.Is(err, ErrUnknown) {
				return nil, c.stopPersistence(faultEnrollment, c.current, err)
			}
			if errors.Is(err, ErrEnrollmentHistory) {
				return nil, errors.Join(ErrEnrollmentKnownHistory, err)
			}
			return nil, err
		}
		return &EnrollmentHandle{core: c, intent: e, resumed: true}, nil
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, ErrEnrollmentIncomplete
	}
	if !requested || c.current.Boot != 1 {
		return nil, ErrEnrollmentRequired
	}
	if _, err := os.Lstat(filepath.Join(root, enrollmentImageName)); !errors.Is(err, os.ErrNotExist) {
		return nil, ErrEnrollmentIncomplete
	}
	st := g.rootInfo.Sys().(*syscall.Stat_t)
	e := enrollmentIntent{first: g.first, rootDev: uint64(st.Dev), rootIno: st.Ino, binding: binding, size: 138, hash: sha256.Sum256(enrollmentHeader(g, binding))}
	dir := filepath.Join(root, enrollmentJournalDir)
	if _, err := os.Lstat(dir); err == nil {
		if _, err := privateDirectory(dir); err != nil {
			return nil, ErrEnrollmentHistory
		}
		var err error
		e.size, e.hash, e.logDev, e.logIno, err = enrollmentProbe(g, binding)
		if err != nil {
			return nil, err
		}
		e.existed = true
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, ErrEnrollmentHistory
	}
	if err := atStage(c.enrollmentObserver, "enrollment_before_intent"); err != nil {
		return nil, err
	}
	if err := writeEnrollmentFile(c, enrollmentIntentName, "enrollment_intent", encodeEnrollment(e)); err != nil {
		return nil, c.stopPersistence(faultEnrollment, c.current, err)
	}
	if !e.existed {
		if err := os.Mkdir(dir, 0700); err != nil {
			return nil, c.stopPersistence(faultEnrollment, c.current, err)
		}
		if err := syncDirectory(root); err != nil {
			return nil, c.stopPersistence(faultEnrollment, c.current, err)
		}
	}
	if err := atStage(c.enrollmentObserver, "enrollment_directory"); err != nil {
		return nil, c.stopPersistence(faultEnrollment, c.current, err)
	}
	return &EnrollmentHandle{core: c, intent: e}, nil
}
func sealEnrollment(c *core, h *EnrollmentHandle) error {
	if h.resumed {
		return verifyEnrollmentImage(c.guard, h.intent)
	}
	g, e := c.guard, h.intent
	info, err := privateDirectory(filepath.Join(g.root, enrollmentJournalDir))
	if err != nil {
		return err
	}
	size, hash, dev, ino, err := enrollmentProbe(g, e.binding)
	if err != nil {
		if errors.Is(err, ErrEnrollmentConfig) {
			return ErrEnrollmentHistory
		}
		return err
	}
	if size != e.size || hash != e.hash || e.existed && (dev != e.logDev || ino != e.logIno) {
		return ErrEnrollmentHistory
	}
	st := info.Sys().(*syscall.Stat_t)
	image := enrollmentImage{intent: e, dirDev: uint64(st.Dev), dirIno: st.Ino, logDev: dev, logIno: ino}
	if err := writeEnrollmentFile(c, enrollmentImageName, "enrollment_image", encodeEnrollmentImage(image)); err != nil {
		return c.stopPersistence(faultEnrollment, c.current, err)
	}
	return nil
}
func verifyEnrollmentImage(g directoryGuard, e enrollmentIntent) error {
	raw, err := readEnrollmentFile(g, enrollmentImageName, 496, true)
	if err != nil {
		return err
	}
	image, err := decodeEnrollmentImage(raw)
	if err != nil || image.intent != e {
		return ErrEnrollmentIncomplete
	}
	dir, err := privateDirectory(filepath.Join(g.root, enrollmentJournalDir))
	if err != nil {
		return ErrEnrollmentHistory
	}
	st := dir.Sys().(*syscall.Stat_t)
	size, hash, dev, ino, err := enrollmentProbe(g, e.binding)
	if err != nil {
		if errors.Is(err, ErrEnrollmentConfig) {
			return ErrEnrollmentHistory
		}
		return err
	}
	if size != e.size || hash != e.hash || dev != image.logDev || ino != image.logIno || uint64(st.Dev) != image.dirDev || st.Ino != image.dirIno {
		return ErrEnrollmentHistory
	}
	return g.check()
}

func enrollmentPresent(g directoryGuard) (bool, error) {
	for _, name := range []string{enrollmentIntentName, enrollmentImageName} {
		_, err := os.Lstat(filepath.Join(g.root, name))
		if err == nil {
			return true, nil
		}
		if !errors.Is(err, os.ErrNotExist) {
			return false, err
		}
	}
	return false, nil
}
