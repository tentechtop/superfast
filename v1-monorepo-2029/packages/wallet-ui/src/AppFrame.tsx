import type { PropsWithChildren } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { colors } from './theme';

export function AppFrame({ children }: PropsWithChildren) {
  const content = (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
  if (Platform.OS === 'windows') return <View style={styles.fill}>{content}</View>;
  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle="dark-content"
        backgroundColor={
          Platform.OS === 'android' && Platform.Version < 35 ? colors.background : undefined
        }
      />
      <SafeAreaView style={styles.fill}>{content}</SafeAreaView>
    </SafeAreaProvider>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 24, gap: 24, flexGrow: 1 },
});
