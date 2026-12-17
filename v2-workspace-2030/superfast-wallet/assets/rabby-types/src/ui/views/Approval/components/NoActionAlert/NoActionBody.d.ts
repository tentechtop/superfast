import React from 'react';
interface Props {
    isRequested?: boolean;
    requestedCount: number;
    isRequesting?: boolean;
    handleRequest(): void;
}
export declare const NoActionBody: React.FC<Props>;
export {};
