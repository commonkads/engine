export interface KnowledgeRole {
  name: string;
  type: 'dynamic' | 'static';
  domainMapping?: string;
}
