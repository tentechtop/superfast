/* The default color is from the approved superfast palette. */
/* eslint-disable @metamask/design-tokens/color-no-hex */
import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type SuperfastIconName =
  | 'receive'
  | 'send'
  | 'stake'
  | 'rewards'
  | 'asset'
  | 'network'
  | 'validator'
  | 'delegation'
  | 'clock'
  | 'record'
  | 'wallet'
  | 'security'
  | 'eye'
  | 'home'
  | 'user'
  | 'settings'
  | 'sun'
  | 'moon'
  | 'scan'
  | 'message'
  | 'refresh'
  | 'chevron';

export function SuperfastIcon({
  name,
  color = '#17191d',
  size = 25,
}: {
  name: SuperfastIconName;
  color?: string;
  size?: number;
}) {
  const shape: Record<SuperfastIconName, React.ReactNode> = {
    receive: (
      <>
        <Path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3" />
      </>
    ),
    send: <Path d="M5 19 19 5M8 5h11v11" />,
    stake: (
      <>
        <Path d="M12 2.5 20 6v5.5c0 5-3.6 8.5-8 10-4.4-1.5-8-5-8-10V6l8-3.5Z" />
        <Path d="m9 12 2 2 4.5-4.5" />
      </>
    ),
    rewards: (
      <>
        <Rect x="4.5" y="10" width="15" height="10.5" rx="1.5" />
        <Path d="M3.5 7.5h17V10h-17zM12 7.5v13M12 7.5C9 7.5 7 6.6 7 5.2c0-1 .8-1.7 1.7-1.7 1.7 0 2.8 1.8 3.3 4Zm0 0c3 0 5-.9 5-2.3 0-1-.8-1.7-1.7-1.7-1.7 0-2.8 1.8-3.3 4Z" />
      </>
    ),
    asset: <Path d="M4 7h16v13H4zM6 4h12M8 11h8M8 15h5" />,
    network: (
      <>
        <Circle cx="12" cy="12" r="9" />
        <Path d="M3 12h18M12 3c-3.5 3.5-3.5 14.5 0 18M12 3c3.5 3.5 3.5 14.5 0 18" />
      </>
    ),
    validator: (
      <>
        <Path d="m12 2 3 2.3 3.8-.2.9 3.7 2.5 2.9-2.1 3.2.2 3.8-3.7.9-2.8 2.5-3.2-2.1-3.8.2-.9-3.7-2.5-2.8 2.1-3.2-.2-3.8 3.7-.9Z" />
        <Path d="m9 12 2.1 2.1 4.3-4.3" />
      </>
    ),
    delegation: (
      <>
        <Circle cx="8" cy="7" r="3" />
        <Circle cx="17" cy="9" r="2.5" />
        <Path d="M2.5 20v-1a5.5 5.5 0 0 1 11 0v1ZM14 15.5a4.3 4.3 0 0 1 7.5 3V20H16" />
      </>
    ),
    clock: (
      <>
        <Circle cx="12" cy="12" r="9" />
        <Path d="M12 6.5V12l3.5 2" />
      </>
    ),
    record: (
      <>
        <Rect x="5" y="3" width="14" height="18" rx="2" />
        <Path d="M9 8h6M9 12h6M9 16h4" />
      </>
    ),
    wallet: (
      <>
        <Rect x="3" y="5" width="18" height="15" rx="2.5" />
        <Path d="M3 9h18M15 13h6v4h-6a2 2 0 0 1 0-4ZM6 5V3.5h12" />
      </>
    ),
    security: (
      <>
        <Path d="M12 2.5 20 6v5.5c0 5-3.6 8.5-8 10-4.4-1.5-8-5-8-10V6l8-3.5Z" />
        <Rect x="9" y="10" width="6" height="5.5" rx="1" />
        <Path d="M10.5 10V8.7a1.5 1.5 0 0 1 3 0V10" />
      </>
    ),
    eye: (
      <>
        <Path d="M2 12s3.6-6.5 10-6.5 10 6.5 10 6.5-3.6 6.5-10 6.5S2 12 2 12Z" />
        <Circle cx="12" cy="12" r="2.8" />
      </>
    ),
    home: <Path d="m3 10 9-7 9 7v10H3V10Zm6 10v-6h6v6" />,
    user: (
      <>
        <Circle cx="12" cy="7.5" r="4" />
        <Path d="M4.5 21v-1a7.5 7.5 0 0 1 15 0v1" />
      </>
    ),
    settings: (
      <>
        <Circle cx="12" cy="12" r="3" />
        <Path d="m19 13.5 1.5 1-1.5 2.6-1.8-.4-1.5.9-.4 1.9h-3l-.7-1.6-1.8-.5-1.6 1-2-2 1-1.6-.5-1.8-1.6-.7v-3l1.9-.4.9-1.5-.4-1.8L10 4l1 1.5h2l1-1.5 2.6 1.5-.4 1.8.9 1.5 1.9.4v3Z" />
      </>
    ),
    sun: (
      <>
        <Circle cx="12" cy="12" r="3.5" />
        <Path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </>
    ),
    moon: <Path d="M20 15.5A8 8 0 1 1 8.5 4 6.5 6.5 0 0 0 20 15.5Z" />,
    scan: <Path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M3 12h18" />,
    message: <Path d="M4 5h16v11H9l-4 3v-3H4V5Zm3 4h10M7 12h7" />,
    refresh: (
      <>
        <Path d="M20 11a8 8 0 1 0 1.2 4.8" />
        <Path d="M20 5v6h-6" />
      </>
    ),
    chevron: <Path d="m9 5 7 7-7 7" />,
  };
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shape[name]}
    </Svg>
  );
}
