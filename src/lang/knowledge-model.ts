export interface KnowledgeModel {
  name: string;
  imports?: Record<string, string>;
  layers?: {
    domain?: string | string[];
    inference?: string | string[];
    task?: string | string[];
  };
}

export interface CatalogEntry {
  id: string;
  name: string;
  /** Path relative to the storage backend root where the model's files live. */
  path: string;
}

export interface KnowledgeCatalog {
  domains: CatalogEntry[];
}
