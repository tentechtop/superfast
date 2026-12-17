/// <reference types="react" />
import { DrawerProps } from 'antd';
import { GasLevel, Tx, TxPushType } from 'background/service/openapi';
import BigNumber from 'bignumber.js';
import { Result } from '@rabby-wallet/rabby-security-engine';
export interface GasSelectorResponse extends GasLevel {
    gasLimit: number;
    nonce: number;
    maxPriorityFee: number;
}
interface GasSelectorProps {
    tx: Tx;
    gasLimit: string | undefined;
    gas: {
        gasCostUsd: number | string | BigNumber;
        gasCostAmount: number | string | BigNumber;
        success?: boolean;
        error?: null | {
            msg: string;
            code: number;
        };
    };
    version: 'v0' | 'v1' | 'v2';
    chainId: number;
    onChange(gas: GasSelectorResponse): void;
    isReady: boolean;
    recommendGasLimit: number | string | BigNumber;
    recommendNonce: number | string | BigNumber;
    nonce: string;
    disableNonce: boolean;
    noUpdate: boolean;
    gasList: GasLevel[];
    selectedGas: GasLevel | null;
    is1559: boolean;
    isHardware: boolean;
    isCancel: boolean;
    isSpeedUp: boolean;
    gasCalcMethod: (price: number) => Promise<{
        gasCostUsd: BigNumber;
        gasCostAmount: BigNumber;
    }>;
    disabled?: boolean;
    manuallyChangeGasLimit: boolean;
    errors: {
        code: number;
        msg: string;
        level?: 'warn' | 'danger' | 'forbidden';
    }[];
    engineResults?: Result[];
    nativeTokenBalance: string;
    gasPriceMedian: number | null;
    pushType?: TxPushType;
    gasMethod?: 'native' | 'gasAccount';
    onChangeGasMethod?(value: 'native' | 'gasAccount'): void;
    gasAccountCost?: {
        gas_account_cost: {
            total_cost: number;
            tx_cost: number;
            gas_cost: number;
            estimate_tx_cost: number;
        };
        is_gas_account: boolean;
        balance_is_enough: boolean;
        chain_not_support: boolean;
    };
    getContainer?: DrawerProps['getContainer'];
}
declare const GasSelectorHeader: ({ gasLimit, gas, chainId, onChange, isReady, recommendNonce, nonce, disableNonce, gasList, selectedGas: rawSelectedGas, is1559, isHardware, version, gasCalcMethod, disabled, engineResults, isCancel, isSpeedUp, nativeTokenBalance, gasPriceMedian, pushType, gasMethod, gasAccountCost, onChangeGasMethod, tx, getContainer, }: GasSelectorProps) => JSX.Element | null;
export default GasSelectorHeader;
