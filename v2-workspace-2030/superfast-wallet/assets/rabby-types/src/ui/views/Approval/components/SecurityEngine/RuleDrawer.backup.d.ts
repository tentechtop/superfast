/// <reference types="react" />
import { RuleConfig, Level } from '@rabby-wallet/rabby-security-engine/dist/rules';
interface Props {
    selectRule: {
        ruleConfig: RuleConfig;
        value?: number | string | boolean;
        level?: Level;
        ignored: boolean;
    } | null;
    visible: boolean;
    onRuleEnableStatusChange(id: string, value: boolean): Promise<void>;
    onIgnore(id: string): void;
    onUndo(id: string): void;
    onClose(update: boolean): void;
}
declare const RuleDrawer: ({ visible, selectRule, onClose, onIgnore, onUndo, onRuleEnableStatusChange, }: Props) => JSX.Element;
export default RuleDrawer;
