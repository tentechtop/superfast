/** Standalone diagnostic entry; never imported by wallet or admin product UI. */
import React, { useEffect, useState } from 'react';
import { AppRegistry, ScrollView, StyleSheet, Text, View } from 'react-native';
import { runNativeAccountReviewDiagnostic } from './runner';

let completedReport;
function Diagnostic() {
  const [report, setReport] = useState(completedReport);
  useEffect(() => {
    if (completedReport === undefined) {
      completedReport = runNativeAccountReviewDiagnostic();
      console.log(`SUPERFAST_ACCOUNT_REVIEW_NATIVE_RESULT:${JSON.stringify(completedReport)}`);
    }
    setReport(completedReport);
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>账户声明核对诊断</Text>
      <Text style={styles.description}>
        独立诊断使用公开静态字节，仅核对未认证声明与失效控制，不连接节点、不签名、不提交交易。
      </Text>
      <View style={styles.card}>
        <Text selectable style={styles.result}>
          {report === undefined
            ? 'Hermes 原生诊断运行中'
            : `结果：${report.result}\n案例：${report.counts.cases}\n通过：${report.counts.passed}\n失败：${report.counts.failed}\n完整原始声明：${report.counts.rawFacts}\n实际 Hermes：${report.engine.hermesInternalPresent}`}
        </Text>
      </View>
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
  detail: { color: '#d4d4d4', fontSize: 13, lineHeight: 20 },
});
AppRegistry.registerComponent('SuperfastWallet', () => Diagnostic);
