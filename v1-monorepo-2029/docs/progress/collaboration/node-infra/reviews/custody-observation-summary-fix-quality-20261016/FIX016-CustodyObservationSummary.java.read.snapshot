package com.superfast.walletcustody;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Public metadata presentation only. Never reads or interprets the opaque177. */
final class CustodyObservationSummary {
  enum Failure { FORMAT, CONTEXT, COMPONENT, ACCESS, RESOURCE, READ }
  final String headline, note;
  final List<String> details;
  final boolean needsReview;
  final boolean authenticated = false, backupConfirmed = false,
      creationComplete = false, fresh = false, fundsAuthorized = false;

  private CustodyObservationSummary(String headline, String note,
      List<String> details, boolean needsReview) {
    this.headline = headline;
    this.note = note;
    this.details = Collections.unmodifiableList(new ArrayList<>(details));
    this.needsReview = needsReview;
  }

  static CustodyObservationSummary from(CustodyObservation.Snapshot s) {
    if (s == null) return failure(Failure.FORMAT);
    boolean pending = s.pendingPresent || s.cipherPending || s.responsibility == 2;
    boolean orphans = s.unownedKeys != 0 || s.unownedFiles != 0 || s.code == 13;
    // Only outer-frame contradictions. Key creation before ciphertext remains a
    // legitimate intermediate observation; opaque177 is never decoded here.
    boolean inconsistent = (!s.directoryPresent
        && (s.recordPresent || s.pendingPresent || s.guardSynchronized))
        || (!s.recordPresent && (s.guardSynchronized || s.revision != 0));
    boolean complete = s.code == 0 && !inconsistent && !pending
        && s.responsibility <= 1 && s.ciphertext <= 1 && s.keyKnown;
    boolean empty = s.code == 0 && s.keyKnown && !s.keyExists
        && !s.directoryPresent && !s.recordPresent && !s.cipherPresent
        && !pending && !orphans && !s.needsObservation
        && !s.guardSynchronized && s.revision == 0
        && s.responsibility == 0 && s.ciphertext == 0;
    String title;
    if (s.code != 0) title = codeText(s.code);
    else if (inconsistent || s.responsibility == 4 || s.ciphertext == 4 || !s.keyKnown) title = "本地状态未知";
    else if (s.responsibility == 3 || s.ciphertext == 2 || s.ciphertext == 3) title = "本地记录异常";
    else if (pending) title = "存在未完成写入";
    else if (orphans) title = "发现未归属数据";
    else if (empty) title = "未发现本地创建记录";
    else title = "本地状态待核查";
    boolean material = s.keyExists || s.cipherPresent || s.ciphertext != 0;
    String note = empty ? "" : material ? "需核查 · 未认证" : "需核查";
    List<String> lines = new ArrayList<>();
    lines.add("读取结果：" + codeText(s.code));
    lines.add("创建记录：" + new String[] {complete ? "未发现" : "未确认", "已记录", "不完整", "损坏", "未知"}[s.responsibility]);
    lines.add("密文状态：" + new String[] {complete ? "未发现" : "未确认", "匹配（未认证）", "不匹配", "损坏", "未知"}[s.ciphertext]);
    lines.add("关联密钥：" + (s.keyExists ? "存在" : !s.keyKnown || !complete ? "未确认" : "未发现"));
    lines.add("未归属密钥：" + count(s.unownedKeys, complete));
    lines.add("未归属文件：" + count(s.unownedFiles, complete));
    lines.add("记录目录：" + present(s.directoryPresent, complete));
    lines.add("记录文件：" + present(s.recordPresent, complete));
    lines.add("密文文件：" + present(s.cipherPresent, complete));
    lines.add("未完成记录写入：" + present(s.pendingPresent, complete));
    lines.add("未完成密文写入：" + present(s.cipherPending, complete));
    lines.add("保护文件同步：" + (s.guardSynchronized ? "已观察到" : "未确认"));
    lines.add("记录序号：" + (s.revision != 0 || complete ? Long.toString(s.revision) : "未取得"));
    lines.add("观察器要求核查：" + (s.needsObservation ? "是" : complete ? "否" : "未确认"));
    return new CustodyObservationSummary(title, note, lines, !empty);
  }

  static CustodyObservationSummary failure(Failure reason) {
    String message;
    switch (reason) {
      case FORMAT: message = "观察结果格式异常"; break;
      case CONTEXT: message = "无法确认应用环境"; break;
      case COMPONENT: message = "读取组件不可用"; break;
      case ACCESS: message = "无法读取本地状态"; break;
      case RESOURCE: message = "设备资源不足"; break;
      default: message = "读取失败";
    }
    return new CustodyObservationSummary(message, "需核查",
        Collections.singletonList("未取得完整观察结果"), true);
  }

  private static String present(boolean value, boolean complete) {
    return value ? "存在" : complete ? "未发现" : "未确认";
  }
  private static String count(long value, boolean complete) {
    return value != 0 ? value + (complete ? "" : "（已观察部分）")
        : complete ? "0" : "未确认";
  }
  private static String codeText(int code) {
    return new String[] {"读取完成", "读取参数异常", "设备资源不足", "本地环境不符合要求",
        "本地状态忙碌", "本地记录冲突", "存在未完成写入", "本地记录损坏", "读取失败",
        "写入结果未知", "观察结果已撤销", "观察已停止", "密钥状态未知", "发现未归属数据",
        "观察状态已使用", "随机源异常", "观察已取消"}[code];
  }
}
