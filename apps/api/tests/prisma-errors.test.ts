import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'bun:test';
import { isPrismaCode, prismaKnownErrorCode } from '../src/lib/prisma-errors';

class ForeignPrismaError extends Error {
  readonly code: string;

  constructor(code: string) {
    super('foreign client error');
    this.name = 'PrismaClientKnownRequestError';
    this.code = code;
  }
}

describe('Prisma known request error detection', () => {
  it('recognizes errors from the separately generated PostgreSQL client shape', () => {
    const error = new ForeignPrismaError('P2002');

    expect(prismaKnownErrorCode(error)).toBe('P2002');
    expect(isPrismaCode(error, 'P2002')).toBe(true);
    expect(isPrismaCode(error, 'P2025')).toBe(false);
  });

  it('still recognizes the default generated client error', () => {
    const error = new Prisma.PrismaClientKnownRequestError('duplicate', {
      code: 'P2002',
      clientVersion: 'test',
    });

    expect(prismaKnownErrorCode(error)).toBe('P2002');
    expect(isPrismaCode(error, 'P2002')).toBe(true);
  });

  it('ignores unrelated errors and non-error values', () => {
    expect(prismaKnownErrorCode(new Error('boom'))).toBeUndefined();
    expect(prismaKnownErrorCode({ name: 'OtherError', code: 'P2002' })).toBeUndefined();
    expect(prismaKnownErrorCode({ name: 'PrismaClientKnownRequestError', code: 2002 })).toBeUndefined();
    expect(prismaKnownErrorCode(null)).toBeUndefined();
    expect(prismaKnownErrorCode('P2002')).toBeUndefined();
  });
});
