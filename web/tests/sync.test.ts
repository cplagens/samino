import { describe, expect, it } from 'vitest';
import { createEntry, type JournalEntry, type TrainingSession } from '../src/lib/model';
import { PAD_BLOCK, open, openBytes, seal, sealBytes } from '../src/lib/sync/envelope';
import type { Attachment } from '../src/lib/attachments';
import {
  answerPairing,
  approvePairing,
  approverCheckNumber,
  completePairing,
  createJournal,
  emptySyncState,
  joinWithRecoveryCode,
  listPairingRequests,
  openOwnKey,
  rejectPairing,
  requestPairing,
  revealPairing,
  syncAttachments,
  syncOnce,
  type AttachmentStore,
  type AttachmentTombstone,
  type Cloud,
  type JournalSession,
  type LocalStore,
  type SyncState,
} from '../src/lib/sync/engine';
import {
  SyncError,
  base32Decode,
  base32Encode,
  createDeviceKeys,
  createJournalKey,
  createRecoveryCode,
  parseRecoveryCode,
  type DeviceKeys,
} from '../src/lib/sync/keys';
import { fileName, replaces, type SyncItem } from '../src/lib/sync/merge';
import { CloudError } from '../src/lib/sync/http';
import { MemoryCloud } from './memory-cloud';

/** The provider, in memory. Every write gets a new etag. */
/** One device's own data, as the IndexedDB layer will provide it. */
class MemoryLocal implements LocalStore {
  items_ = new Map<string, SyncItem>();
  async items() {
    return [...this.items_.values()];
  }
  async apply(items: SyncItem[]) {
    for (const item of items) this.items_.set(fileName(item), item);
  }
  put(entry: JournalEntry) {
    this.apply([{ kind: 'entry', entry }]);
  }
  remove(id: string, deletedAt: string) {
    this.apply([{ kind: 'tombstone', id, deletedAt }]);
  }
  entry(id: string): JournalEntry | undefined {
    const item = this.items_.get(`entries/${id}`);
    return item?.kind === 'entry' ? item.entry : undefined;
  }
}

class Device {
  state: SyncState = emptySyncState();
  local = new MemoryLocal();
  constructor(
    readonly keys: DeviceKeys,
    readonly session: JournalSession,
  ) {}
  async sync(cloud: Cloud) {
    const result = await syncOnce(cloud, this.local, this.session, this.state);
    this.state = result.state;
    return result;
  }
}

async function expectCode(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(SyncError);
  expect((error as SyncError).code).toBe(code);
}

const at = (minute: number) => new Date(Date.UTC(2026, 11, 13, 8, minute)).toISOString();

/** Runs the whole pairing dance; returns both check numbers and the new device's session. */
async function pair(cloud: Cloud, old: { keys: DeviceKeys; session: JournalSession }, fresh: DeviceKeys) {
  const handle = await requestPairing(cloud, fresh);
  const [request] = await listPairingRequests(cloud);
  const approver = await answerPairing(cloud, old.keys, request);
  const newNumber = await revealPairing(cloud, fresh, handle);
  const oldNumber = await approverCheckNumber(cloud, old.keys, approver);
  return { handle, approver, newNumber, oldNumber };
}

describe('recovery code', () => {
  it('has 28 characters in 7 groups and reads back', async () => {
    const { code, secret } = await createRecoveryCode();
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(await parseRecoveryCode(code)).toEqual(secret);
    const sloppy = code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l');
    expect(await parseRecoveryCode(sloppy)).toEqual(secret);
  });

  it('rejects typos and wrong lengths', async () => {
    // A fixed code, so the typo below never hits the 1-in-256 chance of a matching check byte.
    const secret = new Uint8Array(16).fill(7);
    const check = new Uint8Array(await crypto.subtle.digest('SHA-256', secret))[0];
    const code = base32Encode(new Uint8Array([...secret, check]));
    expect(await parseRecoveryCode(code)).toEqual(secret);
    const typo = (code[0] === 'A' ? 'B' : 'A') + code.slice(1);
    await expectCode(parseRecoveryCode(typo), 'invalidRecoveryCode');
    await expectCode(parseRecoveryCode(code.slice(0, -1)), 'invalidRecoveryCode');
    await expectCode(parseRecoveryCode(code.slice(0, -1) + 'U'), 'invalidRecoveryCode');
  });

  it('base32 round-trips', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255, 128, 7]);
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
  });
});

