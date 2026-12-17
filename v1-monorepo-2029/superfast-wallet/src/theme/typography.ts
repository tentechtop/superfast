import {Platform, StyleSheet} from 'react-native';
import type {TextStyle} from 'react-native';

import {colors} from './tokens';

// iOS keeps its system font; Android uses its native sans-serif fallback chain.
const systemFont: TextStyle =
  Platform.select<TextStyle>({android: {fontFamily: 'sans-serif'}, ios: {}, default: {}}) ?? {};

export const textStyles = StyleSheet.create({
  brand: {
    ...systemFont,
    color: colors.textHero,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '500',
    letterSpacing: -0.75,
  },
  hero: {
    ...systemFont,
    color: colors.textHero,
    fontSize: 27,
    lineHeight: 39,
    fontWeight: '500',
    letterSpacing: -0.55,
  },
  heroCompact: {
    ...systemFont,
    color: colors.textHero,
    fontSize: 27,
    lineHeight: 39,
    fontWeight: '500',
    letterSpacing: -0.55,
  },
  amount: {
    ...systemFont,
    color: colors.textAmount,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '500',
    letterSpacing: -1.1,
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: {
    ...systemFont,
    color: colors.textPrimary,
    fontSize: 20,
    lineHeight: 30,
    fontWeight: '500',
  },
  pageTitle: {
    ...systemFont,
    color: colors.textPrimary,
    fontSize: 20,
    lineHeight: 30,
    fontWeight: '500',
  },
  body: {
    ...systemFont,
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 24,
    fontWeight: '400',
  },
  description: {
    ...systemFont,
    color: colors.textDescription,
    fontSize: 14,
    lineHeight: 24,
    fontWeight: '400',
  },
  label: {
    ...systemFont,
    color: colors.textLabel,
    fontSize: 12,
    lineHeight: 20,
    fontWeight: '400',
  },
  caption: {
    ...systemFont,
    color: colors.textMeta,
    fontSize: 11,
    lineHeight: 18,
    fontWeight: '400',
  },
  eyebrow: {
    ...systemFont,
    color: colors.textEyebrow,
    fontSize: 12,
    lineHeight: 20,
    fontWeight: '400',
    letterSpacing: 0.1,
  },
  utility: {
    ...systemFont,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 21,
    fontWeight: '400',
  },
  link: {
    ...systemFont,
    color: colors.textLink,
    fontSize: 12,
    lineHeight: 20,
    fontWeight: '400',
  },
  footer: {
    ...systemFont,
    color: colors.textFooter,
    fontSize: 11,
    lineHeight: 20,
    fontWeight: '400',
  },
  button: {
    ...systemFont,
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '500',
  },
  input: {
    ...systemFont,
    color: colors.textPrimary,
    fontSize: 16,
    lineHeight: 26,
    fontWeight: '400',
  },
});

export type TextVariant = keyof typeof textStyles;
