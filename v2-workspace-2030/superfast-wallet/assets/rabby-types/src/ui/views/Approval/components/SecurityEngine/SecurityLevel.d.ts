/// <reference types="react" />
import { Level } from '@rabby-wallet/rabby-security-engine/dist/rules';
declare const SecurityLevel: ({ level }: {
    level: Level | 'proceed';
}) => JSX.Element;
export default SecurityLevel;
