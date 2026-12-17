package structure

// IsNativeTransferTransaction recognizes the bounded fixed transfer wire used
// by batch submission. It never proves a signature, balance or recent hash.
func IsNativeTransferTransaction(tx Transaction) bool {
	message, err := tx.SuperfastMessage()
	if err != nil || message.UsesAddressTable || len(message.AddressTableLookups) != 0 || len(message.AccountKeys) != 3 || len(message.Instructions) != 1 || message.Header.NumRequiredSignatures != 1 || message.Header.NumReadonlySignedAccounts != 0 || message.Header.NumReadonlyUnsignedAccounts != 1 || message.AccountKeys[2] != DefaultBuiltinProgramIDs.System {
		return false
	}
	instruction := message.Instructions[0]
	if instruction.ProgramIDIndex != 2 || len(instruction.AccountIndexes) != 2 || instruction.AccountIndexes[0] != 0 || instruction.AccountIndexes[1] != 1 {
		return false
	}
	decoded, err := UnmarshalSystemInstructionBinary(instruction.Data)
	return err == nil && decoded.Type == SystemInstructionTransfer && decoded.Transfer != nil && decoded.Transfer.Lamports > 0
}
