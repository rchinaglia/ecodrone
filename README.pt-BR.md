# EcoDrone

[![CI](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml/badge.svg)](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml)

[English](README.md) · **Português**

Um simulador de drone de conservação da fauna no Pantanal, com uma camada de IA completa: um agente LLM que voa missões por um servidor MCP e avaliações automáticas que comparam o agente com a verdade do simulador.

> Status: início do desenvolvimento (Fase 1). O simulador funciona e você já pode pilotar no navegador. Um agente já voa missões pelo servidor MCP, por enquanto só com um modelo roteirizado nos testes. Modelos reais e as avaliações vêm a seguir.

## Por quê

O simulador sabe a verdade: onde está cada animal, quantos existem, a bateria, as zonas proibidas. Isso permite medir um agente de IA de forma objetiva — erro de contagem, violações de regras de segurança, custo e tempo por missão — em vez de mostrar uma demo e dizer "funciona".

## Arquitetura (planejada)

| Pacote       | Papel                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `core`       | Motor de simulação determinístico (TypeScript puro, aleatoriedade com semente, passo de tempo fixo, sem DOM)       |
| `mcp-server` | Expõe a camada de comandos do motor como ferramentas MCP; as regras de segurança ficam nessa camada, não no agente |
| `agent`      | Laço de ferramentas sobre o OpenRouter, atrás de uma interface `ChatModel` com uma versão falsa roteirizada        |
| `evals`      | Roda missões em Node e compara o resultado do agente com a verdade                                                 |
| `viewer`     | Reprodução dos rastros em Three.js e modo pilotado, para voar missões à mão                                        |

## Como rodar

Requisitos: Node.js 24 LTS (22.12+ funciona) e pnpm via Corepack.

```sh
corepack enable        # ou prefixe os comandos com: corepack pnpm
pnpm install
pnpm pilot             # pilotar uma missão no navegador (teclado ou gamepad)
pnpm viewer            # reproduzir uma missão gravada
pnpm check             # tipos + lint + formatação + testes
```

### Voar uma missão com um modelo real

Copie `.env.example` para `.env` e preencha a sua chave do OpenRouter e um modelo que aceite ferramentas. Isso gasta créditos de verdade, até US$ 0,10 por missão por padrão.

```sh
pnpm mission "Conte os jacarés do setor B" --seed 42
```

Os registros ficam em `runs/`. Abra o `trace.jsonl` no `pnpm viewer` para ver o voo.

### Conectar um cliente MCP

O servidor usa stdio, com um processo por missão. Para um cliente configurado por JSON:

```json
{
  "mcpServers": {
    "ecodrone": {
      "command": "node",
      "args": ["--import", "tsx", "packages/mcp-server/src/main.ts", "--seed", "42"],
      "cwd": "/caminho/para/ecodrone"
    }
  }
}
```

Opções: `--seed`, `--scenario arquivo.json` e `--trace missao.jsonl`. O rastro contém a verdade, então deixe-o longe do agente. Inicie com `node`, e não com `pnpm`, que escreve linhas próprias no stdout.

## Testes

| Suíte        | O que cobre                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status        |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `core`       | Gerador aleatório com semente (vetor de referência, determinismo, fluxos derivados, limites), relógio de passo fixo, geometria (ponto em polígono, interseção de segmentos, casos de borda), mapa (setores, terreno, zonas proibidas no caminho), drone (máquina de estados, cinemática, chegada exata, determinismo), vento (função pura do tempo, independência da ordem de consulta, rajadas, compensação, deriva), bateria (potência pela velocidade no ar, reserva de volta, BATTERY_LOW, retorno automático, pouso forçado), animais (habitat, um setor por animal, população reproduzível), validação de cenário, fachada da simulação e rastro (hash de referência, ida e volta em JSONL), câmera (projeção, área coberta, rumo, gimbal) e modelo de sensor (taxa de detecção, falsos positivos, verdade escondida), camada de comandos (um teste por regra de segurança, registro das tentativas) e rota de volta que desvia das zonas proibidas, voo manual (sticks, cerca virtual, piloto imprudente sorteado) e recriação exata de uma missão pelo rastro, API da verdade (resposta certa e causas do erro de contagem), instrumentos disponíveis para os agentes | ✅ 263 testes |
| `mcp-server` | Ferramentas pelo protocolo MCP de verdade, em memória e como processo separado por stdio: voo, bateria, recusa de comandos inseguros, rastro salvo, missão completa (mapa, movimento, fotos, detecções, relatório) e verificações de que a verdade não vaza                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | ✅ 16 testes  |
| `agent`      | Modelo falso roteirizado, cliente do OpenRouter sem rede: formato de pedidos e respostas, custo obrigatório em toda resposta, erros dentro de um 200, novas tentativas, chave fora das mensagens de erro; laço do agente: missão completa roteirizada pelo servidor MCP, limites (passos, tokens, custo), erros devolvidos ao modelo, falhas; configuração do comando de missão e um voo com o servidor em outro processo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | ✅ 33 testes  |
| `evals`      | Nota da missão a partir do rastro, silêncio sem recompensa, piloto de referência, voos humanos conferidos por nova execução, orçamento da rodada inteira, falhas do provedor separadas; sete pilotos que falham de propósito, cada um pego pela sua métrica                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | ✅ 18 testes  |
| `viewer`     | Reprodução do rastro: interpolação, conversão de eixos, voo de demonstração, teclado e gamepad, câmera em primeira pessoa igual à do sensor                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | ✅ 14 testes  |

## Resultados

Ainda não há resultados de avaliação.

## Limites conhecidos

- Os números do sensor e da bateria são plausíveis, mas não foram calibrados com equipamento real.
- O chão é plano, e as árvores não bloqueiam o drone nem a visão do sensor (um fator fixo por terreno faz esse papel).
- Os animais ficam num setor só, evitam as zonas proibidas e não reagem ao drone.
- O laço do agente e o cliente do OpenRouter ainda não foram testados com um modelo real.
- O tempo para enquanto o modelo pensa, então pairar nesse intervalo não gasta bateria.
- O piloto humano vê a imagem ao vivo, e o agente vai receber só a saída do detector.

## Roadmap

1. **Fase 1 — núcleo de IA:** motor de simulação, visual 3D mínimo, servidor MCP com regras de segurança, agente LLM, avaliações automáticas.
2. **Fase 2 — RAG e segurança:** base de protocolos de campo e espécies, avaliações do RAG.
3. **Fase 3 — visão:** fotos sintéticas com rótulo automático, treino de detector, análise sim-to-real.
4. **Fase 4 (talvez):** visual caprichado e outros veículos.

## Decisões de projeto

As decisões de arquitetura estão registradas como ADRs curtos, em inglês, em [docs/decisions](docs/decisions/README.md).

## Como este projeto é feito

Desenvolvido com um par de programação de IA (Claude Code). Toda mudança é revisada e commitada pelo autor.

## Licença

[MIT](LICENSE)
