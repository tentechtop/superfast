/* The approved superfast visual identity uses its own palette. */
/* eslint-disable @metamask/design-tokens/color-no-hex, react-native/no-color-literals */
/* Theme, safe-area and accessibility styles depend on live device state. */
/* eslint-disable react-native/no-inline-styles */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  AppState,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import {
  useIsFocused,
  useNavigation,
  NavigationProp,
  ParamListBase,
} from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import Routes from '../../../constants/navigation/Routes';
import { selectSelectedInternalAccount } from '../../../selectors/accountsController';
import { selectIsUnlocked } from '../../../selectors/keyringController';
import {
  selectProviderConfig,
  selectSelectedNetworkClientId,
} from '../../../selectors/networkController';
import { useNetworkTier } from '../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../util/deviceCapability';
import { useTheme } from '../../../util/theme';
import { AppThemeKey } from '../../../util/theme/models';
import { setAppTheme } from '../../../actions/user';
import {
  toEthereumAddress,
  toSuperfastAddress,
} from '../../../util/superfast/address';
import {
  CosmosOverview,
  readCosmosOverview,
} from '../../../util/superfast/cosmos';
import {
  isLocalForwardedProfile,
  normalizeEndpoint,
} from '../../../util/superfast/network';
import { loadSuperfastProfile } from '../../../util/superfast/profileStorage';
import { SuperfastIcon, SuperfastIconName } from './SuperfastIcon';
import styles from './styles';
import superfastLogo from '../../../images/superfast-logo.png';

type Status = 'loading' | 'unconfigured' | 'offline' | 'unavailable' | 'ready';
type Action =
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
  | 'agent';

const actions: {
  action: Action;
  label: string;
  icon: SuperfastIconName;
  color: string;
}[] = [
  { action: 'asset', label: '我的资产', icon: 'asset', color: '#8DD8FF' },
  { action: 'network', label: '网络管理', icon: 'network', color: '#8DD8FF' },
  { action: 'validator', label: '验证者', icon: 'validator', color: '#C7F36B' },
  {
    action: 'delegation',
    label: '委托管理',
    icon: 'delegation',
    color: '#B8C7FF',
  },
  { action: 'clock', label: '解绑进度', icon: 'clock', color: '#FFB454' },
  { action: 'record', label: '交易记录', icon: 'record', color: '#8DD8FF' },
  { action: 'wallet', label: '钱包管理', icon: 'wallet', color: '#8DD8FF' },
  { action: 'security', label: '安全中心', icon: 'security', color: '#C7F36B' },
  { action: 'agent', label: '钱包 Agent', icon: 'message', color: '#C7F36B' },
];
const quick: { action: Action; label: string; icon: SuperfastIconName }[] = [
  { action: 'receive', label: '收款', icon: 'receive' },
  { action: 'send', label: '转账', icon: 'send' },
  { action: 'stake', label: '质押', icon: 'stake' },
  { action: 'rewards', label: '领收益', icon: 'rewards' },
];

const homeServices = new Set<Action>([
  'validator',
  'delegation',
  'clock',
  'record',
]);

const statusLabel: Record<Status, string> = {
  loading: '正在核验网络',
  unconfigured: '未配置网络',
  offline: '网络不可用',
  unavailable: '查询失败，点按重试',
  ready: '节点身份一致',
};

