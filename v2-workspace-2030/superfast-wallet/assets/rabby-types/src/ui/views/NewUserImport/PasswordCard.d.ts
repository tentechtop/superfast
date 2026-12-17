import React from 'react';
interface Props {
    onSubmit?(password: string): void;
    onBack?(): void;
    step: 1 | 2;
}
export declare const PasswordCard: React.FC<Props>;
export {};
