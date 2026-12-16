import { describe, expect, test } from 'vitest';
import { formatPtBr, recordMessage } from '../src/records';

const alice = { user_id: 'a', username: 'alice', avatar: null };
const bob = { user_id: 'b', username: 'bob', avatar: null };

describe('recordMessage', () => {
  test('outra pessoa assume o topo', () => {
    expect(recordMessage({ ...alice, best: 5400 }, bob, 6120, 7)).toEqual({
      content: '🔓 <@b> abriu 7 cofres e tomou o 1º lugar do ranking com 6.120 pontos! <@a> perdeu o posto (5.400 pontos).',
      allowed_mentions: { users: ['b', 'a'], parse: [] },
    });
  });
  test('dono do topo melhora o próprio recorde', () => {
    expect(recordMessage({ ...alice, best: 5400 }, alice, 6120, 7)?.content)
      .toBe('🔓 <@a> aumentou o próprio recorde: 6.120 pontos (antes 5.400).');
    expect(recordMessage({ ...alice, best: 5400 }, alice, 6120, 7)?.allowed_mentions.users).toEqual(['a']);
  });
  test('ranking vazio inaugura', () => {
    expect(recordMessage(null, bob, 300, 0)?.content).toBe('🔓 <@b> inaugurou o ranking com 300 pontos.');
  });
  test('empate ou abaixo do topo não anuncia', () => {
    expect(recordMessage({ ...alice, best: 5400 }, bob, 5400, 3)).toBeNull();
    expect(recordMessage({ ...alice, best: 5400 }, bob, 100, 1)).toBeNull();
  });
  test('singular para 1 cofre', () => {
    expect(recordMessage({ ...alice, best: 10 }, bob, 500, 1)?.content).toContain('abriu 1 cofre e tomou');
  });
  test('formatPtBr', () => {
    expect([0, 999, 1000, 1234567].map(formatPtBr)).toEqual(['0', '999', '1.000', '1.234.567']);
  });
});
