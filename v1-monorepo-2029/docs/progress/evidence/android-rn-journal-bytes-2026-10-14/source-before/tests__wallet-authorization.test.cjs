const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  AuthorizationError,
  createAuthorizationSession,
  defaultAuthorizationLimits,
} = require('../.build/shared/wallet-ui/src/authorization.js');

// Public, opaque test carriers only. No transaction schema, private keys,
// network balances, simulation success, or real user gesture is asserted.
function prepared() {
  return {
    unsignedBytes: Uint8Array.of(0x53, 0x46, 0x01, 0x00, 0xff),
    context: {
      networkID: new Uint8Array(32).fill(1),
      genesisHash: new Uint8Array(32).fill(2),
      chainID: Uint8Array.from([3, ...new Array(31).fill(0)]),
      rulesHash: new Uint8Array(32).fill(4),
      accountContextBytes: Uint8Array.of(5, 0, 0, 0, 6),
    },
    revision: 1,
    displayBindingBytes: Uint8Array.of(0x10, 0x11, 0x12),
    simulationBindingBytes: Uint8Array.of(0x20, 0x21, 0x22),
    expiresAtMs: 1_500,
  };
}

function harness(limits = defaultAuthorizationLimits()) {
  let time = 1_000;
  const session = createAuthorizationSession(limits, () => time);
  session.setForeground(true);
  return {
    session,
    setTime(value) {
      time = value;
    },
  };
}

function throwsCode(action, code) {
  assert.throws(action, (error) => {
    assert.ok(error instanceof AuthorizationError);
    assert.equal(error.code, code);
    assert.equal(error.message, code);
    return true;
  });
}

function permit(h, value = prepared()) {
  const review = h.session.review(value);
  return h.session.confirm(review, value);
}

test('requires trusted foreground and releases exactly one copied preparation per confirmation', () => {
  const session = createAuthorizationSession(defaultAuthorizationLimits(), () => 1_000);
  const value = prepared();
  throwsCode(() => session.review(value), 'NOT_FOREGROUND');
  session.setForeground(true);
  const review = session.review(value);
  assert.deepEqual(session.inspect(review), value);
  const allowed = session.confirm(review, value);
  throwsCode(() => session.confirm(review, value), 'INVALID_REVIEW');
  const released = session.consume(allowed, value);
  assert.deepEqual(released, value);
  assert.notEqual(released, value);
  assert.notEqual(released.unsignedBytes, value.unsignedBytes);
  assert.notEqual(released.context.accountContextBytes, value.context.accountContextBytes);
  throwsCode(() => session.consume(allowed, value), 'INVALID_PERMIT');
});

test('boolean, AI-shaped, cloned, serialized, prototype-derived and cross-instance handles grant nothing', () => {
  const h = harness();
  const other = harness();
  const value = prepared();
  const review = h.session.review(value);
  const forged = [
    null,
    undefined,
    0,
    true,
    'confirmed',
    { confirmed: true },
    {},
    { ...review },
    Object.create(review),
    JSON.parse(JSON.stringify(review)),
  ];
  for (const handle of forged) throwsCode(() => h.session.confirm(handle, value), 'INVALID_REVIEW');
  throwsCode(() => other.session.confirm(review, value), 'INVALID_REVIEW');
  const allowed = h.session.confirm(review, value);
  for (const handle of [...forged, review, { ...allowed }, Object.create(allowed)]) {
    throwsCode(() => h.session.consume(handle, value), 'INVALID_PERMIT');
  }
  throwsCode(() => other.session.consume(allowed, value), 'INVALID_PERMIT');
  assert.deepEqual(h.session.consume(allowed, value), value);
});

test('confirmation binds every raw carrier, both evidence references, revision and expiry', async (t) => {
  const mutations = {
    unsigned: (value) => {
      value.unsignedBytes[4] ^= 1;
    },
    network: (value) => {
      value.context.networkID[31] ^= 1;
    },
    genesis: (value) => {
      value.context.genesisHash[31] ^= 1;
    },
    chain: (value) => {
      value.context.chainID[31] ^= 1;
    },
    rules: (value) => {
      value.context.rulesHash[31] ^= 1;
    },
    account: (value) => {
      value.context.accountContextBytes[4] ^= 1;
    },
    display: (value) => {
      value.displayBindingBytes[2] ^= 1;
    },
    simulation: (value) => {
      value.simulationBindingBytes[2] ^= 1;
    },
    revision: (value) => {
      value.revision += 1;
    },
    expiry: (value) => {
      value.expiresAtMs += 1;
    },
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    await t.test(name, () => {
      const h = harness();
      const reviewed = prepared();
      const review = h.session.review(reviewed);
      const changed = prepared();
      mutate(changed);
      throwsCode(() => h.session.confirm(review, changed), 'PREPARATION_CHANGED');
      throwsCode(() => h.session.confirm(review, reviewed), 'INVALID_REVIEW');
    });
  }
});

