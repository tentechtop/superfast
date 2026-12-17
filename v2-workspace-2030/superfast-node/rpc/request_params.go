package rpc

import (
	"encoding/json"
)

type getBalanceParams struct {
	Address string `json:"address"`
}

type sendTransactionParams struct {
	EncodedTransaction string `json:"encodedTransaction"`
}

type getBlockParams struct {
	Slot uint64 `json:"slot"`
}

type registerValidatorIdentityParams struct {
	StakerSeed         string
	ValidatorAddress   string
	ConsensusPublicKey string
	BLSPublicKey       string
	PeerID             string
	StakeLamports      uint64
}

func parseCompleteValidatorPairingParams(params json.RawMessage) (ValidatorPairingCompleteRequest, *Error) {
	values, rpcError := parseParamsArray(params)
	if rpcError != nil {
		return ValidatorPairingCompleteRequest{}, rpcError
	}
	if len(values) != 1 {
		return ValidatorPairingCompleteRequest{}, invalidParamsError("completeValidatorPairing requires one request object")
	}
	request := ValidatorPairingCompleteRequest{}
	if err := json.Unmarshal(values[0], &request); err != nil {
		return ValidatorPairingCompleteRequest{}, invalidParamsError("completeValidatorPairing request must be an object")
	}
	if request.Token == "" ||
		request.StakerAddress == "" ||
		request.ValidatorAddress == "" ||
		request.ConsensusAddress == "" ||
		request.BLSPublicKey == "" ||
		request.NodePeerID == "" ||
		(request.Signature == "" && request.BootstrapStakerSignature == "") ||
		request.StakeLamports == 0 {
		return ValidatorPairingCompleteRequest{}, invalidParamsError("completeValidatorPairing has empty required fields")
	}
	return request, nil
}

func parseBootstrapRegisterValidatorParams(params json.RawMessage) (BootstrapValidatorRegistrationRequest, *Error) {
	values, rpcError := parseParamsArray(params)
	if rpcError != nil {
		return BootstrapValidatorRegistrationRequest{}, rpcError
	}
	if len(values) != 1 {
		return BootstrapValidatorRegistrationRequest{}, invalidParamsError("bootstrapRegisterValidator requires one registration object")
	}
	request := BootstrapValidatorRegistrationRequest{}
	if err := json.Unmarshal(values[0], &request); err != nil {
		return BootstrapValidatorRegistrationRequest{}, invalidParamsError("bootstrapRegisterValidator registration must be an object")
	}
	// 功能目的：允许空链 ID 发现模式；实现原因：引导节点负责绑定权威链，身份字段仍必须完整。
	if request.NodeName == "" ||
		request.PeerID == "" ||
		request.AdvertisedIP == "" ||
		request.AdvertisedPort == 0 ||
		request.StakerAddress == "" ||
		request.ValidatorAddress == "" ||
		request.ConsensusPublicKey == "" ||
		request.BLSPublicKeyBase64 == "" ||
		request.StakeLamports == 0 ||
		request.RegisteredAtUnixMilli == 0 ||
		request.StakerSignature == "" ||
		request.Signature == "" {
		return BootstrapValidatorRegistrationRequest{}, invalidParamsError("bootstrapRegisterValidator registration has empty required fields")
	}
	return request, nil
}

func parseGetBalanceParams(params json.RawMessage) (getBalanceParams, *Error) {
	values, rpcError := parseParamsArray(params)
	if rpcError != nil {
		return getBalanceParams{}, rpcError
	}
	if len(values) < 1 {
		return getBalanceParams{}, invalidParamsError("getBalance requires address")
	}
	var address string
	if err := json.Unmarshal(values[0], &address); err != nil || address == "" {
		return getBalanceParams{}, invalidParamsError("getBalance address must be a non-empty string")
	}
	return getBalanceParams{Address: address}, nil
}

func parseSendTransactionParams(params json.RawMessage) (sendTransactionParams, *Error) {
	values, rpcError := parseParamsArray(params)
	if rpcError != nil {
		return sendTransactionParams{}, rpcError
	}
	if len(values) < 1 {
		return sendTransactionParams{}, invalidParamsError("sendTransaction requires encoded transaction")
	}
	var encodedTransaction string
	if err := json.Unmarshal(values[0], &encodedTransaction); err != nil || encodedTransaction == "" {
		return sendTransactionParams{}, invalidParamsError("sendTransaction transaction must be a non-empty string")
	}
	return sendTransactionParams{EncodedTransaction: encodedTransaction}, nil
}

func parseGetBlockParams(params json.RawMessage) (getBlockParams, *Error) {
	values, rpcError := parseParamsArray(params)
	if rpcError != nil {
		return getBlockParams{}, rpcError
	}
	if len(values) < 1 {
		return getBlockParams{}, invalidParamsError("getBlock requires slot")
	}
	var slot uint64
	if err := json.Unmarshal(values[0], &slot); err != nil {
		return getBlockParams{}, invalidParamsError("getBlock slot must be an unsigned integer")
	}
	return getBlockParams{Slot: slot}, nil
}

func parseContractProgramsParams(params json.RawMessage) (int, *Error) {
	if len(params) == 0 || string(params) == "null" {
		return 0, nil
	}
	values, rpcError := parseParamsArray(params)
	if rpcError != nil {
		return 0, rpcError
	}
	if len(values) == 0 {
		return 0, nil
	}
	if len(values) > 1 {
		return 0, invalidParamsError("getContractPrograms accepts at most one limit parameter")
	}
	limit, rpcError := parseUint64Param(values[0], "getContractPrograms limit")
	if rpcError != nil {
		return 0, rpcError
	}
	if limit > uint64(^uint(0)>>1) {
		return 0, invalidParamsError("getContractPrograms limit is too large")
	}
	return int(limit), nil
}

