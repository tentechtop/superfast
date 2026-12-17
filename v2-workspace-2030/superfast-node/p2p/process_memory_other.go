//go:build !linux && !windows

package p2p

// An unsupported OS reports unavailable as zero, never fabricated heap-as-RSS.
func processRSSBytes() uint64 { return 0 }
