import { useEffect } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
  requireNativeComponent,
  type ViewProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { agentColors as c } from './agentTheme';
import { WalletIcon } from './WalletIcon';

// Only a view registration lookup. Public observations stay inside the native
// panel; no snapshot, wallet identifier, path or authorization crosses JS.
function nativePanel() {
  if (Platform.OS !== 'android') return null;
  try {
    return UIManager.getViewManagerConfig('SuperfastCustodyObservation')
      ? requireNativeComponent<ViewProps>('SuperfastCustodyObservation')
      : null;
  } catch {
    return null;
  }
}
const NativePanel = nativePanel();

export function CustodyObservationScreen({ onClose }: { onClose(): void }) {
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="返回"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <WalletIcon name="back" />
        </Pressable>
        <Text style={styles.title}>本地钱包状态</Text>
      </View>
      {NativePanel ? (
        <NativePanel style={styles.panel} />
      ) : (
        <View style={styles.unavailable}>
          <Text style={styles.message}>
            {Platform.OS === 'android'
              ? '当前版本暂不支持本地钱包状态'
              : '本平台暂不支持本地钱包状态'}
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.65 },
  title: { color: c.text, fontSize: 20, fontWeight: '600', marginLeft: 8 },
  panel: { flex: 1, width: '100%' },
  unavailable: { flex: 1, padding: 24 },
  message: { color: c.secondaryText, fontSize: 15 },
});
