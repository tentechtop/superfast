/** Standalone pure calculation diagnostic, separate from product balances. */
import React, { useEffect, useState } from 'react';
import { AppRegistry, ScrollView, StyleSheet, Text, View } from 'react-native';
import { runNativeAccountProjectionDiagnostic } from './runner';

let completedReport;
function Diagnostic() {
  const [report, setReport] = useState(completedReport);
  useEffect(() => {
    if (completedReport === undefined) {
      const complete = runNativeAccountProjectionDiagnostic();
      // Android limits one log record. Every case still runs; the final marker
      // keeps complete counts, engine, boundaries and errors while omitting
      // successful case names. Failure names remain visible.
      completedReport = {
        ...complete,
        cases: complete.cases.filter((entry) => entry.result === 'failed'),
        successfulCaseNamesOmitted: true,
      };
      console.log(`SUPERFAST_ACCOUNT_PROJECTION_NATIVE_RESULT:${JSON.stringify(completedReport)}`);
    }
    setReport(completedReport);
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>账户给定状态计算诊断</Text>
      <Text style={styles.description}>
        公开测试资料仅验证转账、关闭与费用的精确计算。给定账户状态未经认证，结果不是链上余额、签名授权或真实回执。
      </Text>
      <View style={styles.card}>
        <Text selectable style={styles.result}>
          {report === undefined
            ? 'Hermes 原生计算运行中'
            : `结果：${report.result}\n案例：${report.counts.cases}\n通过：${report.counts.passed}\n失败：${report.counts.failed}\n计划资料：${report.counts.planFacts}\n分类资料：${report.counts.classificationFacts}\n实际 Hermes：${report.engine.hermesInternalPresent}`}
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
