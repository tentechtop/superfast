export type SpeechPhase = 'idle' | 'preparing' | 'holding' | 'finishing';
export interface SpeechPort {
  available(): Promise<boolean>;
  permission(): Promise<'granted' | 'newly_granted' | 'denied'>;
  start(id: number): Promise<string>;
  stop(id: number): void;
  cancel(id: number): void;
}
let nextSpeechId = 0;

/** One gesture owns one session. Late results never replace a draft after cancellation. */
export function createHoldToTalk(
  port: SpeechPort,
  callbacks: {
    phase(value: SpeechPhase): void;
    result(text: string): void;
    error(code: string): void;
  },
  now: () => number = () => performance.now(),
) {
  type Session = { id: number; phase: SpeechPhase; started: number; recognized?: string };
  let current: Session | undefined;
  function publish(owned: Session, text: string) {
    if (current !== owned) return;
    current = undefined;
    callbacks.phase('idle');
    callbacks.result(text);
  }
  function cancel() {
    const old = current;
    current = undefined;
    if (old) {
      try {
        port.cancel(old.id);
      } catch {
        /* Epoch still rejects late results. */
      }
    }
    callbacks.phase('idle');
  }
  return {
    async press() {
      if (current) return;
      if (nextSpeechId >= 2147483647) {
        callbacks.error('UNAVAILABLE');
        return;
      }
      const owned: Session = {
        id: ++nextSpeechId,
        phase: 'preparing',
        started: 0,
      };
      current = owned;
      callbacks.phase('preparing');
      try {
        const available = await port.available();
        if (current !== owned) return;
        if (!available) throw { code: 'NO_SERVICE' };
        const permission = await port.permission();
        if (current !== owned) return;
        if (permission !== 'granted')
          throw { code: permission === 'newly_granted' ? 'PRESS_AGAIN' : 'PERMISSION' };
        owned.started = now();
        if (!Number.isFinite(owned.started) || owned.started < 0) throw { code: 'UNAVAILABLE' };
        owned.phase = 'holding';
        callbacks.phase('holding');
        const text = await port.start(owned.id);
        if (current !== owned) return;
        if (typeof text !== 'string' || !text.trim()) {
          current = undefined;
          callbacks.phase('idle');
          callbacks.error('NO_SPEECH');
          return;
        }
        // A system recognizer may finish on silence before the finger is lifted.
        // Keep that result cancelable until the initiating gesture releases.
        if (owned.phase === 'holding') owned.recognized = text.trim();
        else publish(owned, text.trim());
      } catch (error) {
        if (current !== owned) return;
        current = undefined;
        try {
          port.cancel(owned.id);
        } catch {
          /* Native host also has lifecycle/timeout cleanup. */
        }
        callbacks.phase('idle');
        const code =
          error &&
          typeof error === 'object' &&
          Object.getOwnPropertyDescriptor(error, 'code')?.value;
        callbacks.error(typeof code === 'string' ? code : 'UNAVAILABLE');
      }
    },
    release() {
      const owned = current;
      if (!owned || owned.phase === 'finishing') return;
      if (owned.phase === 'preparing') {
        cancel();
        return;
      }
      let elapsed: number;
      try {
        elapsed = now() - owned.started;
      } catch {
        cancel();
        callbacks.error('UNAVAILABLE');
        return;
      }
      if (elapsed < 350 || !Number.isFinite(elapsed)) {
        cancel();
        callbacks.error('TOO_SHORT');
        return;
      }
      owned.phase = 'finishing';
      callbacks.phase('finishing');
      if (owned.recognized !== undefined) {
        publish(owned, owned.recognized);
        return;
      }
      try {
        port.stop(owned.id);
      } catch {
        cancel();
        callbacks.error('UNAVAILABLE');
      }
    },
    cancel,
  };
}
