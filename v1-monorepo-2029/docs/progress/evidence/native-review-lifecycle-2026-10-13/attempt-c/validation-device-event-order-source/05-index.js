/** Standalone lifecycle diagnostic, never imported by either product APP. */
import React, { useEffect, useRef, useState } from 'react';
import { AppRegistry, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { startNativeLifecycleDiagnostic } from './runner';

function Diagnostic() {
  const control = useRef();
  const [phase, setPhase] = useState('initializing');
  const [report, setReport] = useState();
  useEffect(() => {
    const owned = startNativeLifecycleDiagnostic(
      (event) => {
        console.log(`SUPERFAST_REVIEW_LIFECYCLE_EVENT:${JSON.stringify(event)}`);
        setPhase(event.phase);
      },
      (result) => {
        console.log(`SUPERFAST_REVIEW_LIFECYCLE_RESULT:${JSON.stringify(result)}`);
        setReport(result);
      },
    );
    control.current = owned;
    return () => {
      owned.cleanup();
      if (control.current === owned) control.current = undefined;
    };
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>原生核对生命周期诊断</Text>
      <Text style={styles.description}>
        独立诊断仅使用一条公开静态声明，核对原生时钟、真实前后台和通知栏焦点事件。不连接网络，不签名，不提交交易。
      </Text>
      <View style={styles.card}>
        <Text
          selectable
          style={styles.result}
        >{`阶段：${phase}\n结果：${report?.result ?? '等待真实设备事件'}`}</Text>
      </View>
      <Pressable
        testID="dispose-review-controller"
        accessibilityRole="button"
        accessibilityLabel="销毁核对控制器"
        onPress={() => control.current?.disposeFromButton()}
        style={styles.button}
      >
        <Text style={styles.buttonText}>销毁核对控制器</Text>
      </Pressable>
      <Text style={styles.description}>
        顺序：等待 ready → 返回桌面 → 返回本应用 → 展开/关闭通知栏 → 点击销毁 →
        再返回桌面并返回本应用。
      </Text>
      {report !== undefined && (
        <Text selectable style={styles.detail}>
          {JSON.stringify(report)}
        </Text>
      )}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: 24, paddingTop: 48, backgroundColor: '#181818' },
  title: { color: '#f2f2f2', fontSize: 22, fontWeight: '700', marginBottom: 12 },
  description: { color: '#c5c5c5', fontSize: 15, lineHeight: 23, marginBottom: 20 },
  card: { backgroundColor: '#303030', padding: 18, borderRadius: 12, marginBottom: 20 },
  result: { color: '#f2f2f2', fontSize: 17, lineHeight: 25 },
  button: { backgroundColor: '#bb6a30', padding: 16, borderRadius: 10, marginBottom: 20 },
  buttonText: { color: '#ffffff', fontSize: 17, textAlign: 'center' },
  detail: { color: '#d4d4d4', fontSize: 13, lineHeight: 20 },
});
AppRegistry.registerComponent('SuperfastWallet', () => Diagnostic);
