const element = id => document.getElementById(id);
const api = window.superfastHost;
function showError(id, error) {
  const target = element(id);
  target.textContent = error?.message?.replace(/^Error invoking remote method '[^']+': Error: /, '') || '操作未完成。';
  target.hidden = false;
}
if (!api) {
  element('version').textContent = '宿主接口不可用';
  document.querySelectorAll('button').forEach(button => { button.disabled = true; });
} else {
  const networkFields = ['rpc-url', 'chain-id', 'address'];
  let networkRevision = 0;
  let networkBusy = false;
  const networkInput = () => ({
    rpcUrl: element('rpc-url').value.trim(),
    expectedChainId: element('chain-id').value.trim(),
    address: element('address').value.trim(),
  });
  const inputMatches = input => {
    const current = networkInput();
    return Object.keys(input).every(key => input[key] === current[key]);
  };
  const clearNetworkResult = () => {
    element('network-result').hidden = true;
    element('network-error').hidden = true;
    for (const id of ['result-chain', 'result-block', 'result-balance']) element(id).textContent = '—';
    element('result-scope').textContent = '';
  };
  for (const id of networkFields) {
    const invalidate = () => { networkRevision++; clearNetworkResult(); };
    element(id).addEventListener('input', invalidate);
    element(id).addEventListener('change', invalidate);
  }
  api.getStatus().then(status => {
    element('version').textContent = 'v' + status.version;
  }).catch(error => showError('network-error', error));
  element('network-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (networkBusy) return;
    networkBusy = true;
    const input = networkInput();
    const revision = ++networkRevision;
    const isCurrent = () => revision === networkRevision && inputMatches(input);
    element('network-submit').disabled = true;
    clearNetworkResult();
    try {
      const result = await api.inspectNetwork(input);
      if (!isCurrent()) return;
      if ((result.address ?? '') !== input.address || BigInt(result.chainId) !== BigInt(input.expectedChainId)) {
        throw new Error('查询结果与请求的网络或账户不匹配，请重新检查。');
      }
      element('result-chain').textContent = result.chainId;
      element('result-block').textContent = result.blockNumber;
      element('result-balance').textContent = result.balanceSfast === null ? '未填写地址' : result.balanceSfast;
      element('result-scope').textContent = '查询接口：' + input.rpcUrl + ' · 地址：' + (input.address || '未填写');
      element('network-result').hidden = false;
    } catch (error) { if (isCurrent()) showError('network-error', error); }
    finally { networkBusy = false; element('network-submit').disabled = false; }
  });
  element('inspect-extension').addEventListener('click', async () => {
    element('inspect-extension').disabled = true;
    element('extension-error').hidden = true;
    try {
      const result = await api.inspectLocalExtension();
      if (!result) return;
      element('extension-name').textContent = result.name;
      element('extension-version').textContent = 'v' + result.version + ' · MV' + result.manifestVersion;
      element('extension-files').textContent = result.fileCount + ' 个文件 · ' + result.totalBytes + ' 字节 · 仅校验，未执行';
      element('extension-digest').textContent = result.digest;
      element('extension-reasons').textContent = result.reasons.join(' ');
      element('extension-result').hidden = false;
    } catch (error) { showError('extension-error', error); }
    finally { element('inspect-extension').disabled = false; }
  });
}

