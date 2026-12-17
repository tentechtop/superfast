/// <reference types="react" />
export type CurvePoint = {
    value: number;
    netWorth: string;
    change: string;
    isLoss: boolean;
    changePercent: string;
    timestamp: number;
};
type Curve = {
    list: CurvePoint[];
    netWorth: string;
    change: string;
    changePercent: string;
    isLoss: boolean;
    isEmptyAssets: boolean;
};
type CurveThumbnailProps = {
    className?: string;
    data?: Curve;
    isHover?: boolean;
    onHover: (point?: CurvePoint) => void;
};
export declare const CurveThumbnail: ({ data, className, isHover, onHover, }: CurveThumbnailProps) => JSX.Element;
export {};
