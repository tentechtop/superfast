package rpc

// Historical state remains queryable, but returning its bytecode as a current
// deployment template would advertise contracts the EVM-only runtime rejects.
func legacyOVMTemplateUnavailableError() *Error {
	return newError(CodeMethodUnavailable, "legacy OVM templates are disabled; a Solidity/EVM contract version is required")
}
