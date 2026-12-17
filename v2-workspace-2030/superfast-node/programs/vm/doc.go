// Package vmprogram adapts native account authorization to EVM1 / Solidity.
//
// The asset, stake pool, stablecoin, fundraiser, RWA, reward and market wire
// codecs remain for archived account/transaction decoding and read-only RPC
// identification. Their ProgramData helpers reproduce historic identity bytes;
// they cannot be deployed or executed by this package. No native syscall or
// cross-program invocation interpreter is linked into the EVM execution path.
package vmprogram
