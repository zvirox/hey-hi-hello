/** Local sentence encoder. Every field affecting vector compatibility is part of the cache key. */
export interface SemanticProvider {
  readonly model: string;
  readonly revision: string;
  readonly tokenizer: string;
  readonly pooling: string;
  readonly dimensions: number;
  /** A worker can overlap startup with cache validation. Wait before using or publishing results. */
  ready?(): Promise<void>;
  embed(texts: readonly string[]): Promise<number[][]>;
}
