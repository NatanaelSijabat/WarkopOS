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

declare module '*/docker-pg.mjs' {
  export interface PgCredential {
    user: string;
    password: string;
    database: string;
    host: string;
    port: string;
  }
  export function parsePgUrl(raw: string): PgCredential;
  export function assertDisposable(name: string): void;
}
