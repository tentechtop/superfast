/// <reference types="react" />
export default function SwitchThemeModal({ visible, onFinish, onCancel, }: {
    visible: boolean;
    onFinish(): void;
    onCancel(): void;
}): JSX.Element;