test('input and inspection mutations cannot rewrite stored review content', () => {
  const h = harness();
  const input = prepared();
  const review = h.session.review(input);
  input.unsignedBytes.fill(0);
  input.context.networkID.fill(0);
  input.displayBindingBytes.fill(0);
  const inspected = h.session.inspect(review);
  assert.deepEqual(inspected, prepared());
  inspected.unsignedBytes.fill(0);
  inspected.context.accountContextBytes.fill(0);
  inspected.simulationBindingBytes.fill(0);
  assert.deepEqual(h.session.inspect(review), prepared());
  const allowed = h.session.confirm(review, prepared());
  assert.deepEqual(h.session.consume(allowed, prepared()), prepared());
});

test('changed bytes at consumption burn the permit and cannot authorize retries or the next transaction', () => {
  const h = harness();
  const allowed = permit(h);
  const next = prepared();
  next.unsignedBytes[3] = 1;
  next.revision = 2;
  throwsCode(() => h.session.consume(allowed, next), 'PREPARATION_CHANGED');
  throwsCode(() => h.session.consume(allowed, prepared()), 'INVALID_PERMIT');
  const fresh = h.session.review(next);
  const nextPermit = h.session.confirm(fresh, next);
  assert.deepEqual(h.session.consume(nextPermit, next), next);
});

test('every explicit cancellation/change/reset invalidates both review and permit authority', async (t) => {
  for (const reason of [
    'preparation-changed',
    'account-changed',
    'network-changed',
    'cancelled',
    'background',
    'reset',
  ]) {
    await t.test(reason, () => {
      const h = harness();
      const review = h.session.review(prepared());
      h.session.invalidate(reason);
      h.session.setForeground(true);
      throwsCode(() => h.session.confirm(review, prepared()), 'INVALID_REVIEW');
      const allowed = permit(h);
      h.session.invalidate(reason);
      h.session.setForeground(true);
      throwsCode(() => h.session.consume(allowed, prepared()), 'INVALID_PERMIT');
    });
  }
});

test('background, superseding reviews, malformed replacements and unknown invalidations never revive old handles', () => {
  const h = harness();
  const old = h.session.review(prepared());
  h.session.review(prepared());
  throwsCode(() => h.session.confirm(old, prepared()), 'INVALID_REVIEW');
  const allowed = permit(h);
  h.session.setForeground(false);
  h.session.setForeground(true);
  throwsCode(() => h.session.consume(allowed, prepared()), 'INVALID_PERMIT');
  const beforeMalformed = h.session.review(prepared());
  throwsCode(
    () => h.session.review({ ...prepared(), unsignedBytes: new Uint8Array() }),
    'INVALID_PREPARATION',
  );
  throwsCode(() => h.session.confirm(beforeMalformed, prepared()), 'INVALID_REVIEW');
  const beforeUnknown = permit(h);
  throwsCode(() => h.session.invalidate('remembered-task-approved'), 'INVALID_INVALIDATION_REASON');
  throwsCode(() => h.session.consume(beforeUnknown, prepared()), 'INVALID_PERMIT');
});

test('expiry is inclusive and expired reviews or permits require fresh confirmation', () => {
  const h = harness();
  const review = h.session.review(prepared());
  h.setTime(1_500);
  throwsCode(() => h.session.inspect(review), 'EXPIRED');
  throwsCode(() => h.session.confirm(review, prepared()), 'INVALID_REVIEW');
  const next = { ...prepared(), expiresAtMs: 2_000 };
  const allowed = permit(h, next);
  h.setTime(2_000);
  throwsCode(() => h.session.consume(allowed, next), 'EXPIRED');
  throwsCode(() => h.session.consume(allowed, next), 'INVALID_PERMIT');
  throwsCode(() => h.session.review(next), 'EXPIRED');
});

