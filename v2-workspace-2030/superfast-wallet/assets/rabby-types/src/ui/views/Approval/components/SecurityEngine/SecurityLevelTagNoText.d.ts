/// <reference types="react" />
import { Level } from '@rabby-wallet/rabby-security-engine/dist/rules';
declare const SecurityLevelTag: ({ enable, level, translucent, onClick, right, className, inSubTable, }: {
    enable: boolean;
    level: Level | 'proceed';
    translucent?: boolean | undefined;
    onClick?(): void;
    right?: string | undefined;
    className?: string | undefined;
    inSubTable?: boolean | undefined;
}) => JSX.Element;
export default SecurityLevelTag;
