import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  type AccessibilityState,
} from 'react-native';
import { colors, motion } from './theme';
import { agentColors, type WalletAppearance } from './agentTheme';

export function Button({
  label,
  onPress,
  disabled = false,
  secondary = false,
  accessibilityRole = 'button',
  selected,
  busy,
  appearance = 'studio',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  accessibilityRole?: 'button' | 'tab';
  selected?: boolean;
  busy?: boolean;
  appearance?: WalletAppearance;
}) {
  const palette = appearance === 'agent' ? agentColors : colors;
  const accessibilityState: AccessibilityState = {
    disabled,
    ...(selected === undefined ? {} : { selected }),
    ...(busy === undefined ? {} : { busy }),
  };
  const scale = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) setReduceMotion(value);
    });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      listener.remove();
      scale.stopAnimation();
    };
  }, [scale]);
  const animate = (value: number) => {
    scale.stopAnimation();
    if (reduceMotion) scale.setValue(1);
    else
      Animated.spring(scale, {
        toValue: value,
        stiffness: motion.button.stiffness,
        damping: motion.button.damping,
        useNativeDriver: true,
      }).start();
  };
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        accessibilityRole={accessibilityRole}
        accessibilityState={accessibilityState}
        disabled={disabled}
        onPress={onPress}
        onPressIn={() => animate(motion.button.pressedScale)}
        onPressOut={() => animate(1)}
        style={[
          styles.button,
          secondary && styles.secondary,
          {
            backgroundColor: secondary ? palette.surface : palette.action,
            borderColor: secondary
              ? appearance === 'agent'
                ? palette.border
                : colors.soft
              : palette.action,
          },
          disabled && styles.disabled,
        ]}
      >
        <Text style={[styles.text, { color: secondary ? palette.text : palette.onAction }]}>
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.action,
    borderColor: colors.action,
    borderWidth: 1,
    shadowColor: '#101722',
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 2,
  },
  secondary: { backgroundColor: colors.surface, borderColor: colors.soft },
  text: { color: colors.onAction, fontSize: 15, fontWeight: '600' },
  secondaryText: { color: colors.text },
  disabled: { opacity: 0.45 },
});
