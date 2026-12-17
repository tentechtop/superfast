import { Image } from 'react-native';
import { iconImages } from './iconImages';

export type WalletIconName = keyof typeof iconImages;

/** Original 24-unit vectors, rendered from their 4x alpha masks on both platforms. */
export function WalletIcon({
  name,
  color = '#F4F5F2',
  size = 24,
}: {
  name: WalletIconName;
  color?: string;
  size?: number;
}) {
  return (
    <Image
      accessible={false}
      importantForAccessibility="no"
      source={{ uri: iconImages[name] }}
      resizeMode="contain"
      fadeDuration={0}
      style={{ width: size, height: size, tintColor: color }}
    />
  );
}
