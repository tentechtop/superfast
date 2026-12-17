/// <reference types="react" />
interface IProps {
    type: string;
    cbor: string;
    onSign: () => void;
    brandName: string;
    playerSize?: number;
    layoutStyle?: 'compact' | 'normal';
}
declare const Player: ({ type, cbor, onSign, brandName, playerSize, layoutStyle, }: IProps) => JSX.Element;
export default Player;
