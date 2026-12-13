<script lang="ts">
  import Header from '../components/Header.svelte';
  import { app } from '../lib/app.svelte';
  import { BackupError, MIN_PASSPHRASE_LENGTH } from '../lib/backup';
  import { t } from '../lib/i18n';
  import { dateStamp, shareOrDownload } from '../lib/platform';

  let passphrase = $state('');
  let repeat = $state('');
  let creating = $state(false);
  let createMessage = $state<{ ok: boolean; text: string } | null>(null);

  let file = $state<File | null>(null);
  let restorePassphrase = $state('');
  let restoring = $state(false);
  let restoreMessage = $state<{ ok: boolean; text: string } | null>(null);

  const tooShort = $derived(passphrase.length < MIN_PASSPHRASE_LENGTH);
  const mismatch = $derived(repeat.length > 0 && passphrase !== repeat);

  function errorText(error: unknown): string {
    if (error instanceof BackupError) {
      if (error.code === 'wrongPassphrase') return t('Wrong passphrase.');
      if (error.code === 'unsupportedVersion') return t('This backup was made with a newer version of Samino.');
      return t('This is not a Samino backup file.');
    }
    return t('Something went wrong: {message}', { message: error instanceof Error ? error.message : String(error) });
  }

  /** Encrypted file, ready to be saved. Saving is a second tap: iOS opens the share sheet only
   *  directly from a tap, and the encryption before it takes about a second. */
  let prepared = $state<File | null>(null);

  async function create() {
    if (tooShort || passphrase !== repeat) return;
    creating = true;
    createMessage = null;
    try {
      const backup = await app.createBackup(passphrase);
      prepared = new File([backup], `Samino-Backup-${dateStamp()}.samino`, { type: 'application/octet-stream' });
      passphrase = repeat = '';
    } catch (error) {
      createMessage = { ok: false, text: errorText(error) };
    } finally {
      creating = false;
    }
  }

  async function saveFile() {
    if (!prepared) return;
    try {
      if (await shareOrDownload(prepared)) {
        await app.markBackedUp();
        prepared = null;
        createMessage = { ok: true, text: t('Backup created.') };
      }
    } catch (error) {
      createMessage = { ok: false, text: errorText(error) };
    }
  }

  async function restore() {
    if (!file || !restorePassphrase) return;
    restoring = true;
    restoreMessage = null;
    try {
      const result = await app.restoreBackup(file, restorePassphrase);
      const counts = { added: result.added, updated: result.updated, unchanged: result.unchanged };
      restoreMessage = {
        ok: true,
        text: result.attachmentsAdded
          ? t('Restored: {added} new, {updated} updated, {unchanged} unchanged, {files} attachments added.', {
              ...counts,
              files: result.attachmentsAdded,
            })
          : t('Restored: {added} new, {updated} updated, {unchanged} unchanged.', counts),
      };
      restorePassphrase = '';
    } catch (error) {
      restoreMessage = { ok: false, text: errorText(error) };
    } finally {
      restoring = false;
    }
  }
</script>

<Header title={t('Backup')} back="/settings" />

<h2 class="group-title">{t('Save backup')}</h2>
<p class="explain">
  {t(
    'The backup is encrypted with a passphrase. Without it, nobody can read the file – not even you, so keep it safe.',
  )}
</p>
<form
  onsubmit={(event) => {
    event.preventDefault();
    create();
  }}
>
  <section class="group">
    <div class="cell field">
      <label class="label" for="backup-pass">{t('Passphrase')}</label>
      <input
        id="backup-pass"
        type="password"
        autocomplete="new-password"
        aria-describedby="backup-pass-hint"
        bind:value={passphrase}
      />
      <span class="hint" id="backup-pass-hint">{t('At least {n} characters', { n: MIN_PASSPHRASE_LENGTH })}</span>
    </div>
    <div class="cell field">
      <label class="label" for="backup-repeat">{t('Repeat passphrase')}</label>
      <input id="backup-repeat" type="password" autocomplete="new-password" bind:value={repeat} />
      {#if mismatch}<span class="hint error" role="alert">{t('The passphrases do not match.')}</span>{/if}
    </div>
  </section>
  <div class="actions-bottom">
    {#if prepared}
      <p class="message" role="status">{t('Backup encrypted. Now save the file, e.g. to iCloud Drive.')}</p>
      <button class="btn wide" type="button" onclick={saveFile}>{t('Save file')}</button>
    {:else}
      <button class="btn wide" type="submit" disabled={tooShort || passphrase !== repeat || creating}>
        {creating ? t('Encrypting…') : t('Save backup')}
      </button>
    {/if}
    {#if createMessage}
      <p class="message" class:error={!createMessage.ok} role="status">{createMessage.text}</p>
    {/if}
  </div>
</form>

<h2 class="group-title">{t('Restore backup')}</h2>
<p class="explain">
  {t(
    'Choose a backup file (.samino). Entries are merged: nothing is deleted, an entry is only replaced by a newer version of itself.',
  )}
</p>
<form
  onsubmit={(event) => {
    event.preventDefault();
    restore();
  }}
>
  <section class="group">
    <div class="cell field">
      <label class="label" for="restore-file">{t('Backup file')}</label>
      <input id="restore-file" type="file" onchange={(event) => (file = event.currentTarget.files?.[0] ?? null)} />
    </div>
    <div class="cell field">
      <label class="label" for="restore-pass">{t('Passphrase')}</label>
      <input id="restore-pass" type="password" autocomplete="current-password" bind:value={restorePassphrase} />
    </div>
  </section>
  <div class="actions-bottom">
    <button class="btn wide secondary" type="submit" disabled={!file || !restorePassphrase || restoring}>
      {restoring ? t('Decrypting…') : t('Restore')}
    </button>
    {#if restoreMessage}
      <p class="message" class:error={!restoreMessage.ok} role="status">{restoreMessage.text}</p>
    {/if}
  </div>
</form>

<style>
  .explain {
    margin: 0 20px 8px;
    font-size: 14px;
    color: var(--secondary);
    line-height: 1.4;
  }
  .label {
    font-size: 13px;
    color: var(--secondary);
  }
  .hint {
    font-size: 12px;
    color: var(--secondary);
  }
  .error {
    color: var(--danger);
  }
  .message {
    margin: 10px 4px;
    text-align: center;
    color: var(--success);
  }
  .message.error {
    color: var(--danger);
  }
</style>
