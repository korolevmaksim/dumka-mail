import { describe, expect, it } from 'vitest';
import { batchScope } from '../renderer/src/lib/batchTargets';

const personal = { accountId: 'home@example.com', id: 'same' };
const newsletter = { accountId: 'work@example.com', id: 'same' };
const other = { accountId: 'work@example.com', id: 'other' };
const loaded = [personal, newsletter, other];

describe('batchScope', () => {
  it('touches only the named account when two accounts share a thread id', () => {
    const scope = batchScope(['same'], loaded, [newsletter, newsletter]);
    expect(scope.targets).toEqual([newsletter]);
    expect(loaded.filter(scope.includes)).toEqual([newsletter]);
  });

  it('keeps both conversations when both were named', () => {
    expect(batchScope(['same', 'same'], loaded, [personal, newsletter]).targets).toEqual([personal, newsletter]);
  });

  it('resolves bare ids as before', () => {
    const scope = batchScope(['other', 'missing'], loaded);
    expect(scope.targets).toEqual([other, { id: 'missing', accountId: null }]);
    expect(loaded.filter(scope.includes)).toEqual([other]);
  });
});
