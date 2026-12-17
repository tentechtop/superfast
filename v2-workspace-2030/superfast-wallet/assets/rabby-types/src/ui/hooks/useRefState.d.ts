import React from 'react';
export declare function useRefState<T>(initValue: T | null): {
    readonly state: T;
    readonly stateRef: React.MutableRefObject<T>;
    readonly setRefState: (newState: T, triggerRerender?: any) => void;
};
