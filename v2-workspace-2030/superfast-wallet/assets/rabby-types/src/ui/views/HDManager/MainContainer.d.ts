import React from 'react';
import { SettingData } from './AdvancedSettings';
interface Props {
    setting: SettingData;
    loading: boolean;
    HDName: string;
    firstFetchAccounts?: boolean;
    preventLoading?: boolean;
}
export declare const MainContainer: React.FC<Props>;
export {};
