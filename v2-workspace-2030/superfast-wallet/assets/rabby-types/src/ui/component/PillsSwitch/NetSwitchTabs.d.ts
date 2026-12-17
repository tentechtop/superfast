/// <reference types="react" />
import { PillsSwitchProps } from '@/ui/component/PillsSwitch';
declare const NetTypes: {
    readonly mainnet: "Mainnets";
    readonly testnet: "Testnets";
};
export type NetSwitchTabsKey = keyof typeof NetTypes;
type OptionType = {
    key: NetSwitchTabsKey;
    label: string;
};
type SwitchTabProps = Omit<PillsSwitchProps<OptionType[]>, 'options'>;
export declare function useSwitchNetTab(options?: {
    hideTestnetTab?: boolean;
}): {
    isShowTestnet: boolean;
    selectedTab: "testnet" | "mainnet";
    onTabChange: (key: OptionType['key']) => void;
};
declare function NetSwitchTabs(props: SwitchTabProps): JSX.Element;
declare namespace NetSwitchTabs {
    var ApprovalsPage: (props: SwitchTabProps) => JSX.Element;
}
export default NetSwitchTabs;
