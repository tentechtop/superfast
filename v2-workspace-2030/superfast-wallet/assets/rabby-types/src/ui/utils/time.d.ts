export declare const formatSeconds: (secs: number) => string;
export declare const timeago: (a: number, b: number) => {
    hour: number;
    minute: number;
    second: number;
};
export declare function getTimeSpan(times: number): {
    d: number;
    h: number;
    m: number;
    s: number;
};
export declare const formatTimeReadable: (timeElapse: number) => string;
export declare const getTimeFromNow: (create_at: number) => string;
export declare function fromNow(time: number, currTime?: number): string;
export declare function fromNowWithSecs(time: number, currTime?: number): string;
export declare const sinceTime: (time: number) => string;
export declare const sinceTimeWithSecs: (time: number) => string;
export declare const sleep: (ms: number) => Promise<unknown>;