func parseAssetStateParams(params json.RawMessage) (string, string, *Error) {
	values, rpcError := parseParamsArray(params)
	if rpcError != nil {
		return "", "", rpcError
	}
	if len(values) < 2 {
		return "", "", invalidParamsError("getAssetState requires program and owner")
	}
	if len(values) > 2 {
		return "", "", invalidParamsError("getAssetState accepts exactly program and owner")
	}
	program, rpcError := parseStringParam(values[0], "getAssetState program")
	if rpcError != nil {
		return "", "", rpcError
	}
	owner, rpcError := parseStringParam(values[1], "getAssetState owner")
	if rpcError != nil {
		return "", "", rpcError
	}
	return program, owner, nil
}

func parseNoParams(params json.RawMessage) *Error {
	if len(params) == 0 || string(params) == "null" {
		return nil
	}
	values, rpcError := parseParamsArray(params)
	if rpcError != nil {
		return rpcError
	}
	if len(values) != 0 {
		return invalidParamsError("method does not accept params")
	}
	return nil
}

func parseAddressAmount(values []json.RawMessage, method string) (string, uint64, *Error) {
	if len(values) < 2 {
		return "", 0, invalidParamsError(method + " requires address and lamports")
	}
	address, rpcError := parseStringParam(values[0], method+" address")
	if rpcError != nil {
		return "", 0, rpcError
	}
	lamports, rpcError := parseUint64Param(values[1], method+" lamports")
	if rpcError != nil {
		return "", 0, rpcError
	}
	return address, lamports, nil
}

func parseSeedValidatorAmount(values []json.RawMessage, method string) (string, string, uint64, *Error) {
	if len(values) < 3 {
		return "", "", 0, invalidParamsError(method + " requires staker seed, validator address, lamports")
	}
	stakerSeed, rpcError := parseStringParam(values[0], method+" staker seed")
	if rpcError != nil {
		return "", "", 0, rpcError
	}
	validatorAddress, rpcError := parseStringParam(values[1], method+" validator address")
	if rpcError != nil {
		return "", "", 0, rpcError
	}
	lamports, rpcError := parseUint64Param(values[2], method+" lamports")
	if rpcError != nil {
		return "", "", 0, rpcError
	}
	return stakerSeed, validatorAddress, lamports, nil
}

func parseRegisterValidatorIdentityParams(values []json.RawMessage) (registerValidatorIdentityParams, *Error) {
	if len(values) < 6 {
		return registerValidatorIdentityParams{}, invalidParamsError("registerValidatorIdentity requires staker seed, validator address, consensus public key, bls public key, peer id, stake lamports")
	}
	stakerSeed, rpcError := parseStringParam(values[0], "registerValidatorIdentity staker seed")
	if rpcError != nil {
		return registerValidatorIdentityParams{}, rpcError
	}
	validatorAddress, rpcError := parseStringParam(values[1], "registerValidatorIdentity validator address")
	if rpcError != nil {
		return registerValidatorIdentityParams{}, rpcError
	}
	consensusPublicKey, rpcError := parseStringParam(values[2], "registerValidatorIdentity consensus public key")
	if rpcError != nil {
		return registerValidatorIdentityParams{}, rpcError
	}
	blsPublicKey, rpcError := parseStringParam(values[3], "registerValidatorIdentity bls public key")
	if rpcError != nil {
		return registerValidatorIdentityParams{}, rpcError
	}
	peerID, rpcError := parseStringParam(values[4], "registerValidatorIdentity peer id")
	if rpcError != nil {
		return registerValidatorIdentityParams{}, rpcError
	}
	stakeLamports, rpcError := parseUint64Param(values[5], "registerValidatorIdentity stake lamports")
	if rpcError != nil {
		return registerValidatorIdentityParams{}, rpcError
	}
	return registerValidatorIdentityParams{
		StakerSeed:         stakerSeed,
		ValidatorAddress:   validatorAddress,
		ConsensusPublicKey: consensusPublicKey,
		BLSPublicKey:       blsPublicKey,
		PeerID:             peerID,
		StakeLamports:      stakeLamports,
	}, nil
}

func parseStringParam(value json.RawMessage, field string) (string, *Error) {
	var text string
	if err := json.Unmarshal(value, &text); err != nil || text == "" {
		return "", invalidParamsError(field + " must be a non-empty string")
	}
	return text, nil
}

func parseUint64Param(value json.RawMessage, field string) (uint64, *Error) {
	var number uint64
	if err := json.Unmarshal(value, &number); err != nil || number == 0 {
		return 0, invalidParamsError(field + " must be a positive unsigned integer")
	}
	return number, nil
}

func parseOptionalStringParam(value json.RawMessage, field string) (string, *Error) {
	var text string
	if err := json.Unmarshal(value, &text); err != nil {
		return "", invalidParamsError(field + " must be a string")
	}
	return text, nil
}

func parseParamsArray(params json.RawMessage) ([]json.RawMessage, *Error) {
	if len(params) == 0 || string(params) == "null" {
		return nil, invalidParamsError("params must be an array")
	}
	var values []json.RawMessage
	if err := json.Unmarshal(params, &values); err != nil {
		return nil, invalidParamsError("params must be an array")
	}
	return values, nil
}
