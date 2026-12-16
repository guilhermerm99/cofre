import type { Entry, Player } from './types';

export type RecordMessage = { content: string; allowed_mentions: { users: string[]; parse: [] } };

export function formatPtBr(n: number): string {
  return Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Mensagem do canal quando uma partida validada passa o 1º lugar. `prevTop` é o topo lido antes da
 * gravação. Devolve null quando não há recorde (empate ou abaixo do topo).
 */
export function recordMessage(prevTop: Entry | null, winner: Player, score: number, safes: number): RecordMessage | null {
  const me = `<@${winner.user_id}>`;
  const pts = formatPtBr(score);
  const mentions = (users: string[]): RecordMessage['allowed_mentions'] => ({ users, parse: [] });

  if (!prevTop) return { content: `🔓 ${me} inaugurou o ranking com ${pts} pontos.`, allowed_mentions: mentions([winner.user_id]) };
  if (score <= prevTop.best) return null;
  if (prevTop.user_id === winner.user_id) {
    return {
      content: `🔓 ${me} aumentou o próprio recorde: ${pts} pontos (antes ${formatPtBr(prevTop.best)}).`,
      allowed_mentions: mentions([winner.user_id]),
    };
  }
  const cofres = safes === 1 ? '1 cofre' : `${safes} cofres`;
  return {
    content: `🔓 ${me} abriu ${cofres} e tomou o 1º lugar do ranking com ${pts} pontos! <@${prevTop.user_id}> perdeu o posto (${formatPtBr(prevTop.best)} pontos).`,
    allowed_mentions: mentions([winner.user_id, prevTop.user_id]),
  };
}
