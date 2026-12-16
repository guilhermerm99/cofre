# Cofre

Minigame de abrir cofre por timing, feito como Activity do Discord para o servidor LARICOS CLUB™. O ponteiro gira no mostrador e o jogador precisa parar dentro da faixa verde. Cada 4 acertos abrem um cofre, e a velocidade aumenta a cada acerto. Cada jogador tem 3 vidas, e o ranking guarda a melhor pontuação de cada membro.

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `packages/core` | Regras e simulação determinística (passo fixo de 1/120 s, PRNG com seed). O cliente usa para jogar e o servidor para refazer a partida. |
| `apps/client` | Jogo em Canvas (Vite + TypeScript) e login via `@discord/embedded-app-sdk`. |
| `apps/worker` | Cloudflare Worker: API, assets estáticos e banco D1. |

A pontuação nunca vem do cliente. O servidor entrega a seed da partida, recebe os ticks em que houve clique, refaz a partida com o `core` e só então grava o resultado.

## Desenvolvimento

```bash
npm install
npm test                 # testes de todos os pacotes
npm run dev -w apps/client   # jogo local em http://localhost:5173 (modo dev, sem ranking)
```

Fora do Discord, sem `frame_id` na URL, o jogo roda localmente com seed aleatória e sem ranking.

Para a API local:

```bash
cd apps/worker
cp .dev.vars.example .dev.vars   # preencher DISCORD_CLIENT_SECRET
npm run db:migrate:local
npm run dev                      # http://127.0.0.1:8787
```

## Configuração no Discord

1. Em https://discord.com/developers/applications, crie uma aplicação.
2. Em **OAuth2**, copie o Client ID e o Client Secret e adicione o redirect `https://127.0.0.1`. O SDK exige um redirect cadastrado, mesmo sem usá-lo.
3. Em **Activities > Settings**, habilite Activities.
4. Em **Activities > URL Mappings**, aponte o prefixo `/` para o domínio do Worker (ex.: `cofre.<sua-conta>.workers.dev`).
5. Instale a aplicação no servidor LARICOS CLUB™ (é preciso ter a permissão Gerenciar Servidor).
6. Pegue o ID do servidor: ative o Modo Desenvolvedor no Discord, clique com o botão direito no servidor e use Copiar ID.

## Deploy na Cloudflare

```bash
cd apps/worker
npx wrangler login
npx wrangler d1 create cofre        # copie o database_id para o wrangler.toml
npm run db:migrate                  # aplica as migrations no D1 remoto
npx wrangler secret put DISCORD_CLIENT_SECRET
```

No `apps/worker/wrangler.toml`, preencha `DISCORD_CLIENT_ID` e `GUILD_ID` em `[vars]`. Depois, na raiz:

```bash
VITE_DISCORD_CLIENT_ID=<client id> npm run deploy
```

O `VITE_DISCORD_CLIENT_ID` entra no bundle durante o build. Se preferir, deixe o valor em `apps/client/.env`.

## Aviso de recorde no canal

Quando uma partida validada passa o 1º lugar, o Worker posta no canal configurado. Para ativar, crie um webhook no canal (Editar canal → Integrações → Webhooks) e cadastre a URL como secret `RECORD_WEBHOOK_URL` no Worker. Sem o secret, o aviso fica desligado.

## Placar ao vivo da call

Quem abre o Cofre pela mesma sessão de Activity entra numa sala (Durable Object `Room`, um por `instanceId`). O cliente pede um ticket de 60 s em `POST /api/room-ticket` e abre um WebSocket em `/api/room/:instanceId/ws?ticket=...`. Daí em diante, o cliente envia o estado da partida a cada evento, e a sala devolve a lista de jogadores para todos. Esses números servem só para exibição; o ranking continua validado por replay.

## Regras de validação da API

- Só entram membros do servidor configurado em `GUILD_ID`. A filiação é conferida no Discord e fica em cache por 5 minutos.
- Cada pessoa tem uma partida aberta por vez, até 30 partidas por hora e duração máxima de 30 minutos.
- A partida é rejeitada se a duração simulada passar do tempo real decorrido em mais de 2 segundos.
- O reenvio do mesmo resultado é idempotente. Um resultado diferente para a mesma partida recebe 409.
