/// <reference types="react" />
import { Chain } from '@debank/common';
export declare const SignTitle: import("styled-components").StyledComponent<"div", any, {}, never>;
export declare const TestnetActions: ({ chain, raw, onChange, isSpeedUp, isReady, originLogo, origin, }: {
    chain: Chain;
    raw: Record<string, string | number>;
    onChange?(tx: Record<string, any>): void;
    isSpeedUp: boolean;
    isReady?: boolean | undefined;
    originLogo?: string | undefined;
    origin: string;
}) => JSX.Element;
