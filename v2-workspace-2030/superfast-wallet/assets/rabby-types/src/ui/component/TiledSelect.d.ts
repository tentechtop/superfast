/// <reference types="react" />
interface TiledSelectProps<T extends Exclude<any, null> = string> {
    correctValue?: T[];
    defaultValue?: T[];
    value?: T[];
    options: T[];
    onChange?(arg: (T | null)[]): void;
    onClear?(): void;
    className?: string;
    errMsg?: string;
}
declare const TiledSelect: ({ options, onChange, className, errMsg, correctValue, onClear, }: TiledSelectProps) => JSX.Element;
export default TiledSelect;
