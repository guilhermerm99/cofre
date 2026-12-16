import { DiscordSDK } from '@discord/embedded-app-sdk';

export type DiscordSession = { token: string; reauth: () => Promise<string>; instanceId: string; userId: string | null };

/** O Discord abre a Activity com `frame_id` na query string; fora dele estamos no modo dev. */
export function insideDiscord(): boolean {
  return new URLSearchParams(window.location.search).has('frame_id');
}

/**
 * Conecta ao cliente do Discord e faz o login OAuth: authorize (code) → troca no Worker → authenticate.
 * Devolve null fora do Discord. Lança erro se o login falhar dentro do Discord.
 */
export async function initDiscord(): Promise<DiscordSession | null> {
  if (!insideDiscord()) return null;
  const clientId = import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined;
  if (!clientId) throw new Error('VITE_DISCORD_CLIENT_ID não configurado');

  const sdk = new DiscordSDK(clientId);
  await sdk.ready();

  let userId: string | null = null;
  const login = async (): Promise<string> => {
    const { code } = await sdk.commands.authorize({
      client_id: clientId,
      response_type: 'code',
      state: '',
      prompt: 'none',
      scope: ['identify', 'guilds'],
    });
    const res = await fetch('/.proxy/api/token', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (!res.ok) throw new Error(`troca de token falhou: ${res.status}`);
    const { access_token } = (await res.json()) as { access_token: string };
    const auth = await sdk.commands.authenticate({ access_token });
    userId = auth?.user?.id ?? userId;
    return access_token;
  };

  const token = await login();
  return { token, reauth: login, instanceId: sdk.instanceId, get userId() { return userId; } };
}
