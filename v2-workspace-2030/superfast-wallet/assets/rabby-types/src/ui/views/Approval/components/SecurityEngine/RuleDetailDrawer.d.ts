/// <reference types="react" />
import { RuleConfig } from '@rabby-wallet/rabby-security-engine/dist/rules';
declare const RuleDetailDrawer: ({ visible, rule, onCancel, }: {
    visible: boolean;
    rule: RuleConfig;
    onCancel(): void;
}) => JSX.Element;
export default RuleDetailDrawer;
