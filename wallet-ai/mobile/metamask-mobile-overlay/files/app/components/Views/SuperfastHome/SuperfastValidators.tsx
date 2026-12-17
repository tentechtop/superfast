/* Approved superfast palette and theme-dependent styles. */
/* eslint-disable @metamask/design-tokens/color-no-hex, react-native/no-color-literals, react-native/no-inline-styles */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import {
  NavigationProp,
  ParamListBase,
  useIsFocused,
  useNavigation,
} from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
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
import { toValidatorAddress } from '../../../util/superfast/address';
import {
  isLocalForwardedProfile,
  normalizeEndpoint,
  verifySuperfastNetwork,
} from '../../../util/superfast/network';
import { loadSuperfastProfile } from '../../../util/superfast/profileStorage';
import {
  ChainValidator,
  readOwnCommission,
  readValidators,
} from '../../../util/superfast/validators';
import { SuperfastIcon } from './SuperfastIcon';
import styles from './validatorStyles';

type QueryState = 'loading' | 'offline' | 'unconfigured' | 'error' | 'ready';
interface Snapshot {
  key: string;
  validators: ChainValidator[];
  own: boolean;
  commission?: string;
}
const labels: Record<QueryState, string> = {
  loading: '正在核验网络并查询',
  offline: '网络不可用',
  unconfigured: '请先配置并选择 superfast 网络',
  error: '查询失败，点按重试',
  ready: '链上查询结果',
};

