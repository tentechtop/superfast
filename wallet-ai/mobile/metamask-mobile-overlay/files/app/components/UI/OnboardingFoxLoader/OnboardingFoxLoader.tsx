import React, { forwardRef, useImperativeHandle } from 'react';
import { Image } from 'react-native';
import { brandColor } from '@metamask/design-tokens';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { colors } from '../../../styles/common';
import { getScreenDimensions } from '../../../util/onboarding';
import { useTheme } from '../../../util/theme';
import { AppThemeKey } from '../../../util/theme/models';
import superfastLogo from '../../../images/superfast-logo.png';

export interface OnboardingFoxLoaderRef {
  stop: () => void;
}

export const getOnboardingFoxLoaderBackgroundColor = (
  themeAppearance: AppThemeKey.light | AppThemeKey.dark,
) =>
  themeAppearance === AppThemeKey.dark
    ? brandColor.black
    : colors.gettingStartedPageBackgroundColorLightMode;

const OnboardingFoxLoader = forwardRef<OnboardingFoxLoaderRef>(
  (_props, ref) => {
    const { themeAppearance } = useTheme();
    const tw = useTailwind();
    const { screenWidth, animationHeight } = getScreenDimensions();

    useImperativeHandle(
      ref,
      () => ({
        stop: () => {
          // The Superfast onboarding mark is static; retain the imperative
          // ref for callers that used to stop the upstream animation.
        },
      }),
      [],
    );

    const backgroundColor =
      getOnboardingFoxLoaderBackgroundColor(themeAppearance);

    return (
      <Box
        testID="fox-rive-loader-animation"
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        twClassName="flex-1"
        style={tw.style({ backgroundColor })}
      >
        <Image
          source={superfastLogo}
          style={{
            width: screenWidth * 0.4,
            height: Math.min(animationHeight, 156),
          }}
          resizeMode="contain"
          accessibilityLabel="superfast logo"
        />
      </Box>
    );
  },
);

OnboardingFoxLoader.displayName = 'OnboardingFoxLoader';

export default OnboardingFoxLoader;
