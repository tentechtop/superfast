/** Isolated diagnostic entry. Never imported by a product entry. */
import React, { useEffect, useState } from 'react';
import { AppRegistry, ScrollView, StyleSheet, Text, View } from 'react-native';
import { runNativeAccountCodecDiagnostic } from './runner';

let completedReport;
function Diagnostic() {
  const [report, setReport] = useState(completedReport);
  useEffect(() => {
    if (completedReport === undefined) {
      completedReport = runNativeAccountCodecDiagnostic();
      // The report contains only test accounting, runtime properties and failure labels.
      console.log(`SUPERFAST_CODEC_NATIVE_RESULT:${JSON.stringify(completedReport)}`);
    }
    setReport(completedReport);
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>编码器诊断，非钱包/资金功能</Text>
      <Text style={styles.description}>
        仅运行静态测试数据。此诊断不连接节点、不签名、不提交交易。
      </Text>
      <View style={styles.card}>
        <Text selectable style={styles.result}>
          {report === undefined
            ? 'Hermes 原生诊断运行中'
            : `结果：${report.result}\n案例：${report.counts.cases}\n通过：${report.counts.passed}\n失败：${report.counts.failed}\n静态事实：${report.counts.fixtureCases}\n前缀检查：${report.counts.prefixChecks}\n实际 Hermes：${report.engine.hermesInternalPresent}`}
        </Text>
      </View>
      {report !== undefined && (
        <>
          <Text style={styles.subtitle}>运行时支持情况</Text>
          {report.featureCases.map((feature) => (
            <Text selectable key={feature.name} style={styles.detail}>
              {`${feature.name}: ${feature.status}${feature.reason === undefined ? '' : ` (${feature.reason})`}`}
            </Text>
          ))}
          <Text selectable style={styles.detail}>
            {`引擎：${JSON.stringify(report.engine.runtimeProperties)}\n错误：${JSON.stringify(report.errors)}`}
          </Text>
          <Text selectable style={styles.detail}>
            {JSON.stringify(report)}
          </Text>
        </>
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
  subtitle: { color: '#e4a375', fontSize: 17, fontWeight: '600', marginBottom: 10 },
  detail: { color: '#d4d4d4', fontSize: 13, lineHeight: 20, marginBottom: 6 },
});
AppRegistry.registerComponent('SuperfastWallet', () => Diagnostic);
