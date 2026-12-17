/// <reference types="react" />
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ParsedTextActionData } from '@rabby-wallet/rabby-action';
export declare const MessageWrapper: import("styled-components").StyledComponent<"div", any, {}, never>;
declare const Actions: ({ data, engineResults, raw, message, origin, originLogo, chainId, }: {
    data: ParsedTextActionData | null;
    engineResults: Result[];
    raw: string;
    message: string;
    origin: string;
    originLogo?: string | undefined;
    chainId?: number | undefined;
}) => JSX.Element;
export default Actions;
