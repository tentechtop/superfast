/// <reference types="react" />
export declare const useSwitch: (initialState?: boolean) => {
    on: boolean;
    turn: (value: import("react").SetStateAction<boolean | undefined>) => void;
    turnOff: () => void;
    turnOn: () => void;
    toggle: () => void;
};
