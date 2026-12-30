import type { IKnowledgeStore } from './i-knowledge-store.js';
import type { IStorageBackend } from './i-storage-backend.js';
import type { FileContent } from '../core/file-content.js';

/**
 * Adapts any `IStorageBackend` to the `IKnowledgeStore` interface.
 *
 * @deprecated Nothing in the engine uses this since knowledge is fetched through `ICatalog`
 * (`RuntimeContext.catalog`); `search` is only a stub. Slated for removal in a future breaking release.
 */
export class FileStoreKnowledgeAdapter implements IKnowledgeStore {
  constructor(private readonly store: IStorageBackend) {}

  get(ref: string): Promise<FileContent> {
    return this.store.readWithVersion(ref);
  }

  search(_query: string): Promise<FileContent> {
    return Promise.resolve({ content: '', version: '' });
  }
}
