/// <reference types="react" />
import { Level } from '@rabby-wallet/rabby-security-engine/dist/rules';
declare const SecurityLevelTag: ({ level, translucent, onClick, }: {
    level: Level | 'proceed';
    translucent?: boolean | undefined;
    onClick?(): void;
}) => JSX.Element;
export default SecurityLevelTag;