export default function SuperfastHome() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const account = useSelector(selectSelectedInternalAccount);
  const unlocked = useSelector(selectIsUnlocked);
  const provider = useSelector(selectProviderConfig);
  const networkClientId = useSelector(selectSelectedNetworkClientId);
  const focused = useIsFocused();
  const networkTier = useNetworkTier();
  const hardwareTier = useMemo(() => getHardwareTier(), []);
  const { themeAppearance } = useTheme();
  const dark = themeAppearance === AppThemeKey.dark;
  const insets = useSafeAreaInsets();
  const tw = useTailwind();
  const dispatch = useDispatch();
  const [appActive, setAppActive] = useState(
    AppState.currentState !== 'background' &&
      AppState.currentState !== 'inactive',
  );
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState<'home' | 'assets' | 'staking' | 'profile'>(
    'home',
  );
  const [stakingSection, setStakingSection] = useState<
    'delegate' | 'rewards' | 'unbonding'
  >('delegate');
  const [themeChoice, setThemeChoice] = useState<
    AppThemeKey.light | AppThemeKey.dark
  >(dark ? AppThemeKey.dark : AppThemeKey.light);
  const [hidden, setHidden] = useState(false);
  const [snapshot, setSnapshot] = useState<{
    key: string;
    data: CosmosOverview;
  }>();
  const [status, setStatus] = useState<Status>('loading');
  const appGeneration = useRef(0);
  const address = account?.address ?? '';
  const binding = `${account?.id ?? ''}|${address}|${networkClientId ?? ''}|${provider.chainId}|${provider.rpcUrl ?? ''}|${provider.ticker}`;
  const overview =
    focused && appActive && unlocked && snapshot?.key === binding
      ? snapshot.data
      : undefined;
  const displayStatus = status === 'ready' && !overview ? 'loading' : status;
  useEffect(() => {
    setThemeChoice(dark ? AppThemeKey.dark : AppThemeKey.light);
  }, [dark]);
  const colors = dark
    ? {
        background: '#0B1017',
        surface: '#141C27',
        mutedSurface: '#1D2A38',
        text: '#F4F7F2',
        muted: '#9CA9B8',
        border: '#293544',
      }
    : {
        background: '#F4F7F2',
        surface: '#FFFFFF',
        mutedSurface: '#EDF3EA',
        text: '#0B1017',
        muted: '#52606D',
        border: '#DCE6DC',
      };

  // Poll only when the device and transport can support it. Manual refresh
  // remains available on every network state through the header and pull gesture.
  const pollInterval = useMemo(() => {
    if (!focused || !appActive || !unlocked) return 0;
    if (networkTier === 'NONE' || networkTier === 'SLOW_CELLULAR') return 0;
    if (hardwareTier === 'LOW') return 120_000;
    if (
      hardwareTier === 'HIGH' &&
      (networkTier === 'WIFI' || networkTier === 'FAST_CELLULAR')
    ) {
      return 60_000;
    }
    return 90_000;
  }, [appActive, focused, hardwareTier, networkTier, unlocked]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      appGeneration.current += 1;
      setAppActive(state === 'active');
      if (state !== 'active') {
        setSnapshot(undefined);
        setRefreshing(false);
      }
    });
    return () => subscription?.remove?.();
  }, []);

  useEffect(() => {
    if (!pollInterval) return;
    const timer = setInterval(
      () => setRetry((count) => count + 1),
      pollInterval,
    );
    return () => clearInterval(timer);
  }, [pollInterval]);

  useEffect(() => {
    let cancelled = false;
    const generation = appGeneration.current;
    const current = () => !cancelled && appGeneration.current === generation;
    if (!focused || !appActive || !unlocked) {
      setRefreshing(false);
      return () => {
        cancelled = true;
      };
    }
    if (!address || provider.ticker !== 'SFAST' || !provider.rpcUrl) {
      setSnapshot(undefined);
      setStatus('unconfigured');
      setRefreshing(false);
      return () => {
        cancelled = true;
      };
    }
    setStatus('loading');
    (async () => {
      try {
        const profile = await loadSuperfastProfile(provider.chainId);
        if (
          !profile ||
          profile.rpcUrl !== normalizeEndpoint(provider.rpcUrl ?? '')
        ) {
          if (current()) {
            setSnapshot(undefined);
            setStatus('unconfigured');
            setRefreshing(false);
          }
          return;
        }
        if (networkTier === 'NONE' && !isLocalForwardedProfile(profile)) {
          if (current()) {
            setSnapshot(undefined);
            setStatus('offline');
            setRefreshing(false);
          }
          return;
        }
        const data = await readCosmosOverview(profile, address);
        const after = await loadSuperfastProfile(provider.chainId);
        if (JSON.stringify(after) !== JSON.stringify(profile))
          throw new Error('Network configuration changed.');
        if (current()) {
          setSnapshot({ key: binding, data });
          setStatus('ready');
          setRefreshing(false);
        }
      } catch {
        if (current()) {
          setStatus('unavailable');
          setRefreshing(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    focused,
    appActive,
    unlocked,
    networkTier,
    binding,
    retry,
    address,
    provider.chainId,
    provider.rpcUrl,
    provider.ticker,
  ]);

  const openNetworks = useCallback(
    () =>
      navigation.navigate(Routes.SETTINGS_VIEW, {
        screen: Routes.SETTINGS.NETWORKS_MANAGEMENT,
      }),
    [navigation],
  );
  const openNetworkSelector = useCallback(
    () =>
      navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
        screen: Routes.SHEET.NETWORK_SELECTOR,
      }),
    [navigation],
  );
  const openWallets = useCallback(
    () => navigation.navigate(Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_SELECTOR, {}),
    [navigation],
  );
  const openRecords = useCallback(
    () =>
      navigation.navigate(Routes.TRANSACTIONS_VIEW, {
        screen: Routes.TRANSACTIONS_VIEW,
      }),
    [navigation],
  );
  const openSecurity = useCallback(
    () =>
      navigation.navigate(Routes.SETTINGS_VIEW, {
        screen: Routes.SETTINGS.SECURITY_SETTINGS,
      }),
    [navigation],
  );

  const shortAddress = address
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : '未选择账户';

  const requestRefresh = useCallback(() => {
    if (refreshing || !focused || !appActive || !unlocked) return;
    setRefreshing(true);
    setRetry((count) => count + 1);
  }, [appActive, focused, refreshing, unlocked]);

  const showNetworkStatus = useCallback(() => {
    if (status === 'unavailable') {
      return Alert.alert(
        '网络查询失败',
        '请检查节点和连接后重试，或切换网络。',
        [
          { text: '取消', style: 'cancel' },
          { text: '重试', onPress: requestRefresh },
          { text: '切换网络', onPress: openNetworkSelector },
        ],
      );
    }
    if (status !== 'ready' || !overview) return openNetworkSelector();
    Alert.alert(
      '节点身份一致',
      '已核对 EVM、Cosmos REST 和 CometBFT 的链标识。标识一致不能证明节点诚实或交易已经最终确认。',
      [
        { text: '知道了', style: 'cancel' },
        { text: '切换网络', onPress: openNetworkSelector },
        { text: '网络管理', onPress: openNetworks },
      ],
    );
  }, [openNetworks, openNetworkSelector, overview, requestRefresh, status]);

  const runAction = useCallback(
    (action: Action) => {
      if (action === 'network') return openNetworks();
      if (action === 'wallet') return openWallets();
      if (action === 'record') return openRecords();
      if (action === 'security') return openSecurity();
      if (action === 'agent') return navigation.navigate('SuperfastAgent');
      if (action === 'send') {
        return navigation.navigate(Routes.SEND.DEFAULT, {
          screen: Routes.SEND.RECIPIENT,
          params: { txMeta: { action: 'send-eth' } },
        });
      }
      if (action === 'stake' || action === 'delegation') {
        return setPage('staking');
      }
      if (action === 'rewards') {
        return Alert.alert(
          '待领取委托奖励',
          overview
            ? `${overview.rewards} SFAST\n\n领取交易仍需在确认流程中核对目标验证者和手续费。`
            : '请先连接并核验网络。',
        );
      }
      if (action === 'validator')
        return navigation.navigate('SuperfastValidators');
      if (action === 'receive') {
        try {
          const cosmos = toSuperfastAddress(address);
          const ethereum = toEthereumAddress(address);
          Alert.alert(
            '收款地址',
            `superfast 地址\n${cosmos}\n\nEthereum 地址\n${ethereum}\n\n以上地址表示同一个账户。`,
            [
              { text: '取消', style: 'cancel' },
              {
                text: '复制 superfast',
                onPress: () => Clipboard.setString(cosmos),
              },
              {
                text: '复制 Ethereum',
                onPress: () => Clipboard.setString(ethereum),
              },
            ],
          );
        } catch {
          Alert.alert('无法显示地址', '请先选择兼容的 EVM 钱包账户。');
        }
        return;
      }
      if (action === 'clock') {
        if (!overview) return Alert.alert('解绑进度', '请先连接并核验网络。');
        const message = overview.entries.length
          ? overview.entries
              .map(
                (entry) =>
                  `${entry.amount} SFAST\n${entry.validator}\n完成时间：${entry.completionTime}`,
              )
              .join('\n\n')
          : '链上没有查询到解绑记录。';
        return Alert.alert(
          '解绑进度',
          `${message}\n\n链上解绑参数：${overview.unbondingTime}`,
        );
      }
      if (action === 'asset') return setPage('assets');
      Alert.alert(
        '功能尚未完成',
        '该功能的链上交易和安全确认仍在开发与验收中，暂不可使用。',
      );
    },
    [
      address,
      navigation,
      openNetworks,
      openRecords,
      openSecurity,
      openWallets,
      overview,
    ],
  );

  const value = (amount?: string) => (hidden ? '••••' : (amount ?? '--'));
  const selectTheme = useCallback(
    (nextTheme: AppThemeKey.light | AppThemeKey.dark) => {
      setThemeChoice(nextTheme);
      dispatch(setAppTheme(nextTheme));
    },
    [dispatch],
  );
  const iconButton = (
    icon: SuperfastIconName,
    label: string,
    onPress: () => void,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        styles.roundButton,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <SuperfastIcon name={icon} color={colors.text} size={22} />
    </Pressable>
  );
  const titleStyle = { color: colors.text };
  const subStyle = { color: colors.muted };
  const cardStyle = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  };

  return (
    <View
      style={[
        tw.style('flex-1'),
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      {page === 'home' ? (
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={requestRefresh}
              tintColor="#C7F36B"
            />
          }
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 100 },
          ]}
        >
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="切换钱包"
              onPress={openWallets}
              style={styles.accountHeader}
            >
              <Image source={superfastLogo} style={styles.logo} />
              <View style={styles.accountHeaderText}>
                <Text
                  style={[styles.accountName, titleStyle]}
                  numberOfLines={1}
                >
                  {account?.metadata?.name?.trim() || '我的钱包'}
                </Text>
                <Text
                  style={[styles.accountAddress, subStyle]}
                  numberOfLines={1}
                >
                  {shortAddress}
                </Text>
              </View>
              <SuperfastIcon name="chevron" color={colors.text} size={16} />
            </Pressable>
            <View style={styles.headerButtons}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="切换网络"
                onPress={openNetworkSelector}
                style={[
                  styles.networkHeader,
                  { backgroundColor: colors.surface },
                ]}
              >
                <Text
                  style={[styles.networkHeaderText, titleStyle]}
                  numberOfLines={1}
                >
                  {provider.ticker === 'SFAST'
                    ? provider.chainId || '选择网络'
                    : '选择网络'}
                </Text>
                <SuperfastIcon name="chevron" color={colors.muted} size={14} />
              </Pressable>
              {iconButton('refresh', '刷新余额', requestRefresh)}
              {iconButton('settings', '设置', openSecurity)}
            </View>
          </View>
          <View style={styles.quick}>
            {quick.map((item) => (
              <Pressable
                key={item.action}
                accessibilityRole="button"
                onPress={() => runAction(item.action)}
                style={styles.quickItem}
              >
                <SuperfastIcon name={item.icon} size={29} color={colors.text} />
                <Text style={[styles.quickLabel, titleStyle]}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.balance}>
            <View pointerEvents="none" style={styles.balanceBackground}>
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient
                    id="superfastBalance"
                    x1="0"
                    y1="0"
                    x2="1"
                    y2="1"
                  >
                    <Stop offset="0" stopColor="#1B3447" />
                    <Stop offset="0.55" stopColor="#162533" />
                    <Stop offset="1" stopColor="#141C27" />
                  </LinearGradient>
                </Defs>
                <Rect
                  width="100%"
                  height="100%"
                  fill="url(#superfastBalance)"
                />
                <Circle
                  cx="58%"
                  cy="-8"
                  r="62"
                  fill="none"
                  stroke="#fff"
                  strokeWidth="20"
                  strokeOpacity={0.05}
                />
              </Svg>
            </View>
            <View style={styles.balanceRow}>
              <View style={styles.balanceSummary}>
                <View style={styles.balanceHeading}>
                  <Text style={styles.balanceCaption}>可用余额</Text>
                  <Pressable
                    accessibilityLabel={hidden ? '显示余额' : '隐藏余额'}
                    onPress={() => setHidden(!hidden)}
                    hitSlop={10}
                  >
                    <SuperfastIcon name="eye" color="#fff" size={17} />
                  </Pressable>
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={styles.balanceValue}
                >
                  {value(overview?.available)}{' '}
                  <Text style={styles.balanceUnit}>SFAST</Text>
                </Text>
              </View>
              <Pressable
                onPress={showNetworkStatus}
                style={styles.networkBadge}
              >
                <Text numberOfLines={1} style={styles.networkText}>
                  {statusLabel[displayStatus]}
                </Text>
                <SuperfastIcon name="chevron" color="#0B1017" size={12} />
              </Pressable>
            </View>
          </View>
          <View style={[styles.services, cardStyle]}>
            {actions
              .filter((item) => homeServices.has(item.action))
              .map((item) => (
                <Pressable
                  key={item.action}
                  accessibilityRole="button"
                  onPress={() => runAction(item.action)}
                  style={styles.serviceItem}
                >
                  <SuperfastIcon
                    name={item.icon}
                    color={item.color}
                    size={27}
                  />
                  <Text style={[styles.serviceLabel, titleStyle]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
          </View>
          <Pressable
            onPress={openRecords}
            style={[styles.recordStrip, cardStyle]}
          >
            <View
              style={[
                styles.recordIcon,
                { backgroundColor: colors.mutedSurface },
              ]}
            >
              <SuperfastIcon name="record" color="#8DD8FF" size={21} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.cardTitle, titleStyle]}>交易记录</Text>
              <Text style={[styles.caption, subStyle]}>查看交易状态</Text>
            </View>
            <Text style={styles.link}>查看 ›</Text>
          </Pressable>
          <View style={[styles.stakeCard, cardStyle]}>
            <View style={styles.stakeLeft}>
              <Text style={[styles.cardTitle, titleStyle]}>质押与收益</Text>
              <Text style={[styles.caption, subStyle, styles.spaceTop]}>
                已质押
              </Text>
              <Text numberOfLines={1} style={[styles.stakeValue, titleStyle]}>
                {value(overview?.staked)}{' '}
                <Text style={[styles.smallUnit, subStyle]}>SFAST</Text>
              </Text>
              <Pressable onPress={() => runAction('stake')} style={styles.pill}>
                <Text style={styles.pillText}>查看详情 ›</Text>
              </Pressable>
            </View>
            <View style={styles.stakeRight}>
              <Pressable
                onPress={() => runAction('clock')}
                style={[
                  styles.miniMetric,
                  { backgroundColor: colors.mutedSurface },
                ]}
              >
                <Text style={[styles.caption, subStyle]}>解绑中</Text>
                <Text
                  numberOfLines={1}
                  style={[styles.metricValue, titleStyle]}
                >
                  {value(overview?.unbonding)}{' '}
                  <Text style={[styles.smallUnit, subStyle]}>SFAST</Text>
                </Text>
              </Pressable>
              <Pressable
                onPress={() => runAction('rewards')}
                style={[
                  styles.miniMetric,
                  { backgroundColor: colors.mutedSurface },
                ]}
              >
                <Text style={[styles.caption, subStyle]}>待领取委托奖励</Text>
                <Text
                  numberOfLines={1}
                  style={[styles.metricValue, titleStyle]}
                >
                  {value(overview?.rewards)}{' '}
                  <Text style={[styles.smallUnit, subStyle]}>SFAST</Text>
                </Text>
              </Pressable>
            </View>
          </View>
          <View style={[styles.assetCard, cardStyle]}>
            <View style={styles.assetHeading}>
              <Text style={[styles.cardTitle, titleStyle]}>我的资产</Text>
              <Pressable onPress={() => runAction('asset')}>
                <Text style={styles.link}>查看全部 ›</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => runAction('asset')}
              style={styles.assetRow}
            >
              <Image source={superfastLogo} style={styles.assetLogo} />
              <View style={styles.flex}>
                <Text style={[styles.cardTitle, titleStyle]}>SFAST</Text>
                <Text style={[styles.caption, subStyle]}>
                  superfast 原生资产
                </Text>
              </View>
              <View style={styles.alignRight}>
                <Text numberOfLines={1} style={[styles.cardTitle, titleStyle]}>
                  {value(overview?.available)}
                </Text>
                <Text style={[styles.caption, subStyle]}>可用 SFAST</Text>
              </View>
            </Pressable>
          </View>
        </ScrollView>
      ) : page === 'assets' ? (
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={requestRefresh}
              tintColor="#C7F36B"
            />
          }
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 100 },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, titleStyle]}>资产</Text>
            <View style={styles.headerButtons}>
              {iconButton('refresh', '刷新余额', requestRefresh)}
              {iconButton('eye', hidden ? '显示余额' : '隐藏余额', () =>
                setHidden((current) => !current),
              )}
            </View>
          </View>
          <View style={[styles.profileCard, cardStyle]}>
            <View style={styles.assetHeading}>
              <View>
                <Text style={[styles.caption, subStyle]}>账户总余额</Text>
                <Text
                  numberOfLines={1}
                  style={[styles.profileValue, titleStyle]}
                >
                  {value(overview?.available)}{' '}
                  <Text style={[styles.smallUnit, subStyle]}>SFAST</Text>
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="收款"
                onPress={() => runAction('receive')}
                style={styles.pill}
              >
                <Text style={styles.pillText}>收款地址</Text>
              </Pressable>
            </View>
            <Text style={[styles.caption, subStyle]}>
              {statusLabel[displayStatus]}
            </Text>
          </View>
          <View style={styles.profileCards}>
            <View style={[styles.profileMini, cardStyle]}>
              <Text style={[styles.caption, subStyle]}>可用</Text>
              <Text style={[styles.cardTitle, titleStyle]}>
                {value(overview?.available)} SFAST
              </Text>
            </View>
            <View style={[styles.profileMini, cardStyle]}>
              <Text style={[styles.caption, subStyle]}>已质押</Text>
              <Text style={[styles.cardTitle, titleStyle]}>
                {value(overview?.staked)} SFAST
              </Text>
            </View>
          </View>
          <View style={[styles.profileCard, cardStyle]}>
            <View style={styles.assetHeading}>
              <Text style={[styles.cardTitle, titleStyle]}>我的资产</Text>
              <Text style={[styles.caption, subStyle]}>1 项资产</Text>
            </View>
            <Pressable
              onPress={() => runAction('receive')}
              style={styles.assetRow}
            >
              <Image source={superfastLogo} style={styles.assetLogo} />
              <View style={styles.flex}>
                <Text style={[styles.cardTitle, titleStyle]}>SFAST</Text>
                <Text style={[styles.caption, subStyle]}>
                  superfast 原生资产
                </Text>
              </View>
              <View style={styles.alignRight}>
                <Text style={[styles.cardTitle, titleStyle]}>
                  {value(overview?.available)}
                </Text>
                <Text style={[styles.caption, subStyle]}>可用</Text>
              </View>
            </Pressable>
          </View>
          <Pressable
            onPress={openRecords}
            style={[styles.recordStrip, cardStyle]}
          >
            <View
              style={[
                styles.recordIcon,
                { backgroundColor: colors.mutedSurface },
              ]}
            >
              <SuperfastIcon name="record" color="#8DD8FF" size={21} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.cardTitle, titleStyle]}>资产活动</Text>
              <Text style={[styles.caption, subStyle]}>
                查看充值、转账和质押记录
              </Text>
            </View>
            <Text style={styles.link}>查看 ›</Text>
          </Pressable>
        </ScrollView>
      ) : page === 'staking' ? (
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={requestRefresh}
              tintColor="#C7F36B"
            />
          }
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 100 },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, titleStyle]}>质押</Text>
            {iconButton('refresh', '刷新质押数据', requestRefresh)}
          </View>
          <View style={[styles.stakeCard, cardStyle]}>
            <View style={styles.stakeLeft}>
              <Text style={[styles.caption, subStyle]}>已质押</Text>
              <Text style={[styles.stakeValue, titleStyle]}>
                {value(overview?.staked)}{' '}
                <Text style={[styles.smallUnit, subStyle]}>SFAST</Text>
              </Text>
              <Text style={[styles.caption, subStyle]}>当前账户的委托资产</Text>
            </View>
            <View style={styles.stakeRight}>
              <View
                style={[
                  styles.miniMetric,
                  { backgroundColor: colors.mutedSurface },
                ]}
              >
                <Text style={[styles.caption, subStyle]}>待领取奖励</Text>
                <Text style={[styles.metricValue, titleStyle]}>
                  {value(overview?.rewards)} SFAST
                </Text>
              </View>
              <View
                style={[
                  styles.miniMetric,
                  { backgroundColor: colors.mutedSurface },
                ]}
              >
                <Text style={[styles.caption, subStyle]}>解绑中</Text>
                <Text style={[styles.metricValue, titleStyle]}>
                  {value(overview?.unbonding)} SFAST
                </Text>
              </View>
            </View>
          </View>
          <View style={[styles.services, cardStyle]}>
            {(
              [
                ['delegate', '委托'],
                ['rewards', '奖励'],
                ['unbonding', '解绑'],
              ] as const
            ).map(([section, label]) => (
              <Pressable
                key={section}
                accessibilityRole="tab"
                accessibilityState={{
                  selected: stakingSection === section,
                }}
                onPress={() => setStakingSection(section)}
                style={styles.serviceItem}
              >
                <SuperfastIcon
                  name={
                    section === 'delegate'
                      ? 'stake'
                      : section === 'rewards'
                        ? 'rewards'
                        : 'clock'
                  }
                  color={stakingSection === section ? '#C7F36B' : colors.muted}
                  size={25}
                />
                <Text style={[styles.serviceLabel, titleStyle]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {stakingSection === 'delegate' ? (
            <View style={[styles.profileCard, cardStyle]}>
              <Text style={[styles.cardTitle, titleStyle]}>委托管理</Text>
              <Text style={[styles.caption, subStyle]}>
                选择验证者后可查看委托详情与佣金信息。
              </Text>
              <Pressable
                onPress={() => runAction('validator')}
                style={styles.pill}
              >
                <Text style={styles.pillText}>查看验证者</Text>
              </Pressable>
            </View>
          ) : stakingSection === 'rewards' ? (
            <View style={[styles.profileCard, cardStyle]}>
              <Text style={[styles.cardTitle, titleStyle]}>待领取委托奖励</Text>
              <Text style={[styles.profileValue, titleStyle]}>
                {value(overview?.rewards)}{' '}
                <Text style={[styles.smallUnit, subStyle]}>SFAST</Text>
              </Text>
              <Pressable
                onPress={() => runAction('rewards')}
                style={styles.pill}
              >
                <Text style={styles.pillText}>领取收益</Text>
              </Pressable>
            </View>
          ) : (
            <View style={[styles.profileCard, cardStyle]}>
              <Text style={[styles.cardTitle, titleStyle]}>解绑进度</Text>
              <Text style={[styles.caption, subStyle]}>
                {overview?.entries.length
                  ? `有 ${overview.entries.length} 笔解绑记录`
                  : '当前没有进行中的解绑记录'}
              </Text>
              <Pressable onPress={() => runAction('clock')} style={styles.pill}>
                <Text style={styles.pillText}>查看进度</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      ) : (
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={requestRefresh}
              tintColor="#C7F36B"
            />
          }
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 100 },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, titleStyle]}>我的</Text>
            {iconButton('refresh', '刷新余额', requestRefresh)}
            {iconButton('settings', '设置', () =>
              navigation.navigate(Routes.SETTINGS_VIEW),
            )}
          </View>
          <View style={styles.profileIntro}>
            <Image source={superfastLogo} style={styles.profileLogo} />
            <View style={styles.flex}>
              <Text style={[styles.profileName, titleStyle]} numberOfLines={1}>
                {account?.metadata?.name?.trim() || '我的钱包'}
              </Text>
              <Text style={[styles.caption, subStyle]}>本机加密钱包</Text>
            </View>
            <Pressable onPress={openWallets} style={styles.pill}>
              <Text style={styles.pillText}>钱包管理</Text>
            </Pressable>
          </View>
          <View style={[styles.profileCard, cardStyle]}>
            <View style={styles.assetHeading}>
              <View>
                <Text style={[styles.cardTitle, titleStyle]}>外观主题</Text>
                <Text style={[styles.caption, subStyle]}>
                  选择钱包的浅色或深色界面
                </Text>
              </View>
              <SuperfastIcon
                name={themeChoice === AppThemeKey.dark ? 'moon' : 'sun'}
                color={themeChoice === AppThemeKey.dark ? '#8DD8FF' : '#C7F36B'}
                size={22}
              />
            </View>
            <View style={styles.themeChoices}>
              {(
                [
                  [AppThemeKey.light, '浅色'],
                  [AppThemeKey.dark, '深色'],
                ] as const
              ).map(([theme, label]) => (
                <Pressable
                  key={theme}
                  accessibilityRole="radio"
                  accessibilityLabel={`${label}主题`}
                  accessibilityState={{ selected: themeChoice === theme }}
                  onPress={() => selectTheme(theme)}
                  style={[
                    styles.themeChoice,
                    {
                      backgroundColor:
                        themeChoice === theme
                          ? colors.mutedSurface
                          : colors.background,
                      borderColor:
                        themeChoice === theme ? '#C7F36B' : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.themeChoiceText,
                      {
                        color:
                          themeChoice === theme ? colors.text : colors.muted,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={[styles.profileCard, cardStyle]}>
            <View style={styles.assetHeading}>
              <Text style={[styles.cardTitle, titleStyle]}>
                我的资产 (SFAST)
              </Text>
              <Pressable onPress={openNetworks}>
                <Text style={styles.link}>网络管理 ›</Text>
              </Pressable>
            </View>
            <View style={styles.profileMetrics}>
              <View style={styles.flex}>
                <Text style={[styles.caption, subStyle]}>可用余额</Text>
                <Text
                  numberOfLines={1}
                  style={[styles.profileValue, titleStyle]}
                >
                  {value(overview?.available)}
                </Text>
              </View>
              <View style={styles.flex}>
                <Text style={[styles.caption, subStyle]}>已质押</Text>
                <Text
                  numberOfLines={1}
                  style={[styles.profileValue, titleStyle]}
                >
                  {value(overview?.staked)}
                </Text>
              </View>
            </View>
            <Text style={[styles.caption, subStyle]}>
              {statusLabel[displayStatus]}
            </Text>
          </View>
          <View style={styles.profileCards}>
            <Pressable
              onPress={() => runAction('clock')}
              style={[styles.profileMini, cardStyle]}
            >
              <SuperfastIcon name="clock" color="#FFB454" />
              <Text style={[styles.cardTitle, titleStyle]}>解绑进度</Text>
              <Text style={[styles.caption, subStyle]}>查看完成时间</Text>
            </Pressable>
            <Pressable
              onPress={() => runAction('rewards')}
              style={[styles.profileMini, cardStyle]}
            >
              <SuperfastIcon name="rewards" color="#8DD8FF" />
              <Text style={[styles.cardTitle, titleStyle]}>委托奖励</Text>
              <Text style={[styles.caption, subStyle]}>查看待领取收益</Text>
            </Pressable>
          </View>
          <View style={[styles.profileCard, cardStyle]}>
            <Text style={[styles.cardTitle, titleStyle]}>钱包服务</Text>
            <View style={styles.profileServices}>
              {actions
                .filter((item) =>
                  ['wallet', 'network', 'security', 'record', 'agent'].includes(
                    item.action,
                  ),
                )
                .map((item) => (
                  <Pressable
                    key={item.action}
                    onPress={() => runAction(item.action)}
                    style={styles.serviceItem}
                  >
                    <SuperfastIcon
                      name={item.icon}
                      color={item.color}
                      size={27}
                    />
                    <Text style={[styles.serviceLabel, titleStyle]}>
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
            </View>
          </View>
        </ScrollView>
      )}
      <View
        style={[
          styles.bottom,
          {
            bottom: insets.bottom + 10,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            elevation: hardwareTier === 'LOW' ? 0 : 4,
          },
        ]}
      >
        {(
          [
            {
              label: '总览',
              icon: 'home',
              onPress: () => setPage('home'),
              active: page === 'home',
            },
            {
              label: '资产',
              icon: 'asset',
              onPress: () => setPage('assets'),
              active: page === 'assets',
            },
            {
              label: '质押',
              icon: 'stake',
              onPress: () => setPage('staking'),
              active: page === 'staking',
            },
            {
              label: '我的',
              icon: 'user',
              onPress: () => setPage('profile'),
              active: page === 'profile',
            },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            accessibilityState={{ selected: !!item.active }}
            onPress={item.onPress}
            style={styles.bottomItem}
          >
            <SuperfastIcon
              name={item.icon}
              color={item.active ? colors.text : colors.muted}
              size={22}
            />
            <Text
              style={[
                styles.bottomLabel,
                {
                  color: item.active ? colors.text : colors.muted,
                  fontWeight: item.active ? '600' : '400',
                },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
