import 'react-native-url-polyfill/auto';
import { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  AppFrame,
  WalletHome,
  ConnectionPanel,
  Button,
  CustodyObservationScreen,
  colors,
} from '@superfast/wallet-ui';

export default function App() {
  const [workspace, setWorkspace] = useState<'node' | 'wallet'>('node');
  const [observationOpen, setObservationOpen] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [focused, setFocused] = useState(true);
  const wide = useWindowDimensions().width >= 900;
  const closeObservation = useCallback(() => setObservationOpen(false), []);
  const changeWorkspace = (next: 'node' | 'wallet') => {
    closeObservation();
    setWorkspace(next);
  };
  useEffect(() => {
    const state = AppState.addEventListener('change', (next) => {
      setForeground(next === 'active');
      if (next !== 'active') closeObservation();
    });
    // An Android Modal can blur its host Activity; only backgrounding closes it.
    const blur =
      Platform.OS === 'android'
        ? AppState.addEventListener('blur', () => setFocused(false))
        : undefined;
    const focus =
      Platform.OS === 'android'
        ? AppState.addEventListener('focus', () => setFocused(true))
        : undefined;
    return () => {
      state.remove();
      blur?.remove();
      focus?.remove();
    };
  }, [closeObservation]);
  const workspaceActive = foreground && focused && !observationOpen;
  const openObservation = () => {
    if (workspace === 'wallet' && workspaceActive && AppState.currentState === 'active') {
      setObservationOpen(true);
    }
  };
  return (
    <>
      <AppFrame>
        <View style={styles.header}>
          <Text style={styles.brand}>superfast</Text>
          <View style={styles.tabs}>
            <Button
              label="节点管理"
              onPress={() => changeWorkspace('node')}
              secondary={workspace !== 'node'}
              accessibilityRole="tab"
              selected={workspace === 'node'}
            />
            <Button
              label="我的钱包"
              onPress={() => changeWorkspace('wallet')}
              secondary={workspace !== 'wallet'}
              accessibilityRole="tab"
              selected={workspace === 'wallet'}
            />
          </View>
        </View>
        <View style={[styles.layout, wide && styles.wide]}>
          {wide && (
            <View style={styles.sidebar}>
              <Text style={styles.sideLabel}>{workspace === 'node' ? '总览' : '资产助理'}</Text>
            </View>
          )}
          <View style={styles.main}>
            <View
              style={workspace === 'wallet' ? undefined : styles.hidden}
              accessibilityElementsHidden={workspace !== 'wallet'}
              importantForAccessibility={workspace === 'wallet' ? 'auto' : 'no-hide-descendants'}
            >
              {Platform.OS === 'android' && (
                <View style={styles.observationEntry}>
                  <Button
                    label="本地钱包状态"
                    secondary
                    disabled={!workspaceActive}
                    onPress={openObservation}
                  />
                </View>
              )}
              <WalletHome active={workspace === 'wallet' && workspaceActive} />
            </View>
            <View
              style={workspace === 'node' ? styles.nodeContent : styles.hidden}
              accessibilityElementsHidden={workspace !== 'node'}
              importantForAccessibility={workspace === 'node' ? 'auto' : 'no-hide-descendants'}
            >
              <Text style={styles.heading}>节点总览</Text>
              <Text style={styles.description}>连接节点，查看实际运行状态。</Text>
              <View style={[styles.cards, wide && styles.wide]}>
                <View style={styles.sync}>
                  <Text style={styles.cardTitle}>链同步</Text>
                  <Text style={styles.unknown}>—</Text>
                  <Text style={styles.description}>尚无已验证的链状态</Text>
                </View>
                <View style={styles.connection}>
                  <ConnectionPanel
                    title="节点运行服务"
                    active={workspace === 'node' && workspaceActive}
                  />
                </View>
              </View>
              <View style={styles.notice}>
                <Text style={styles.description}>
                  管理服务尚未开放；钱包签名登录完成后才能执行管理操作。
                </Text>
              </View>
            </View>
          </View>
        </View>
      </AppFrame>
      {observationOpen && workspace === 'wallet' && foreground && (
        <Modal
          visible
          presentationStyle="fullScreen"
          animationType="none"
          onRequestClose={closeObservation}
        >
          <SafeAreaProvider style={styles.observationPage}>
            <StatusBar barStyle="light-content" />
            <CustodyObservationScreen onClose={closeObservation} />
          </SafeAreaProvider>
        </Modal>
      )}
    </>
  );
}
const styles = StyleSheet.create({
  observationEntry: { alignItems: 'flex-start', marginBottom: 16 },
  observationPage: { flex: 1 },
  hidden: { display: 'none' },
  nodeContent: { gap: 20 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    flexWrap: 'wrap',
  },
  brand: { color: colors.text, fontSize: 24, fontWeight: '600' },
  tabs: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  layout: { gap: 24 },
  wide: { flexDirection: 'row' },
  sidebar: {
    width: 76,
    backgroundColor: colors.soft,
    paddingVertical: 24,
    alignItems: 'center',
    borderRadius: 16,
  },
  sideLabel: { color: colors.text, fontSize: 12 },
  main: { flex: 1, gap: 20 },
  heading: { color: colors.text, fontSize: 34, fontWeight: '500' },
  description: { color: colors.secondaryText, fontSize: 14, lineHeight: 22 },
  cards: { gap: 20 },
  sync: {
    minWidth: 200,
    padding: 24,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderColor: colors.soft,
    borderWidth: 1,
    gap: 20,
  },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: '500' },
  unknown: { color: colors.text, fontSize: 46 },
  connection: { flex: 1 },
  notice: { padding: 20, borderRadius: 14, backgroundColor: colors.soft },
});