export default function SuperfastValidators() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const account = useSelector(selectSelectedInternalAccount);
  const provider = useSelector(selectProviderConfig);
  const clientId = useSelector(selectSelectedNetworkClientId);
  const unlocked = useSelector(selectIsUnlocked);
  const focused = useIsFocused();
  const tier = useNetworkTier();
  const hardware = useMemo(() => getHardwareTier(), []);
  const { themeAppearance } = useTheme();
  const dark = themeAppearance === AppThemeKey.dark;
  const insets = useSafeAreaInsets();
  const [active, setActive] = useState(
    AppState.currentState !== 'background' &&
      AppState.currentState !== 'inactive',
  );
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [state, setState] = useState<QueryState>('loading');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const generation = useRef(0);
  const address = account?.address ?? '';
  const binding = `${account?.id ?? ''}|${address}|${clientId ?? ''}|${provider.chainId}|${provider.rpcUrl ?? ''}|${provider.ticker}`;
  const current =
    focused && active && unlocked && snapshot?.key === binding
      ? snapshot
      : undefined;
  const displayState = state === 'ready' && !current ? 'loading' : state;
  const colors = dark
    ? {
        background: '#0b1017',
        surface: '#141c27',
        border: '#293544',
        text: '#f4f6f8',
        muted: '#a4abb4',
      }
    : {
        background: '#f4f7f2',
        surface: '#fff',
        border: '#dce6dc',
        text: '#17191d',
        muted: '#6b7280',
      };

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      generation.current += 1;
      setActive(next === 'active');
      if (next !== 'active') {
        setSnapshot(undefined);
        setRefreshing(false);
      }
    });
    return () => subscription?.remove?.();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const started = generation.current;
    const valid = () => !cancelled && generation.current === started;
    if (!focused || !active || !unlocked) {
      setRefreshing(false);
      return () => {
        cancelled = true;
      };
    }
    if (!address || provider.ticker !== 'SFAST' || !provider.rpcUrl) {
      setSnapshot(undefined);
      setState('unconfigured');
      setRefreshing(false);
      return () => {
        cancelled = true;
      };
    }
    setState('loading');
    (async () => {
      try {
        const profile = await loadSuperfastProfile(provider.chainId);
        if (
          !profile ||
          profile.rpcUrl !== normalizeEndpoint(provider.rpcUrl ?? '')
        ) {
          if (valid()) {
            setSnapshot(undefined);
            setState('unconfigured');
            setRefreshing(false);
          }
          return;
        }
        if (tier === 'NONE' && !isLocalForwardedProfile(profile)) {
          if (valid()) {
            setSnapshot(undefined);
            setState('offline');
            setRefreshing(false);
          }
          return;
        }
        const validators = await readValidators(profile);
        const own = validators.some(
          (validator) => validator.address === toValidatorAddress(address),
        );
        let commission: string | undefined;
        if (own) {
          try {
            commission = await readOwnCommission(profile, address);
          } catch {
            commission = undefined;
          }
        }
        await verifySuperfastNetwork(profile);
        const after = await loadSuperfastProfile(provider.chainId);
        if (JSON.stringify(after) !== JSON.stringify(profile))
          throw new Error('Network changed.');
        if (valid()) {
          setSnapshot({ key: binding, validators, own, commission });
          setState('ready');
          setRefreshing(false);
        }
      } catch {
        if (valid()) {
          setState('error');
          setRefreshing(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    focused,
    active,
    unlocked,
    tier,
    address,
    provider.ticker,
    provider.rpcUrl,
    provider.chainId,
    binding,
    retry,
  ]);

  const requestRefresh = () => {
    if (refreshing || !focused || !active || !unlocked) return;
    setRefreshing(true);
    setRetry((count) => count + 1);
  };

  const renderValidator = ({ item }: { item: ChainValidator }) => {
    const chainStatus = item.jailed
      ? '已被暂时禁用'
      : item.status === 'BOND_STATUS_BONDED'
        ? '已绑定'
        : item.status === 'BOND_STATUS_UNBONDING'
          ? '解绑中'
          : item.status === 'BOND_STATUS_UNBONDED'
            ? '未绑定'
            : '状态未知';
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          Alert.alert(
            item.moniker || '验证者',
            `验证者地址\n${item.address}\n\n质押总额：${item.tokens} SFAST\n佣金比例：${item.commissionPercent}%\n状态：${chainStatus}`,
            [
              { text: '关闭', style: 'cancel' },
              {
                text: '复制地址',
                onPress: () => Clipboard.setString(item.address),
              },
            ],
          )
        }
        style={[
          styles.row,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.rowTop}>
          <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
            {item.moniker || '未命名验证者'}
          </Text>
          <Text
            style={[
              styles.status,
              {
                color: item.jailed
                  ? '#c43e3e'
                  : item.status === 'BOND_STATUS_BONDED'
                    ? '#87b83f'
                    : colors.muted,
              },
            ]}
          >
            {chainStatus}
          </Text>
        </View>
        <Text
          numberOfLines={1}
          style={[styles.address, { color: colors.muted }]}
        >
          {item.address}
        </Text>
        <View style={styles.rowTop}>
          <Text style={[styles.muted, { color: colors.muted }]}>
            质押 {item.tokens} SFAST
          </Text>
          <Text style={[styles.muted, { color: colors.muted }]}>
            佣金 {item.commissionPercent}%
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回"
          onPress={() => navigation.goBack()}
          style={styles.back}
        >
          <SuperfastIcon name="chevron" color={colors.text} size={22} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>验证者</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="刷新验证者"
          onPress={requestRefresh}
          style={styles.back}
        >
          <SuperfastIcon name="refresh" color={colors.text} size={21} />
        </Pressable>
      </View>
      <FlatList
        data={current?.validators ?? []}
        keyExtractor={(item) => item.address}
        renderItem={renderValidator}
        initialNumToRender={hardware === 'LOW' ? 6 : 10}
        windowSize={hardware === 'LOW' ? 5 : 9}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: insets.bottom + 24 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={requestRefresh}
            tintColor="#c7f36b"
          />
        }
        ListHeaderComponent={
          <>
            <View
              style={[
                styles.summary,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.name, { color: colors.text }]}>
                我的验证者佣金
              </Text>
              <Text style={[styles.amount, { color: colors.text }]}>
                {current?.own ? (current.commission ?? '--') : '--'}{' '}
                <Text style={[styles.muted, { color: colors.muted }]}>
                  SFAST
                </Text>
              </Text>
              <Text style={[styles.muted, { color: colors.muted }]}>
                {!current
                  ? '连接网络后查看'
                  : !current.own
                    ? '当前账户未出现在验证者列表中'
                    : current.commission === undefined
                      ? '佣金查询失败'
                      : '当前可领取佣金'}
              </Text>
              <Pressable
                onPress={() =>
                  Alert.alert(
                    '功能尚未完成',
                    '佣金领取的交易确认仍在开发与验收中。',
                  )
                }
                style={styles.action}
              >
                <Text style={styles.actionText}>领取佣金（未开放）</Text>
              </Pressable>
            </View>
            <Pressable onPress={requestRefresh} style={styles.heading}>
              <Text style={[styles.name, { color: colors.text }]}>
                验证者列表
              </Text>
              <Text style={[styles.muted, { color: colors.muted }]}>
                {labels[displayState]}
              </Text>
            </Pressable>
          </>
        }
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.muted }]}>
            {displayState === 'ready'
              ? '链上没有查询到验证者'
              : labels[displayState]}
          </Text>
        }
      />
    </View>
  );
}
