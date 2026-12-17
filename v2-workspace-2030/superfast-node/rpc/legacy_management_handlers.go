package rpc

import (
	"context"
	"encoding/json"
	"fmt"
)

func treasuryTransferHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		transferBackend, ok := backend.(TreasuryTransferBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		destination, lamports, rpcError := parseAddressAmount(values, "treasuryTransfer")
		if rpcError != nil {
			return nil, rpcError
		}
		signature, err := transferBackend.TreasuryTransfer(ctx, destination, lamports)
		if err != nil {
			return nil, internalError(fmt.Sprintf("treasury transfer: %v", err))
		}
		return TransactionSubmitResult{Signature: signature}, nil
	}
}

func transferHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		transferBackend, ok := backend.(TransferBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		if len(values) < 3 {
			return nil, invalidParamsError("transfer requires source seed, destination, lamports")
		}
		sourceSeed, rpcError := parseStringParam(values[0], "transfer source seed")
		if rpcError != nil {
			return nil, rpcError
		}
		destination, rpcError := parseStringParam(values[1], "transfer destination")
		if rpcError != nil {
			return nil, rpcError
		}
		lamports, rpcError := parseUint64Param(values[2], "transfer lamports")
		if rpcError != nil {
			return nil, rpcError
		}
		signature, err := transferBackend.Transfer(ctx, sourceSeed, destination, lamports)
		if err != nil {
			return nil, internalError(fmt.Sprintf("transfer: %v", err))
		}
		return TransactionSubmitResult{Signature: signature}, nil
	}
}

func registerValidatorHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		joinBackend, ok := backend.(ValidatorJoinBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		if len(values) < 5 {
			return nil, invalidParamsError("registerValidator requires staker seed, validator seed, consensus seed, peer id, stake lamports")
		}
		stakerSeed, rpcError := parseStringParam(values[0], "registerValidator staker seed")
		if rpcError != nil {
			return nil, rpcError
		}
		validatorSeed, rpcError := parseStringParam(values[1], "registerValidator validator seed")
		if rpcError != nil {
			return nil, rpcError
		}
		consensusSeed, rpcError := parseStringParam(values[2], "registerValidator consensus seed")
		if rpcError != nil {
			return nil, rpcError
		}
		peerID, rpcError := parseStringParam(values[3], "registerValidator peer id")
		if rpcError != nil {
			return nil, rpcError
		}
		stakeLamports, rpcError := parseUint64Param(values[4], "registerValidator stake lamports")
		if rpcError != nil {
			return nil, rpcError
		}
		signature, err := joinBackend.RegisterValidator(ctx, stakerSeed, validatorSeed, consensusSeed, peerID, stakeLamports)
		if err != nil {
			return nil, internalError(fmt.Sprintf("register validator: %v", err))
		}
		return TransactionSubmitResult{Signature: signature}, nil
	}
}

func registerValidatorIdentityHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		joinBackend, ok := backend.(ValidatorJoinBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		parsedParams, rpcError := parseRegisterValidatorIdentityParams(values)
		if rpcError != nil {
			return nil, rpcError
		}
		signature, err := joinBackend.RegisterValidatorIdentity(ctx,
			parsedParams.StakerSeed,
			parsedParams.ValidatorAddress,
			parsedParams.ConsensusPublicKey,
			parsedParams.BLSPublicKey,
			parsedParams.PeerID,
			parsedParams.StakeLamports,
		)
		if err != nil {
			return nil, internalError(fmt.Sprintf("register validator identity: %v", err))
		}
		return TransactionSubmitResult{Signature: signature}, nil
	}
}

func stakeHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		joinBackend, ok := backend.(ValidatorJoinBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		stakerSeed, validatorAddress, lamports, rpcError := parseSeedValidatorAmount(values, "stake")
		if rpcError != nil {
			return nil, rpcError
		}
		signature, err := joinBackend.Stake(ctx, stakerSeed, validatorAddress, lamports)
		if err != nil {
			return nil, internalError(fmt.Sprintf("stake: %v", err))
		}
		return TransactionSubmitResult{Signature: signature}, nil
	}
}

func unstakeHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		joinBackend, ok := backend.(ValidatorJoinBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		if len(values) < 4 {
			return nil, invalidParamsError("unstake requires staker seed, validator address, lamports, unlock epoch")
		}
		stakerSeed, validatorAddress, lamports, rpcError := parseSeedValidatorAmount(values[:3], "unstake")
		if rpcError != nil {
			return nil, rpcError
		}
		unlockEpoch, rpcError := parseUint64Param(values[3], "unstake unlock epoch")
		if rpcError != nil {
			return nil, rpcError
		}
		signature, err := joinBackend.Unstake(ctx, stakerSeed, validatorAddress, lamports, unlockEpoch)
		if err != nil {
			return nil, internalError(fmt.Sprintf("unstake: %v", err))
		}
		return TransactionSubmitResult{Signature: signature}, nil
	}
}

func slashValidatorHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		punishmentBackend, ok := backend.(PunishmentBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		stakerSeed, validatorAddress, lamports, rpcError := parseSeedValidatorAmount(values, "slashValidator")
		if rpcError != nil {
			return nil, rpcError
		}
		signature, err := punishmentBackend.SlashValidator(ctx, stakerSeed, validatorAddress, lamports)
		if err != nil {
			return nil, internalError(fmt.Sprintf("slash validator: %v", err))
		}
		return TransactionSubmitResult{Signature: signature}, nil
	}
}

func jailValidatorHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		punishmentBackend, ok := backend.(PunishmentBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		if len(values) < 3 {
			return nil, invalidParamsError("jailValidator requires staker seed, validator address, jail until epoch")
		}
		stakerSeed, rpcError := parseStringParam(values[0], "jailValidator staker seed")
		if rpcError != nil {
			return nil, rpcError
		}
		validatorAddress, rpcError := parseStringParam(values[1], "jailValidator validator address")
		if rpcError != nil {
			return nil, rpcError
		}
		jailUntilEpoch, rpcError := parseUint64Param(values[2], "jailValidator jail until epoch")
		if rpcError != nil {
			return nil, rpcError
		}
		signature, err := punishmentBackend.JailValidator(ctx, stakerSeed, validatorAddress, jailUntilEpoch)
		if err != nil {
			return nil, internalError(fmt.Sprintf("jail validator: %v", err))
		}
		return TransactionSubmitResult{Signature: signature}, nil
	}
}
