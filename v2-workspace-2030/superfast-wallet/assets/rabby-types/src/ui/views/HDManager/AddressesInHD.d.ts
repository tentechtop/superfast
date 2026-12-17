import React from 'react';
import { Props as AccountListProps } from './AccountList';
import { SettingData } from './AdvancedSettings';
interface Props extends AccountListProps {
    setting: SettingData;
}
export declare const AddressesInHD: React.FC<Props>;
export {};