test('clock rollback permanently closes the instance and cannot resurrect expired authority', () => {
  const h = harness();
  const review = h.session.review(prepared());
  h.setTime(1_500);
  throwsCode(() => h.session.inspect(review), 'EXPIRED');
  h.setTime(1_000);
  throwsCode(() => h.session.review(prepared()), 'CLOCK_ROLLBACK');
  h.setTime(1_001);
  h.session.setForeground(true);
  throwsCode(() => h.session.review(prepared()), 'INVALID_CLOCK');
  const restored = harness();
  throwsCode(() => restored.session.confirm(review, prepared()), 'INVALID_REVIEW');
});

test('non-finite, fractional, negative, unsafe and throwing clocks close the instance without leaking errors', async (t) => {
  for (const value of [NaN, Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1000', null]) {
    await t.test(String(value), () => {
      let clock = 1_000;
      const session = createAuthorizationSession(defaultAuthorizationLimits(), () => clock);
      session.setForeground(true);
      const allowed = session.confirm(session.review(prepared()), prepared());
      clock = value;
      throwsCode(() => session.consume(allowed, prepared()), 'INVALID_CLOCK');
      clock = 1_001;
      throwsCode(() => session.review(prepared()), 'INVALID_CLOCK');
      throwsCode(() => session.consume(allowed, prepared()), 'INVALID_PERMIT');
    });
  }
  await t.test('throwing clock', () => {
    const session = createAuthorizationSession(defaultAuthorizationLimits(), () => {
      throw new Error('secret-like callback content');
    });
    session.setForeground(true);
    throwsCode(() => session.review(prepared()), 'INVALID_CLOCK');
  });
});

test('local budgets only tighten, are copied, and reject illegal/oversized carriers before approval', async (t) => {
  for (const key of Object.keys(defaultAuthorizationLimits())) {
    for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER, '1', undefined]) {
      throwsCode(
        () =>
          createAuthorizationSession(
            { ...defaultAuthorizationLimits(), [key]: value },
            () => 1_000,
          ),
        'INVALID_LIMITS',
      );
    }
  }
  throwsCode(() => createAuthorizationSession(null, () => 1_000), 'INVALID_LIMITS');
  throwsCode(() => createAuthorizationSession(defaultAuthorizationLimits(), true), 'INVALID_CLOCK');
  const local = {
    ...defaultAuthorizationLimits(),
    maxUnsignedBytes: 5,
    maxEvidenceBytes: 3,
    maxAccountContextBytes: 5,
    maxReviewAgeMs: 500,
  };
  const h = harness(local);
  local.maxUnsignedBytes = 100;
  const allowed = permit(h);
  assert.deepEqual(h.session.consume(allowed, prepared()), prepared());
  for (const mutate of [
    (p) => {
      p.unsignedBytes = new Uint8Array(6);
    },
    (p) => {
      p.displayBindingBytes = new Uint8Array(4);
    },
    (p) => {
      p.simulationBindingBytes = new Uint8Array(4);
    },
    (p) => {
      p.context.accountContextBytes = new Uint8Array(6);
    },
    (p) => {
      p.expiresAtMs = 1_501;
    },
  ]) {
    const invalid = prepared();
    mutate(invalid);
    throwsCode(() => h.session.review(invalid), 'INVALID_PREPARATION');
  }
  for (const key of ['unsignedBytes', 'displayBindingBytes', 'simulationBindingBytes']) {
    await t.test(`empty ${key}`, () =>
      throwsCode(
        () => h.session.review({ ...prepared(), [key]: new Uint8Array() }),
        'INVALID_PREPARATION',
      ),
    );
  }
  for (const key of ['networkID', 'genesisHash', 'chainID', 'rulesHash']) {
    await t.test(`width ${key}`, () => {
      const invalid = prepared();
      invalid.context[key] = new Uint8Array(31);
      throwsCode(() => h.session.review(invalid), 'INVALID_PREPARATION');
    });
  }
  for (const invalid of [
    null,
    {},
    { ...prepared(), revision: 0 },
    { ...prepared(), expiresAtMs: 0 },
    { ...prepared(), unsignedBytes: [1, 2, 3] },
  ]) {
    throwsCode(() => h.session.review(invalid), 'INVALID_PREPARATION');
  }
});

