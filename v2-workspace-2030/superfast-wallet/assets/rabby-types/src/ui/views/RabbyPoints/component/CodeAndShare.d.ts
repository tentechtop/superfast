/// <reference types="react" />
import { useRabbyPoints } from '../hooks';
export declare const shareRabbyPointsTwitter: ({ snapshot, invitedCode, }: {
    snapshot?: ReturnType<typeof useRabbyPoints>['snapshot'];
    usedOtherInvitedCode?: boolean | undefined;
    invitedCode?: string | undefined;
}) => void;
export declare const CodeAndShare: ({ invitedCode, snapshot, loading, usedOtherInvitedCode, }: {
    loading?: boolean | undefined;
    invitedCode?: string | undefined;
    snapshot?: ReturnType<typeof useRabbyPoints>['snapshot'];
    usedOtherInvitedCode?: boolean | undefined;
}) => JSX.Element;
