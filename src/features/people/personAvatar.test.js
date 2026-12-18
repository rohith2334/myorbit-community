import { describe, expect, it } from 'vitest';
import { getPersonAvatar } from './personAvatar';

describe('person avatars', () => {
  it('keeps the generated avatar stable for each person and varies it across people', () => {
    const first = getPersonAvatar({ id: 'person-a', name: 'Alex' });
    expect(getPersonAvatar({ id: 'person-a', name: 'Alex' })).toEqual(first);
    expect(getPersonAvatar({ id: 'person-b', name: 'Sam' })).not.toEqual(first);
  });
});
