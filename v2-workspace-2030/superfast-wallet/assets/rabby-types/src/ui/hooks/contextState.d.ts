import React from 'react';
export declare function createContextState<T>(initialState: T): readonly [({ children }: React.PropsWithChildren<unknown>) => JSX.Element, () => T, () => React.Dispatch<React.SetStateAction<T>>];
