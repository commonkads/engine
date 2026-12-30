/** Identifies the chain stage that produced an audit or timing entry. */
export interface StageTag {
  index: number;
  name: string;
  /** The enclosing stage when this stage belongs to a nested chain. */
  parent?: StageTag;
}
