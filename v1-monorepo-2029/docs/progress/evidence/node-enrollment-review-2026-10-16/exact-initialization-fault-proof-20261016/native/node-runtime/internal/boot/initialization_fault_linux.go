//go:build linux

package boot

import (
	"errors"
	"os"
	"path/filepath"
)

func initializationMkdir(h *initializationHooks, phase, path string, mode os.FileMode) error {
	if h != nil && h.mkdir != nil {
		return h.mkdir(phase, path, mode)
	}
	return os.Mkdir(path, mode)
}
func initializationSync(h *initializationHooks, phase, path string) error {
	if h != nil && h.syncDir != nil {
		return h.syncDir(phase, path)
	}
	return syncDirectory(path)
}

// This proof is solely a validator for saving a terminal fault. It cannot make
// an incomplete runtime guard usable or authorize any DB/initialization write.
func initializationFaultValidator(g directoryGuard) (func() error, error) {
	if err := g.checkRoot(); err != nil {
		return nil, err
	}
	if _, err := decodeIdentity(encode(g.first)); err != nil {
		return nil, err
	}
	intent, info, err := readIdentity(filepath.Join(g.root, identityName), false)
	if err != nil || g.intentInfo == nil || intent != g.first || !os.SameFile(info, g.intentInfo) {
		return nil, errors.Join(ErrIdentity, err)
	}
	var kv, seal os.FileInfo
	if _, err := os.Lstat(g.kv); err == nil {
		kv, err = privateDirectory(g.kv)
		if err != nil || g.kvInfo != nil && !os.SameFile(kv, g.kvInfo) {
			return nil, ErrPath
		}
	} else if !errors.Is(err, os.ErrNotExist) || g.kvInfo != nil {
		return nil, ErrPath
	}
	sealPath := filepath.Join(g.root, completionName)
	if _, err := os.Lstat(sealPath); err == nil {
		if g.completionAttempted && g.sealInfo == nil {
			return nil, ErrIdentity
		}
		var r record
		r, seal, err = readIdentity(sealPath, false)
		if err != nil || r != g.first || g.sealInfo != nil && !os.SameFile(seal, g.sealInfo) || kv == nil {
			return nil, errors.Join(ErrIdentity, err)
		}
	} else if !errors.Is(err, os.ErrNotExist) || g.sealInfo != nil || !g.pending && g.kvInfo != nil {
		return nil, ErrIdentity
	}
	validate := func() error {
		if err := g.checkRoot(); err != nil {
			return err
		}
		r, now, err := readIdentity(filepath.Join(g.root, identityName), false)
		if err != nil || r != g.first || !os.SameFile(now, g.intentInfo) {
			return ErrIdentity
		}
		if kv == nil {
			if _, err := os.Lstat(g.kv); !errors.Is(err, os.ErrNotExist) {
				return ErrPath
			}
		} else {
			now, err := privateDirectory(g.kv)
			if err != nil || !os.SameFile(now, kv) {
				return ErrPath
			}
		}
		if seal == nil {
			if _, err := os.Lstat(sealPath); !errors.Is(err, os.ErrNotExist) {
				return ErrIdentity
			}
		} else {
			r, now, err := readIdentity(sealPath, false)
			if err != nil || r != g.first || !os.SameFile(now, seal) {
				return ErrIdentity
			}
		}
		return nil
	}
	if err := validate(); err != nil {
		return nil, err
	}
	return validate, nil
}

func saveInitializationFault(g directoryGuard, attempt record, cause error, ops *faultLatchIO, observer stageObserver) error {
	validate, err := initializationFaultValidator(g)
	if err != nil {
		return errors.Join(ErrUnknown, cause, ErrFaultSave, err)
	}
	return errors.Join(ErrUnknown, cause, writeFaultLatchChecked(g, attempt, faultBoot, ops, observer, validate))
}