describe('envelope', () => {
  it('opens only with the same key, journal and file name', async () => {
    const key = await createJournalKey();
    const text = await seal(key, 'j1', 'entries/a', { hello: 'Grüße' });
    expect(text).not.toContain('Grüße');
    expect(await open(key, 'j1', 'entries/a', text)).toEqual({ hello: 'Grüße' });
    await expectCode(open(key, 'j1', 'entries/b', text), 'invalidFile');
    await expectCode(open(key, 'j2', 'entries/a', text), 'invalidFile');
    await expectCode(open(await createJournalKey(), 'j1', 'entries/a', text), 'invalidFile');
    // Change one character of the ciphertext (always to a different one).
    const tampered = text.replace(/"data":"(.)/, (_, c: string) => `"data":"${c === 'A' ? 'B' : 'A'}`);
    expect(tampered).not.toBe(text);
    await expectCode(open(key, 'j1', 'entries/a', tampered), 'invalidFile');
  });

  it('pads to blocks so short entries look alike', async () => {
    const key = await createJournalKey();
    const short = JSON.parse(await seal(key, 'j', 'f', 'a')).data;
    const longer = JSON.parse(await seal(key, 'j', 'f', 'a'.repeat(300))).data;
    expect(short.length).toBe(longer.length);
    expect(atob(short).length).toBe(PAD_BLOCK + 16); // + GCM tag
  });
});

describe('merge rule', () => {
  const entry = (updatedAt: string, body = 'x'): SyncItem => ({
    kind: 'entry',
    entry: createEntry({ id: 'e1', createdAt: at(0), updatedAt, body }),
  });
  const tomb = (deletedAt: string): SyncItem => ({ kind: 'tombstone', id: 'e1', deletedAt });

  it('newer wins, either way', () => {
    expect(replaces(entry(at(2)), entry(at(1)))).toBe(true);
    expect(replaces(entry(at(1)), entry(at(2)))).toBe(false);
    expect(replaces(tomb(at(3)), entry(at(2)))).toBe(true);
    expect(replaces(entry(at(4)), tomb(at(3)))).toBe(true);
  });

  it('on a tie keeps the entry and decides the same on every side', () => {
    expect(replaces(entry(at(1)), tomb(at(1)))).toBe(true);
    expect(replaces(tomb(at(1)), entry(at(1)))).toBe(false);
    const a = entry(at(1), 'a');
    const b = entry(at(1), 'b');
    expect(replaces(a, b)).not.toBe(replaces(b, a));
  });
});

describe('journal set-up', () => {
  it('recovery code opens the same journal key on a new device', async () => {
    const cloud = new MemoryCloud();
    const first = await createDeviceKeys();
    const { session, recoveryCode } = await createJournal(cloud, first, 'Laptop');
    await expectCode(createJournal(cloud, first, 'Laptop'), 'journalExists');

    const second = await createDeviceKeys();
    const joined = await joinWithRecoveryCode(cloud, second, 'Phone', recoveryCode);
    expect(joined.journalId).toBe(session.journalId);
    const sealed = await seal(session.key, session.journalId, 'entries/x', 'hi');
    expect(await open(joined.key, joined.journalId, 'entries/x', sealed)).toBe('hi');

    // both can reopen their own key later
    expect((await openOwnKey(cloud, first)).journalId).toBe(session.journalId);
    expect((await openOwnKey(cloud, second)).journalId).toBe(session.journalId);

    const other = await createRecoveryCode();
    await expectCode(joinWithRecoveryCode(cloud, await createDeviceKeys(), 'X', other.code), 'wrongRecoveryCode');
    await expectCode(joinWithRecoveryCode(new MemoryCloud(), second, 'X', recoveryCode), 'noJournal');
  });

  it('stores no plain text or raw keys in the cloud', async () => {
    const cloud = new MemoryCloud();
    const keys = await createDeviceKeys();
    await createJournal(cloud, keys, 'Mein Laptop');
    const all = [...cloud.files.values()].map((f) => f.text).join('\n');
    expect(all).not.toContain('Mein Laptop');
  });
});

describe('pairing', () => {
  it('both devices show the same number and the new one gets the key', async () => {
    const cloud = new MemoryCloud();
    const oldKeys = await createDeviceKeys();
    const { session } = await createJournal(cloud, oldKeys, 'Laptop');
    const fresh = await createDeviceKeys();

    const { handle, approver, newNumber, oldNumber } = await pair(cloud, { keys: oldKeys, session }, fresh);
    expect(newNumber).toMatch(/^\d{3} \d{3}$/);
    expect(oldNumber).toBe(newNumber);

    expect(await completePairing(cloud, fresh, 'Phone', handle)).toBeNull(); // not approved yet
    await approvePairing(cloud, session, oldKeys, approver);
    const joined = await completePairing(cloud, fresh, 'Phone', handle);
    expect(joined?.journalId).toBe(session.journalId);
    expect((await openOwnKey(cloud, fresh)).journalId).toBe(session.journalId);
    expect(await cloud.list('pairing/')).toEqual([]);
  });

  it('a cloud that swaps in its own key shows a different number', async () => {
    const cloud = new MemoryCloud();
    const oldKeys = await createDeviceKeys();
    await createJournal(cloud, oldKeys, 'Laptop');
    const fresh = await createDeviceKeys();
    const attacker = await createDeviceKeys();

    const handle = await requestPairing(cloud, fresh);
    // The cloud replaces the request with one for its own key (it can't know the real nonce).
    const fake = await requestPairing(cloud, attacker);
    const [realName, fakeName] = [`pairing/${handle.requestId}.request`, `pairing/${fake.requestId}.request`];
    const forged = { ...JSON.parse(cloud.files.get(fakeName)!.text), requestId: handle.requestId };
    await cloud.put(realName, JSON.stringify(forged));
    await cloud.delete(fakeName);

    const [request] = await listPairingRequests(cloud);
    const approver = await answerPairing(cloud, oldKeys, request);
    const newNumber = await revealPairing(cloud, fresh, handle);
    // The real nonce does not match the attacker's commitment …
    await expectCode(approverCheckNumber(cloud, oldKeys, approver), 'pairingMismatch');
    // … and revealing the attacker's own nonce gives a different number than the real device shows.
    await cloud.put(`pairing/${handle.requestId}.reveal`, JSON.stringify({ nonce: fake.nonce }));
    expect(await approverCheckNumber(cloud, oldKeys, approver)).not.toBe(newNumber);
  });

  it('refuses a key wrapped by a device other than the one compared', async () => {
    const cloud = new MemoryCloud();
    const oldKeys = await createDeviceKeys();
    const { session } = await createJournal(cloud, oldKeys, 'Laptop');
    const fresh = await createDeviceKeys();
    const { handle } = await pair(cloud, { keys: oldKeys, session }, fresh);

    // The cloud approves with its own key and journal key instead.
    const attacker = await createDeviceKeys();
    const request = { requestId: handle.requestId, deviceId: fresh.deviceId, publicKey: fresh.publicKey, commitment: '' };
    await approvePairing(cloud, { journalId: session.journalId, key: await createJournalKey() }, attacker, {
      request,
      nonce: 'n',
      newNonce: 'n',
    });
    await expectCode(completePairing(cloud, fresh, 'Phone', handle), 'pairingMismatch');
  });

  it('reject removes the request', async () => {
    const cloud = new MemoryCloud();
    const oldKeys = await createDeviceKeys();
    await createJournal(cloud, oldKeys, 'Laptop');
    const handle = await requestPairing(cloud, await createDeviceKeys());
    await rejectPairing(cloud, handle.requestId);
    expect(await listPairingRequests(cloud)).toEqual([]);
  });
});

describe('sync', () => {
  async function twoDevices() {
    const cloud = new MemoryCloud();
    const keysA = await createDeviceKeys();
    const { session, recoveryCode } = await createJournal(cloud, keysA, 'A');
    const keysB = await createDeviceKeys();
    const sessionB = await joinWithRecoveryCode(cloud, keysB, 'B', recoveryCode);
    return { cloud, a: new Device(keysA, session), b: new Device(keysB, sessionB) };
  }

  it('carries entries, edits, sessions and deletes between devices', async () => {
    const { cloud, a, b } = await twoDevices();
    const one = createEntry({ id: 'one', createdAt: at(0), updatedAt: at(0), body: 'Ein ruhiger Morgen' });
    const two = createEntry({ id: 'two', createdAt: at(1), updatedAt: at(1), body: 'Spaziergang' });
    const session: TrainingSession = { id: 's1', trainingId: 't', exerciseId: 'x', completedAt: at(2), note: '' };
    a.local.put(one);
    a.local.put(two);
    await a.local.apply([{ kind: 'session', session }]);

    expect(await a.sync(cloud)).toMatchObject({ uploaded: 3, downloaded: 0 });
    const all = [...cloud.files.values()].map((f) => f.text).join('\n');
    expect(all).not.toContain('Morgen');

    expect(await b.sync(cloud)).toMatchObject({ downloaded: 3, applied: 3, uploaded: 0 });
    expect(b.local.entry('one')?.body).toBe('Ein ruhiger Morgen');

    // B edits one entry and deletes the other.
    b.local.put({ ...one, body: 'Ein ruhiger Morgen, dann Regen', updatedAt: at(5) });
    b.local.remove('two', at(6));
    expect(await b.sync(cloud)).toMatchObject({ uploaded: 2, downloaded: 0 });

    expect(await a.sync(cloud)).toMatchObject({ downloaded: 2, applied: 2, uploaded: 0 });
    expect(a.local.entry('one')?.body).toBe('Ein ruhiger Morgen, dann Regen');
    expect(a.local.items_.get('entries/two')?.kind).toBe('tombstone');

    // Nothing changed: nothing is read or written.
    expect(await a.sync(cloud)).toMatchObject({ downloaded: 0, uploaded: 0 });
    expect(await b.sync(cloud)).toMatchObject({ downloaded: 0, uploaded: 0 });
  });

  it('concurrent edits end with the newer version everywhere', async () => {
    const { cloud, a, b } = await twoDevices();
    const base = createEntry({ id: 'e', createdAt: at(0), updatedAt: at(0), body: 'base' });
    a.local.put(base);
    await a.sync(cloud);
    await b.sync(cloud);

    a.local.put({ ...base, body: 'from A', updatedAt: at(3) });
    b.local.put({ ...base, body: 'from B', updatedAt: at(4) });
    // Both upload "at once": A first, then B overwrites without having seen A.
    await a.sync(cloud);
    await b.sync(cloud); // reads A's version, keeps its own newer one, uploads it
    await a.sync(cloud);
    expect(a.local.entry('e')?.body).toBe('from B');
    expect(b.local.entry('e')?.body).toBe('from B');

    // An older edit made offline does not overwrite the newer one.
    a.local.put({ ...base, body: 'stale', updatedAt: at(2) });
    expect(await a.sync(cloud)).toMatchObject({ downloaded: 1, applied: 1, uploaded: 0 });
    expect(a.local.entry('e')?.body).toBe('from B');
  });

  it('leaves damaged or foreign files alone and keeps trying them', async () => {
    const { cloud, a, b } = await twoDevices();
    a.local.put(createEntry({ id: 'ok', createdAt: at(0), updatedAt: at(0) }));
    await a.sync(cloud);
    // A file sealed for a different name (moved by the cloud) and plain garbage.
    await cloud.put('entries/moved', cloud.files.get('entries/ok')!.text);
    await cloud.put('entries/junk', 'not json');

    expect(await b.sync(cloud)).toMatchObject({ applied: 1, failed: 2 });
    expect(b.local.entry('moved')).toBeUndefined();
    expect(await b.sync(cloud)).toMatchObject({ applied: 0, failed: 2 });
    expect(cloud.files.has('entries/junk')).toBe(true);
  });
});

describe('binary envelope', () => {
  it('round-trips bytes and opens only in its own place', async () => {
    const key = await createJournalKey();
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    const sealed = await sealBytes(key, 'j', 'attachments/a', bytes);
    expect([...(await openBytes(key, 'j', 'attachments/a', sealed))]).toEqual([...bytes]);
    await expectCode(openBytes(key, 'j', 'attachments/b', sealed), 'invalidFile');
    await expectCode(openBytes(key, 'k', 'attachments/a', sealed), 'invalidFile');
    // A binary file is never read as JSON, nor JSON as binary.
    await expectCode(open(key, 'j', 'attachments/a', sealed), 'invalidFile');
    await expectCode(openBytes(key, 'j', 'x', await seal(key, 'j', 'x', { a: 1 })), 'invalidFile');
  });
});

/** One device's attachments in memory, like the IndexedDB store (entry deletes left out). */
class MemoryAttachments implements AttachmentStore {
  files = new Map<string, Attachment>();
  deleted = new Map<string, string>();
  loads = 0;
  async ids() {
    return [...this.files.keys()];
  }
  async tombstones(): Promise<AttachmentTombstone[]> {
    return [...this.deleted].map(([id, deletedAt]) => ({ id, deletedAt }));
  }
  async get(id: string) {
    this.loads++;
    return this.files.get(id);
  }
  async add(a: Attachment) {
    if (!this.deleted.has(a.id)) this.files.set(a.id, a);
  }
  async remove(tombstones: AttachmentTombstone[]) {
    for (const { id, deletedAt } of tombstones) {
      this.files.delete(id);
      this.deleted.set(id, deletedAt);
    }
  }
}

function photo(id: string, text: string): Attachment {
  const data = new TextEncoder().encode(text).buffer as ArrayBuffer;
  return { id, entryId: 'e1', name: `${id}.jpg`, type: 'image/jpeg', size: data.byteLength, created: at(0), data, width: 4, height: 3 };
}

describe('attachment sync', () => {
  async function twoDevices() {
    const cloud = new MemoryCloud();
    const keysA = await createDeviceKeys();
    const { session, recoveryCode } = await createJournal(cloud, keysA, 'A');
    const keysB = await createDeviceKeys();
    const sessionB = await joinWithRecoveryCode(cloud, keysB, 'B', recoveryCode);
    const device = (s: JournalSession) => {
      const d = {
        session: s,
        state: emptySyncState(),
        store: new MemoryAttachments(),
        async sync() {
          const result = await syncAttachments(cloud, d.store, s, d.state);
          d.state = result.state;
          return result;
        },
      };
      return d;
    };
    return { cloud, a: device(session), b: device(sessionB) };
  }

  it('carries attachments and deletes; content is read only when missing', async () => {
    const { cloud, a, b } = await twoDevices();
    a.store.files.set('p1', photo('p1', 'Sonnenaufgang'));
    a.store.files.set('p2', photo('p2', 'Meer'));

    expect(await a.sync()).toMatchObject({ uploaded: 2, downloaded: 0, failed: 0 });
    const all = [...cloud.files.values()].map((f) => f.text).join('\n');
    expect(all).not.toContain('Sonnenaufgang');
    expect(all).not.toContain('p1.jpg');

    expect(await b.sync()).toMatchObject({ downloaded: 2, applied: 2, uploaded: 0 });
    const copy = b.store.files.get('p1')!;
    expect(new TextDecoder().decode(copy.data)).toBe('Sonnenaufgang');
    expect(copy).toMatchObject({ name: 'p1.jpg', type: 'image/jpeg', entryId: 'e1', width: 4, height: 3 });

    // Nothing changed: no file is loaded, read or written.
    a.store.loads = 0;
    expect(await a.sync()).toMatchObject({ downloaded: 0, uploaded: 0, applied: 0 });
    expect(await b.sync()).toMatchObject({ downloaded: 0, uploaded: 0, applied: 0 });
    expect(a.store.loads).toBe(0);

    // B deletes p1: a tombstone goes up, the content file is removed, A deletes its copy.
    await b.store.remove([{ id: 'p1', deletedAt: at(5) }]);
    expect(await b.sync()).toMatchObject({ uploaded: 1 });
    expect(cloud.files.has('attachments/p1')).toBe(false);
    expect(cloud.files.has('attachments/p1.deleted')).toBe(true);
    expect(await a.sync()).toMatchObject({ downloaded: 1, applied: 1, uploaded: 0 });
    expect([...a.store.files.keys()]).toEqual(['p2']);
    expect(a.store.deleted.get('p1')).toBe(at(5));
    expect(await a.sync()).toMatchObject({ downloaded: 0, uploaded: 0, applied: 0 });
  });

  it('a delete reaches a device that still holds the photo', async () => {
    const { cloud, a, b } = await twoDevices();
    a.store.files.set('p1', photo('p1', 'x'));
    await a.sync();
    await b.sync();
    await a.store.remove([{ id: 'p1', deletedAt: at(9) }]);
    await a.sync();
    await b.sync();
    expect(b.store.files.size).toBe(0);
    expect([...cloud.files.keys()].filter((n) => n.startsWith('attachments/'))).toEqual(['attachments/p1.deleted']);
  });

  it('leaves damaged attachments alone and keeps trying them', async () => {
    const { cloud, a, b } = await twoDevices();
    a.store.files.set('p1', photo('p1', 'x'));
    await a.sync();
    await cloud.put('attachments/p9', await sealBytes(await createJournalKey(), 'other', 'attachments/p9', new Uint8Array(8)));
    // A file moved to another name does not open there.
    await cloud.put('attachments/p8', cloud.files.get('attachments/p1')!.text);
    await cloud.put('attachments/p7.deleted', 'not sealed');
    expect(await b.sync()).toMatchObject({ downloaded: 1, failed: 3 });
    expect([...b.store.files.keys()]).toEqual(['p1']);
    expect(await b.sync()).toMatchObject({ downloaded: 0, failed: 3 });
  });

  it('a file the provider refuses is counted, the others still go; offline ends the round', async () => {
    const { cloud, a } = await twoDevices();
    a.store.files.set('p1', photo('p1', 'big'));
    a.store.files.set('p2', photo('p2', 'small'));
    const put = cloud.put.bind(cloud);
    let offline = false;
    cloud.put = async (name: string, text: string) => {
      if (offline) throw new CloudError(0);
      if (name === 'attachments/p1') throw new CloudError(413);
      return put(name, text);
    };
    expect(await a.sync()).toMatchObject({ uploaded: 1, failed: 1 });
    expect(cloud.files.has('attachments/p2')).toBe(true);
    expect(await a.sync()).toMatchObject({ uploaded: 0, failed: 1 });

    offline = true;
    await expect(a.sync()).rejects.toMatchObject({ status: 0 });
    offline = false;
    cloud.put = put;
    expect(await a.sync()).toMatchObject({ uploaded: 1, failed: 0 });
  });

  it('keeps the entry round state and the entry round keeps it', async () => {
    const { cloud, a } = await twoDevices();
    await a.store.remove([{ id: 'p1', deletedAt: at(1) }]);
    const state = { etags: { 'entries/e1': 'x' }, stamps: { 'entries/e1': at(0) } };
    const files = await syncAttachments(cloud, a.store, a.session, state);
    expect(files.state.etags['entries/e1']).toBe('x');
    expect(files.state.stamps['attachments/p1.deleted']).toBe(at(1));
    const entries = await syncOnce(cloud, new MemoryLocal(), a.session, files.state);
    expect(entries.state.stamps['attachments/p1.deleted']).toBe(at(1));
  });
});
