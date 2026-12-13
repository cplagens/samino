<script lang="ts">
  import { onDestroy } from 'svelte';
  import Header from '../components/Header.svelte';
  import { app, type CloudJournal } from '../lib/app.svelte';
  import { ask } from '../lib/confirm.svelte';
  import { formatDateTime, t } from '../lib/i18n';
  import type { ApproverPairing, NewDevicePairing } from '../lib/sync/engine';
  import { SyncError } from '../lib/sync/keys';
  import { CloudError } from '../lib/sync/http';
  import { OAuthError, type OAuthConfig } from '../lib/sync/oauth';
  import { providerName, suggestedDeviceName, syncConfigs } from '../lib/sync/provider';

  const configs = syncConfigs();
  /** The signed-in provider's config (to sign in again), if this build still offers it. */
  const current = $derived(configs.find((c) => c.provider === app.cloudProvider));
  const provider = $derived(app.cloudProvider ? providerName(app.cloudProvider) : '');

  /** What the cloud holds, checked after sign-in while this device has not joined. */
  let found = $state<CloudJournal | 'checking' | 'error' | null>(null);
  let deviceName = $state(suggestedDeviceName());
  let code = $state('');
  let busy = $state(false);
  let message = $state<string | null>(null);
  /** Shown once after the journal was created, until the user typed back its last group. */
  let recoveryCode = $state<string | null>(null);
  let lastGroup = $state('');
  /** A kind status line that is no error (e.g. "no device is waiting"). */
  let note = $state<string | null>(null);

  // Pairing (docs/SYNC.md): this device either asks to join (new) or approves another one.
  const POLL_MS = 3000;
  const GIVE_UP_MS = 3 * 60_000;
  /** New device: the user chose the recovery code instead of another device. */
  let useCode = $state(false);
  let newPair = $state.raw<NewDevicePairing | null>(null);
  let newNumber = $state<string | null>(null);
  let newConfirmed = $state(false);
  let approve = $state.raw<ApproverPairing | null>(null);
  let approveNumber = $state<string | null>(null);
  let waitingSince = 0;
  let polling = false;

  const groupOk = $derived(
    recoveryCode !== null && lastGroup.trim().toUpperCase() === recoveryCode.split('-').at(-1),
  );

  function errorText(error: unknown): string {
    if (error instanceof SyncError) {
      if (error.code === 'invalidRecoveryCode') return t('This recovery code is incomplete or has a typo.');
      if (error.code === 'wrongRecoveryCode') return t('This recovery code does not belong to the journal in your {provider}.', { provider });
      if (error.code === 'invalidFile') return t('The sync files in your {provider} could not be read.', { provider });
      if (error.code === 'pairingMismatch')
        return t('The two devices could not confirm each other. Please start again on both devices.');
    }
    if ((error instanceof CloudError && error.status === 0) || (error instanceof OAuthError && error.code === 'network'))
      return t('No connection. Please try again later.');
    if (error instanceof OAuthError && error.signInRequired) return t('Please sign in again.');
    if (error instanceof CloudError && error.status === 403)
      return t('{provider} did not allow access. Please sign in again and allow access to the app folder.', {
        provider,
      });
    return t('Something went wrong: {message}', { message: error instanceof Error ? error.message : String(error) });
  }

  function signInErrorText(code: string): string {
    if (code === 'access_denied') return t('Sign-in was cancelled.');
    if (code === 'network') return t('No connection. Please try again later.');
    return t('Sign-in did not work. Please try again.');
  }

  const problemText = $derived(
    app.syncProblem === 'offline'
      ? t('Not synced: no connection. Samino tries again later.')
      : app.syncProblem === 'signIn'
        ? t('Not synced: please sign in again.')
        : app.syncProblem === 'failed'
          ? t('Not synced: something went wrong. Samino tries again later.')
          : null,
  );

  async function cloud() {
    const result = await app.providerCloud(configs);
    if (!result) throw new OAuthError('no_refresh_token');
    return result;
  }

  async function check() {
    found = 'checking';
    message = null;
    try {
      found = await app.connectCloud(await cloud());
      if (found === 'joined') await app.syncQuietly();
    } catch (error) {
      found = 'error';
      message = errorText(error);
    }
  }

  $effect(() => {
    if (configs.length > 0 && app.cloudSignedIn && !app.syncJoined && found === null) check();
  });

  const signInLabel = (config: OAuthConfig) =>
    config.provider === 'gdrive' ? t('Sign in with Google') : t('Sign in with Microsoft');

  async function signIn(config: OAuthConfig | undefined) {
    if (!config) return;
    busy = true;
    try {
      location.assign(await app.beginCloudSignIn(config));
    } catch (error) {
      message = errorText(error);
      busy = false;
    }
  }

  async function run(action: () => Promise<void>) {
    busy = true;
    message = null;
    try {
      await action();
    } catch (error) {
      message = errorText(error);
    } finally {
      busy = false;
    }
  }

  const create = () =>
    run(async () => {
      recoveryCode = await app.createSyncJournal(await cloud(), deviceName.trim() || suggestedDeviceName());
    });

  const join = () =>
    run(async () => {
      await app.joinSyncJournal(await cloud(), deviceName.trim() || suggestedDeviceName(), code);
      code = '';
      await app.syncQuietly();
    });

  async function finishCode() {
    if (!groupOk) return;
    recoveryCode = null;
    lastGroup = '';
    await app.syncQuietly();
  }

  const syncNow = () => run(async () => void (await app.syncQuietly()));

  // MARK: Pairing

  function resetPairing() {
    newPair = null;
    newNumber = null;
    newConfirmed = false;
    approve = null;
    approveNumber = null;
  }

  /** Ends the pairing on this side and removes its messages from the cloud (best effort). */
  async function stopPairing(text: string | null) {
    const requestId = newPair?.requestId ?? approve?.request.requestId;
    resetPairing();
    message = text;
    if (!requestId) return;
    try {
      await app.cancelPairing(await cloud(), requestId);
    } catch {
      // the messages stay; the other device gives up after a while
    }
  }

  const askOtherDevice = () =>
    run(async () => {
      note = null;
      newPair = await app.requestDevicePairing(await cloud());
      waitingSince = Date.now();
    });

  const checkForDevices = () =>
    run(async () => {
      note = null;
      approve = await app.answerDevicePairing(await cloud());
      if (approve) waitingSince = Date.now();
      else note = t('No new device is waiting right now.');
    });

  function confirmNewDevice() {
    newConfirmed = true;
    waitingSince = Date.now();
    void poll();
  }

  const allowDevice = () =>
    run(async () => {
      if (!approve) return;
      await app.approveDevice(await cloud(), approve);
      resetPairing();
      note = t('Done. Your new device can open your journal now.');
    });

  const declinePairing = () =>
    stopPairing(t('Nothing was shared. If the numbers were different, start again on both devices.'));

  /** One look at the cloud while a pairing waits for the other device. */
  async function poll() {
    if (polling || busy) return;
    polling = true;
    try {
      const target = await cloud();
      if (newPair && newNumber === null) {
        newNumber = await app.newDeviceCheckNumber(target, newPair);
        if (newNumber !== null) return;
      } else if (newPair && newConfirmed) {
        if (await app.finishDevicePairing(target, deviceName.trim() || suggestedDeviceName(), newPair)) {
          resetPairing();
          note = t('This device now syncs your journal.');
          await app.syncQuietly(target);
          return;
        }
      } else if (approve && approveNumber === null) {
        approveNumber = await app.approverCheckNumber(target, approve);
        if (approveNumber !== null) return;
      } else {
        return; // waiting for the user, not for the other device
      }
      if (Date.now() - waitingSince > GIVE_UP_MS)
        await stopPairing(t('The other device did not answer. Please try again.'));
    } catch (error) {
      // a short loss of connection does not end the pairing; everything else does
      if (!(error instanceof CloudError && error.status === 0)) await stopPairing(errorText(error));
    } finally {
      polling = false;
    }
  }

  $effect(() => {
    if (!newPair && !approve) return;
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => clearInterval(timer);
  });

  onDestroy(() => {
    if (newPair || (approve && approveNumber === null)) void stopPairing(null);
  });

  async function turnOff() {
    if (
      !(await ask(
        t('Sync will stop on this device. Your entries stay here and in your {provider}.', { provider }),
        t('Turn off sync'),
        true,
      ))
    )
      return;
    await app.leaveSync();
    found = null;
  }

  async function signOut() {
    if (!(await ask(t('Samino will no longer be able to reach your {provider} from this device.', { provider }), t('Sign out'))))
      return;
    await app.signOutCloud();
    found = null;
  }
