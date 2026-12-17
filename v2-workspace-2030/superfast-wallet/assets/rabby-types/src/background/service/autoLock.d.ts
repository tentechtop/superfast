declare class AutoLockService {
    timer: ReturnType<typeof setTimeout> | null;
    autoLockAt: number | null;
    onAutoLock?: () => void;
    constructor({ onAutoLock }?: {
        onAutoLock?: () => void;
    });
    syncAutoLockAt(): Promise<void>;
    resetTimer(): Promise<void>;
    setLastActiveTime(): void;
    setAutoLockTime(autoLockTime: number): void;
}
export declare const autoLockService: AutoLockService;
export {};
