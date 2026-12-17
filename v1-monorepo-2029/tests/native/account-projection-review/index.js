/** Separate diagnostic uses static public facts, never product balances. */
import React, { useEffect, useState } from 'react';
import { AppRegistry, ScrollView, StyleSheet, Text, View } from 'react-native';
import { runNativeAccountProjectionReviewDiagnostic } from './runner';
let completedReport;
let pending;
function Diagnostic() {
  const [report, setReport] = useState(completedReport);
  useEffect(() => {
    let alive = true;
    if (pending === undefined)
      pending = runNativeAccountProjectionReviewDiagnostic().then((result) => {
        completedReport = result;
        console.log(`SUPERFAST_ACCOUNT_PROJECTION_REVIEW_NATIVE_RESULT:${JSON.stringify(result)}`);
        return result;
      });
    pending.then((result) => {
      if (alive) setReport(result);
    });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>账户计算与核对绑定诊断</Text>
      <Text style={styles.description}>
        独立公开资料，仅核对完整计算结果绑定和原生时钟失效。给定状态未经认证，不签名、不提交交易。
      </Text>
      <View style={styles.card}>
        <Text selectable style={styles.result}>
          {report === undefined
            ? 'Hermes 原生组合与实际时效诊断运行中'
            : `结果：${report.result}\n案例：${report.counts.cases}\n通过：${report.counts.passed}\n失败：${report.counts.failed}\n计划资料：${report.counts.planFacts}\n完整成功：${report.counts.projectionSuccesses}\n拒绝：${report.counts.planRefusals}\n实际 Hermes：${report.engine.hermesInternalPresent}`}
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
