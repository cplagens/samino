// OneDrive as a sync `Cloud`: Microsoft Graph, the app folder (`special/approot`, "Apps/Samino"),
// scope `Files.ReadWrite.AppFolder` – Samino sees nothing else in the user's OneDrive.
// Only sealed files go through here (envelope.ts); this layer never sees diary content in plain.
// Sign-in (OAuth PKCE) is separate: this adapter only asks for an access token.

import type { Cloud, CloudFile } from './engine';
import { AuthorizedClient, CloudError } from './http';

export const GRAPH = 'https://graph.microsoft.com/v1.0';
const APP_FOLDER = `${GRAPH}/me/drive/special/approot`;

export { CloudError, type AccessToken } from './http';

interface DriveItem {
  name: string;
  /** Content tag: changes only when the content changes (the eTag also on renames etc.). */
  cTag?: string;
  file?: object;
  '@microsoft.graph.downloadUrl'?: string;
}

/** `entries/abc` → `/entries/abc`, every segment encoded. */
const itemPath = (name: string) =>
  name
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');

export class OneDriveCloud extends AuthorizedClient implements Cloud {
  async list(prefix: string): Promise<CloudFile[]> {
    const folder = itemPath(prefix);
    const files: CloudFile[] = [];
    let url: string | undefined = `${APP_FOLDER}:/${folder}:/children?$select=name,cTag,file&$top=999`;
    while (url) {
      const res = await this.request(url, {}, [404]);
      if (res.status === 404) return []; // the folder does not exist yet
      const page = (await res.json()) as { value: DriveItem[]; '@odata.nextLink'?: string };
      for (const item of page.value) {
        if (item.file && item.cTag) files.push({ name: `${folder}/${item.name}`, etag: item.cTag });
      }
      url = page['@odata.nextLink'];
    }
    return files;
  }

  async get(name: string): Promise<{ text: string; etag: string } | null> {
    const res = await this.request(
      `${APP_FOLDER}:/${itemPath(name)}?$select=name,cTag,@microsoft.graph.downloadUrl`,
      {},
      [404],
    );
    if (res.status === 404) return null;
    const item = (await res.json()) as DriveItem;
    const url = item['@microsoft.graph.downloadUrl'];
    if (!url || !item.cTag) throw new CloudError(502);
    // The download URL is pre-authenticated and short-lived: no token is sent there.
    const download = await this.send(url, {});
    if (download.status === 404) return null; // deleted in between
    if (!download.ok) throw this.failure(download);
    // If the file changed between the two requests, the content is newer than the tag: the next
    // round sees a different tag and reads it again – nothing is lost.
    return { text: await download.text(), etag: item.cTag };
  }

  async put(name: string, text: string): Promise<string> {
    // Simple upload (Graph takes up to 250 MB this way); missing parent folders are created by Graph.
    const res = await this.request(`${APP_FOLDER}:/${itemPath(name)}:/content`, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain' },
      body: text,
    });
    const item = (await res.json()) as DriveItem;
    if (!item.cTag) throw new CloudError(502);
    return item.cTag;
  }

  async delete(name: string): Promise<void> {
    await this.request(`${APP_FOLDER}:/${itemPath(name)}`, { method: 'DELETE' }, [404]);
  }
}
