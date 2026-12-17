import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Form, Input } from 'antd';
import { useWallet } from '@/ui/utils';
import {
  SuperfastNetworkError,
  SuperfastNetworkInput,
  verifySuperfastNetwork,
} from '@/utils/superfastNetwork';

export function SuperfastNetworkForm({
  onAdded,
}: {
  onAdded: () => Promise<void>;
}) {
  const wallet = useWallet();
  const [form] = Form.useForm<SuperfastNetworkInput>();
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const addNetwork = async () => {
    if (pending.current) return;
    let input: SuperfastNetworkInput;
    try {
      input = await form.validateFields();
    } catch {
      return;
    }
    // A second submit may have waited on field validation at the same time.
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    setSuccess(false);
    try {
      const network = await verifySuperfastNetwork(input, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const result = await wallet.addCustomTestnet(network);
      if ('error' in result) {
        throw new Error(`保存网络失败：${result.error.message}`);
      }
      if (controller.signal.aborted) return;
      await onAdded();
      if (controller.signal.aborted) return;
      setSuccess(true);
      setExpanded(false);
      form.resetFields();
    } catch (failure) {
      if (controller.signal.aborted) return;
      const text =
        failure instanceof Error ? failure.message : '添加网络失败，请重试';
      setError(text);
      if (failure instanceof SuperfastNetworkError && failure.field) {
        form.setFields([{ name: failure.field, errors: [text] }]);
      }
    } finally {
      if (pending.current === controller) pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <section className="mx-20 mb-20 p-16 rounded-[8px] bg-r-neutral-card1">
      <Button
        block
        type="primary"
        onClick={() => setExpanded(!expanded)}
        disabled={busy}
      >
        {expanded ? '收起 superfast 网络设置' : '添加 superfast 网络'}
      </Button>
      {success && (
        <Alert
          className="mt-12"
          type="success"
          showIcon
          message="superfast 网络已添加，SFAST 精度为 18 位"
        />
      )}
      {expanded && (
        <Form
          form={form}
          layout="vertical"
          onFinish={addNetwork}
          className="mt-16"
        >
          <p className="text-r-neutral-body text-[12px] leading-[18px] mb-16">
            填写你信任的节点。保存前会核对 EVM、Cosmos REST 与 CometBFT 的链
            ID；这只能确认配置一致，不能证明节点可信。SFAST 使用 18
            位精度。当前没有预设主网。
          </p>
          <Form.Item
            name="cosmosChainId"
            label="Cosmos Chain ID"
            rules={[{ required: true, message: '请输入 Cosmos Chain ID' }]}
          >
            <Input
              disabled={busy}
              autoComplete="off"
              placeholder="superfast-末段数字（以节点配置为准）"
            />
          </Form.Item>
          <Form.Item
            name="rpcUrl"
            label="EVM RPC 地址"
            rules={[{ required: true, message: '请输入 EVM RPC 地址' }]}
          >
            <Input
              disabled={busy}
              autoComplete="off"
              placeholder="HTTP(S) JSON-RPC 地址"
            />
          </Form.Item>
          <Form.Item
            name="restUrl"
            label="Cosmos REST 地址"
            rules={[{ required: true, message: '请输入 Cosmos REST 地址' }]}
          >
            <Input
              disabled={busy}
              autoComplete="off"
              placeholder="HTTP(S) REST 基础地址"
            />
          </Form.Item>
          <Form.Item name="cometRpcUrl" label="CometBFT RPC 地址" rules={[{ required: true, message: '请输入 CometBFT RPC 地址' }]}>
            <Input disabled={busy} autoComplete="off" placeholder="HTTP(S) CometBFT 基础地址" />
          </Form.Item>
          <p className="text-r-neutral-body text-[12px] leading-[18px] mb-12">
            公网地址须使用 HTTPS，本机 localhost / 127.0.0.1 / [::1] 可使用
            HTTP。保存后每次访问该网络仍会核验链 ID；此入口添加 EVM 网络，暂不提供
            Cosmos 质押与治理功能。
          </p>
          {error && (
            <Alert className="mb-12" type="error" showIcon message={error} />
          )}
          <Button block type="primary" htmlType="submit" loading={busy}>
            {busy ? '正在核对并保存…' : '验证并添加网络'}
          </Button>
        </Form>
      )}
    </section>
  );
}
