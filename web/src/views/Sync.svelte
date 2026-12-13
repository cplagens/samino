<script lang="ts">
  import Header from '../components/Header.svelte';
  import { app, type CloudJournal } from '../lib/app.svelte';
  import { ask } from '../lib/confirm.svelte';
  import { formatDateTime, t } from '../lib/i18n';
  import { SyncError } from '../lib/sync/keys';
  import { OAuthError } from '../lib/sync/oauth';
  import { CloudError } from '../lib/sync/onedrive';
  import { suggestedDeviceName, syncConfig } from '../lib/sync/provider';

  const config = syncConfig();

  /** What the cloud holds, checked after sign-in while this device has not joined. */
  let found = $state<CloudJournal | 'checking' | 'error' | null>(null);
  let deviceName = $state(suggestedDeviceName());
  let code = $state('');
  let busy = $state(false);
  let message = $state<string | null>(null);
  /** Shown once after the journal was created, until the user typed back its last group. */
  let recoveryCode = $state<string | null>(null);
  let lastGroup = $state('');

  const groupOk = $derived(
    recoveryCode !== null && lastGroup.trim().toUpperCase() === recoveryCode.split('-').at(-1),
  );

  function errorText(error: unknown): string {
    if (error instanceof SyncError) {
      if (error.code === 'invalidRecoveryCode') return t('This recovery code is incomplete or has a typo.');
      if (error.code === 'wrongRecoveryCode') return t('This recovery code does not belong to the journal in your OneDrive.');
      if (error.code === 'invalidFile') return t('The sync files in your OneDrive could not be read.');
    }
    if ((error instanceof CloudError && error.status === 0) || (error instanceof OAuthError && error.code === 'network'))
      return t('No connection. Please try again later.');
    if (error instanceof OAuthError && error.signInRequired) return t('Please sign in again.');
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
    const result = config ? await app.providerCloud(config) : null;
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
    if (config && app.cloudSignedIn && !app.syncJoined && found === null) check();
  });

  async function signIn() {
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

  async function turnOff() {
    if (
      !(await ask(
        t('Sync will stop on this device. Your entries stay here and in your OneDrive.'),
        t('Turn off sync'),
        true,
      ))
    )
      return;
    await app.leaveSync();
    found = null;
  }

  async function signOut() {
    if (!(await ask(t('Samino will no longer be able to reach your OneDrive from this device.'), t('Sign out'))))
      return;
    await app.signOutCloud();
    found = null;
  }
</script>

<Header title={t('Sync')} back="/settings" />

{#if !config}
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
      'Keep your journal on several devices. Entries are encrypted on this device before they go to your OneDrive; Microsoft cannot read them. Samino only sees its own app folder.',
    )}
  </p>

  {#if !app.cloudSignedIn}
    {#if app.syncJoined}
      <p class="explain warn">{t('Sync is on, but this device is signed out. Sign in again to keep syncing.')}</p>
    {/if}
    <div class="actions-bottom">
      <button class="btn wide" onclick={signIn} disabled={busy}>{t('Sign in with Microsoft')}</button>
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
        <button class="btn wide secondary" onclick={signIn} disabled={busy}>{t('Sign in with Microsoft')}</button>
      {/if}
    </div>
  {:else if found === 'checking' || found === null}
    <p class="explain" aria-busy="true">{t('Looking for your journal in OneDrive…')}</p>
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
      {#if found === 'locked'}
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
    {#if found === 'locked'}
      <p class="explain">
        {t('Your OneDrive already holds a Samino journal. Enter its recovery code to open it on this device.')}
      </p>
      <div class="actions-bottom">
        <button class="btn wide" onclick={join} disabled={busy || !code.trim()}>
          {busy ? t('Opening…') : t('Open journal')}
        </button>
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
