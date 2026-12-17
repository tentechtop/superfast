import React from 'react';
import { HDPathType } from './HDPathTypeButton';
import { InitAccounts } from './LedgerManager';
export declare const MAX_ACCOUNT_COUNT = 50;
export interface SettingData {
    type?: HDPathType;
    startNo: number;
}
export declare const DEFAULT_SETTING_DATA: SettingData;
interface Props {
    onConfirm?: (data: SettingData) => void;
    initAccounts?: InitAccounts;
    initSettingData?: SettingData;
    brand?: string;
}
export declare const AdvancedSettings: React.FC<Props>;
export {};