test('own length spoofing, shared/resizable buffers, detached buffers and input access exceptions fail closed', () => {
  const h = harness({ ...defaultAuthorizationLimits(), maxUnsignedBytes: 5 });
  const oversized = new Uint8Array(6);
  Object.defineProperty(oversized, 'length', { value: 1 });
  throwsCode(
    () => h.session.review({ ...prepared(), unsignedBytes: oversized }),
    'INVALID_PREPARATION',
  );
  const shared = new Uint8Array(new SharedArrayBuffer(5));
  throwsCode(
    () => h.session.review({ ...prepared(), unsignedBytes: shared }),
    'INVALID_PREPARATION',
  );
  const resizing = new Uint8Array(new ArrayBuffer(5, { maxByteLength: 10 }));
  throwsCode(
    () => h.session.review({ ...prepared(), unsignedBytes: resizing }),
    'INVALID_PREPARATION',
  );
  const detached = new Uint8Array(5);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  throwsCode(
    () => h.session.review({ ...prepared(), unsignedBytes: detached }),
    'INVALID_PREPARATION',
  );
  const throwing = prepared();
  let getterCalls = 0;
  Object.defineProperty(throwing, 'unsignedBytes', {
    get() {
      getterCalls += 1;
      throw new Error('untrusted detail');
    },
  });
  throwsCode(() => h.session.review(throwing), 'INVALID_PREPARATION');
  const allowed = permit(h);
  throwsCode(() => h.session.consume(allowed, throwing), 'INVALID_PREPARATION');
  throwsCode(() => h.session.consume(allowed, prepared()), 'INVALID_PERMIT');
  assert.equal(getterCalls, 0, 'untrusted accessors must not execute');
});

test('reentrant lifecycle or preparation changes during clock/input callbacks cannot create authority', () => {
  let change;
  const session = createAuthorizationSession(defaultAuthorizationLimits(), () => {
    change?.();
    return 1_000;
  });
  session.setForeground(true);
  const review = session.review(prepared());
  change = () => {
    session.setForeground(false);
  };
  throwsCode(() => session.confirm(review, prepared()), 'INVALID_REVIEW');
  session.setForeground(true);
  change = undefined;
  const nextReview = session.review(prepared());
  const changed = new Proxy(prepared(), {
    getOwnPropertyDescriptor(target, name) {
      if (name === 'revision') session.invalidate('account-changed');
      return Object.getOwnPropertyDescriptor(target, name);
    },
  });
  throwsCode(() => session.confirm(nextReview, changed), 'PREPARATION_CHANGED');
  const allowed = session.confirm(session.review(prepared()), prepared());
  change = () => {
    session.invalidate('network-changed');
  };
  throwsCode(() => session.consume(allowed, prepared()), 'INVALID_PERMIT');
  throwsCode(() => session.consume(allowed, prepared()), 'INVALID_PERMIT');
});

test('expiry reached while copying current evidence or clock reentry burns authority', () => {
  let reads = 0;
  const session = createAuthorizationSession(defaultAuthorizationLimits(), () => {
    reads += 1;
    return reads >= 3 ? 1_500 : 1_000;
  });
  session.setForeground(true);
  const review = session.review(prepared());
  throwsCode(() => session.confirm(review, prepared()), 'EXPIRED');
  throwsCode(() => session.confirm(review, prepared()), 'INVALID_REVIEW');
  let consumeReads = 0;
  const consuming = createAuthorizationSession(defaultAuthorizationLimits(), () => {
    consumeReads += 1;
    return consumeReads >= 5 ? 1_500 : 1_000;
  });
  consuming.setForeground(true);
  const allowed = consuming.confirm(consuming.review(prepared()), prepared());
  throwsCode(() => consuming.consume(allowed, prepared()), 'EXPIRED');
  throwsCode(() => consuming.consume(allowed, prepared()), 'INVALID_PERMIT');
  let reentry;
  const nested = createAuthorizationSession(defaultAuthorizationLimits(), () => {
    reentry?.();
    return 1_000;
  });
  nested.setForeground(true);
  const nestedReview = nested.review(prepared());
  reentry = () => {
    nested.inspect(nestedReview);
  };
  throwsCode(() => nested.confirm(nestedReview, prepared()), 'INVALID_CLOCK');
  reentry = undefined;
  throwsCode(() => nested.review(prepared()), 'INVALID_CLOCK');
});
