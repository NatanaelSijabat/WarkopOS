declare module '*/db-safety.mjs' {
  export function assertDatabaseTargetAllowed(
    operation?: string,
  ): { url: string; local: boolean };
}

declare module '*/db-verify.mjs' {
  export const REQUIRED_INDEXES: string[];
  export function verifyConstraints(db: {
    $queryRawUnsafe(query: string): Promise<Array<{ name: string }>>;
  }): Promise<string[]>;
}
