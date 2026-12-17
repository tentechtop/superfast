import { useState } from 'react';
import { Button, Form, Input, message } from 'antd';
import { Modal } from '@/renderer/components/Modal/Modal';
import { walletController } from '@/renderer/ipcRequest/rabbyx';

export function SuperfastNetworkModal({ open, onClose, onAdded }: {
  open: boolean; onClose(): void; onAdded(): void;
}) {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const input = await form.validateFields();
    setBusy(true);
    try {
      const result = await walletController.addSuperfastNetwork(input);
      if ('error' in result) throw new Error(result.error.message);
      message.success('superfast network verified and added');
      form.resetFields();
      onAdded();
      onClose();
    } catch {
      message.error('Network verification failed. Check the chain ID and all three endpoints.');
    } finally { setBusy(false); }
  };
  return <Modal title="Add superfast network" open={open} onCancel={onClose} footer={null} width={480} destroyOnClose>
    <p>Enter endpoints from your network operator. All three endpoints must identify the same chain. SFAST uses 18 decimals.</p>
    <Form form={form} layout="vertical" preserve={false}>
      {[
        ['cosmosChainId', 'Cosmos chain ID'],
        ['rpcUrl', 'EVM RPC URL'],
        ['restUrl', 'Cosmos REST URL'],
        ['cometRpcUrl', 'CometBFT RPC URL'],
      ].map(([name, label]) => <Form.Item key={name} name={name} label={label} rules={[{ required: true, whitespace: true }]}>
        <Input autoComplete="off" spellCheck={false} />
      </Form.Item>)}
      <Button type="primary" loading={busy} onClick={submit}>Verify and add</Button>
    </Form>
  </Modal>;
}
