import type { Cloud, CloudFile } from '../src/lib/sync/engine';

/** A provider folder in memory; every put gets a new etag. */
export class MemoryCloud implements Cloud {
  files = new Map<string, { text: string; etag: string }>();
  private counter = 0;
  async list(prefix: string): Promise<CloudFile[]> {
    return [...this.files].filter(([name]) => name.startsWith(prefix)).map(([name, f]) => ({ name, etag: f.etag }));
  }
  async get(name: string) {
    return this.files.get(name) ?? null;
  }
  async put(name: string, text: string) {
    const etag = `e${++this.counter}`;
    this.files.set(name, { text, etag });
    return etag;
  }
  async delete(name: string) {
    this.files.delete(name);
  }
}