</script>

<Header title={t('Sync')} back="/settings" />

{#if configs.length === 0}
  <p class="explain">{t('Sync is not available in this version.')}</p>
{:else if recoveryCode}
  <h2 class="group-title">{t('Your recovery code')}</h2>
  <p class="explain">
    {t(
      'With this code you can open your journal on a new device, even if you lose this one. Write it down and keep it safe. Samino cannot show it again.',
    )}
  </p>
  <section class="group">
    <div class="cell code" aria-label={t('Recovery code')}>{recoveryCode}</div>
    <div class="cell field">
      <label class="label" for="sync-last-group">{t('To check, type the last group of the code')}</label>
      <input id="sync-last-group" autocomplete="off" autocapitalize="characters" spellcheck="false" bind:value={lastGroup} />
    </div>
  </section>
  <div class="actions-bottom">
    <button class="btn wide" onclick={finishCode} disabled={!groupOk}>{t('I wrote it down')}</button>
  </div>
{:else}
  <p class="explain">
    {t(
      'Keep your journal on several devices. Entries are encrypted on this device before they go to your cloud storage; the provider cannot read them. Samino only sees its own app folder.',
    )}
  </p>

  {#if !app.cloudSignedIn}
    {#if app.syncJoined}
      <p class="explain warn">{t('Sync is on, but this device is signed out. Sign in again to keep syncing.')}</p>
    {/if}
    <div class="actions-bottom">
      {#each configs as config, i (config.provider)}
        <button class="btn wide" class:secondary={i > 0} onclick={() => signIn(config)} disabled={busy}>
          {signInLabel(config)}
        </button>
      {/each}
      {#if app.signInError}
        <p class="message error" role="alert">{signInErrorText(app.signInError)}</p>
      {/if}
    </div>
  {:else if app.syncJoined}
    <section class="group">
      <div class="cell text">
        <span>{t('Sync is on')}</span>
        <span class="secondary" role="status">
          {#if app.syncing}
            {t('Syncing…')}
          {:else if problemText}
            {problemText}
          {:else if app.lastSyncAt}
            {t('Last synced: {time}', { time: formatDateTime(app.lastSyncAt) })}
          {:else}
            {t('Not synced yet')}
          {/if}
        </span>
      </div>
    </section>
    <div class="actions-bottom">
      <button class="btn wide" onclick={syncNow} disabled={busy || app.syncing}>{t('Sync now')}</button>
      {#if app.syncProblem === 'signIn'}
        {#if current}
          <button class="btn wide secondary" onclick={() => signIn(current)} disabled={busy}>
            {signInLabel(current)}
          </button>
        {/if}
      {/if}
    </div>

    <h2 class="group-title">{t('Your devices')}</h2>
    {#if !approve}
      <p class="explain">
        {t('To add a device, sign in on it and choose "Ask my other device". Then check here.')}
      </p>
      <div class="actions-bottom">
        <button class="btn wide secondary" onclick={checkForDevices} disabled={busy}>
          {t('Check for new devices')}
        </button>
      </div>
    {:else if approveNumber === null}
      <p class="explain" aria-busy="true">{t('A new device asked to join. Waiting for it to answer…')}</p>
      <div class="actions-bottom">
        <button class="btn wide secondary" onclick={() => stopPairing(null)}>{t('Cancel')}</button>
      </div>
    {:else}
      <p class="explain">
        {t('A new device wants to read your journal. Allow it only if it shows the same number:')}
      </p>
      <section class="group">
        <div class="cell code number" aria-label={t('Check number')}>{approveNumber}</div>
      </section>
      <div class="actions-bottom">
        <button class="btn wide" onclick={allowDevice} disabled={busy}>{t('Same number, allow')}</button>
        <button class="btn wide secondary" onclick={declinePairing} disabled={busy}>{t('Different number, do not allow')}</button>
      </div>
    {/if}
  {:else if found === 'checking' || found === null}
    <p class="explain" aria-busy="true">{t('Looking for your journal in {provider}…', { provider })}</p>
  {:else if found === 'error'}
    <div class="actions-bottom">
      <button class="btn wide secondary" onclick={check}>{t('Try again')}</button>
    </div>
  {:else}
    <section class="group">
      <div class="cell field">
        <label class="label" for="sync-device">{t('Name of this device')}</label>
        <input id="sync-device" autocomplete="off" maxlength="40" bind:value={deviceName} />
        <span class="hint">{t('Your other devices show this name.')}</span>
      </div>
      {#if found === 'locked' && useCode}
        <div class="cell field">
          <label class="label" for="sync-code">{t('Recovery code')}</label>
          <input
            id="sync-code"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            placeholder="XXXX-XXXX-…"
            bind:value={code}
          />
        </div>
      {/if}
    </section>
    {#if found === 'locked' && useCode}
      <p class="explain">
        {t('Your {provider} already holds a Samino journal. Enter its recovery code to open it on this device.', { provider })}
      </p>
      <div class="actions-bottom">
        <button class="btn wide" onclick={join} disabled={busy || !code.trim()}>
          {busy ? t('Opening…') : t('Open journal')}
        </button>
        <button class="btn wide secondary" onclick={() => (useCode = false)} disabled={busy}>
          {t('Use another device instead')}
        </button>
      </div>
    {:else if found === 'locked' && !newPair}
      <p class="explain">
        {t('Your {provider} already holds a Samino journal. To open it here, confirm this device on a device that already syncs.', { provider })}
      </p>
      <div class="actions-bottom">
        <button class="btn wide" onclick={askOtherDevice} disabled={busy}>{t('Ask my other device')}</button>
        <button class="btn wide secondary" onclick={() => (useCode = true)} disabled={busy}>
          {t('Use recovery code instead')}
        </button>
      </div>
    {:else if found === 'locked' && newNumber === null}
      <p class="explain" aria-busy="true">
        {t('On a device that already syncs, open Settings → Sync and tap "Check for new devices".')}
      </p>
      <div class="actions-bottom">
        <button class="btn wide secondary" onclick={() => stopPairing(null)}>{t('Cancel')}</button>
      </div>
    {:else if found === 'locked' && !newConfirmed}
      <p class="explain">{t('Does your other device show the same number?')}</p>
      <section class="group">
        <div class="cell code number" aria-label={t('Check number')}>{newNumber}</div>
      </section>
      <div class="actions-bottom">
        <button class="btn wide" onclick={confirmNewDevice}>{t('Yes, the same')}</button>
        <button class="btn wide secondary" onclick={declinePairing}>{t('No, it is different')}</button>
      </div>
    {:else if found === 'locked'}
      <p class="explain" aria-busy="true">{t('Waiting for your other device to allow it…')}</p>
      <div class="actions-bottom">
        <button class="btn wide secondary" onclick={() => stopPairing(null)}>{t('Cancel')}</button>
      </div>
    {:else}
      <div class="actions-bottom">
        <button class="btn wide" onclick={create} disabled={busy}>
          {busy ? t('Setting up…') : t('Turn on sync')}
        </button>
      </div>
    {/if}
  {/if}

  {#if message}
    <p class="message error" role="alert">{message}</p>
  {:else if note}
    <p class="message" role="status">{note}</p>
  {/if}

  {#if app.syncJoined || app.cloudSignedIn}
    <section class="group later">
      {#if app.syncJoined}
        <button class="cell danger" onclick={turnOff}>{t('Turn off sync on this device')}</button>
      {/if}
      {#if app.cloudSignedIn}
        <button class="cell" onclick={signOut}>{t('Sign out')}</button>
      {/if}
    </section>
  {/if}
{/if}

<style>
  .explain {
    margin: 0 20px 8px;
    font-size: 14px;
    color: var(--secondary);
    line-height: 1.4;
  }
  .explain.warn {
    color: var(--warning);
  }
  .text {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }
  .secondary {
    font-size: 13px;
    color: var(--secondary);
  }
  .label {
    font-size: 13px;
    color: var(--secondary);
  }
  .hint {
    font-size: 12px;
    color: var(--secondary);
  }
  .code {
    justify-content: center;
    font-family: ui-monospace, Menlo, monospace;
    font-size: 17px;
    letter-spacing: 0.05em;
    word-break: break-all;
    user-select: all;
  }
  .number {
    font-size: 28px;
    letter-spacing: 0.1em;
  }
  .message {
    margin: 10px 20px;
    text-align: center;
  }
  .message.error {
    color: var(--danger);
  }
  .danger {
    color: var(--danger);
  }
  .later {
    margin-top: 24px;
  }
</style>
