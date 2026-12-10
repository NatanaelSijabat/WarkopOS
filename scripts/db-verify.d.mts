export declare const REQUIRED_INDEXES: string[];
export declare function verifyConstraints(db: {
  $queryRawUnsafe(query: string): Promise<Array<{ name: string }>>;
}): Promise<string[]>;
