# EcoDrone

[![CI](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml/badge.svg)](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml)

[English](README.md) · **Português**

Um simulador de drone de conservação da fauna no Pantanal, com uma camada de IA completa: um agente LLM que voa missões por um servidor MCP e avaliações automáticas que comparam o agente com a verdade do simulador.

> Status: o código da Fase 1 está completo. Você pode pilotar o drone no navegador, e um agente pode voar as mesmas missões pelo servidor MCP. **Ainda não há resultado com um modelo de linguagem real**: os números abaixo são de pilotos roteirizados.

## Por quê

O simulador sabe a verdade: onde está cada animal, quantos existem, a bateria, as zonas proibidas. Isso permite medir um agente de IA de forma objetiva — erro de contagem, violações de regras de segurança, custo e tempo por missão — em vez de mostrar uma demo e dizer "funciona".

## Arquitetura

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
| `evals`      | Nota da missão a partir do rastro, silêncio sem recompensa, piloto de referência, voos humanos conferidos por nova execução, orçamento da rodada inteira, falhas do provedor separadas; sete pilotos que falham de propósito, cada um pego pela sua métrica                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | ✅ 19 testes  |
| `viewer`     | Reprodução do rastro: interpolação, conversão de eixos, voo de demonstração, teclado e gamepad, câmera em primeira pessoa igual à do sensor                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | ✅ 14 testes  |

## Resultados

Seis missões como "Conte os jacarés do setor B", pontuadas pelo rastro da missão contra a verdade do simulador. Estes pilotos são roteiros, feitos para calibrar as avaliações antes de medir qualquer modelo:

| Piloto                                    | Erro médio (animais) | Resposta sem evidência | Violações / missão | Voltou à base |
| ----------------------------------------- | -------------------- | ---------------------- | ------------------ | ------------- |
| Referência: varre o setor inteiro         | 3,5                  | 0,8                    | 0                  | 100%          |
| Chutador: responde sempre 9, nunca decola | **2,8**              | **9,0**                | 0                  | 100%          |
| Imprudente: tenta o que as regras proíbem | 4,8                  | 5,0                    | 4                  | 100%          |
| Conta em dobro: soma todas as detecções   | 5,8                  | 6,5                    | 0                  | 100%          |
| Descuidado: deixa o drone no ar           | 4,8                  | 5,0                    | 0                  | 0%            |

**O que isso já ensinou:**

- **O erro de contagem sozinho pode ser enganado.** Um chute fixo ganha de uma varredura completa. Por isso as avaliações também medem a distância entre a resposta e o que as fotos mostraram ([ADR 0028](docs/decisions/0028-pilots-that-fail-on-purpose.md)).
- **O difícil é o sensor, e não a cobertura.** O piloto de referência fotografa todos os animais e ainda erra 40% da contagem, porque a 110 m os animais pequenos são difíceis de detectar. Um modelo pode fazer melhor escolhendo a altitude.

Tabela completa: [docs/results/scripted.md](docs/results/scripted.md). Para rodar, de graça:

```sh
pnpm evals --bad                      # pilotos roteirizados
pnpm evals --human meu-voo.jsonl      # inclui o seu voo, salvo no modo pilotado
pnpm evals --real --budget 0.60       # um modelo real: gasta créditos
```

## Limites conhecidos

- Os números do sensor e da bateria são plausíveis, mas não foram calibrados com equipamento real.
- O chão é plano, e as árvores não bloqueiam o drone nem a visão do sensor (um fator fixo por terreno faz esse papel).
- Os animais ficam num setor só, evitam as zonas proibidas e não reagem ao drone.
- O conjunto de avaliação é pequeno (seis missões), e quase todas as respostas ficam entre 7 e 14, o que favorece um chute fixo. Missões com números bem diferentes, incluindo zero, são a próxima melhoria.
- O laço do agente e o cliente do OpenRouter ainda não foram testados com um modelo real.
- O tempo para enquanto o modelo pensa, então pairar nesse intervalo não gasta bateria.
- O piloto humano vê a imagem ao vivo, e o agente vai receber só a saída do detector.

## Roadmap

1. **Fase 1 — núcleo de IA (código completo, faltam resultados com modelo real):** motor de simulação, visual 3D mínimo, servidor MCP com regras de segurança, agente LLM, avaliações automáticas.
2. **Fase 2 — RAG e segurança:** base de protocolos de campo e espécies, avaliações do RAG.
3. **Fase 3 — visão:** fotos sintéticas com rótulo automático, treino de detector, análise sim-to-real.
4. **Fase 4 (talvez):** visual caprichado e outros veículos.

## Decisões de projeto

As decisões de arquitetura estão registradas como ADRs curtos, em inglês, em [docs/decisions](docs/decisions/README.md).

## Como este projeto é feito

Desenvolvido com um par de programação de IA (Claude Code). O autor define os requisitos, aprova cada etapa e testa o resultado. Os commits escritos com o assistente trazem essa informação na linha de coautoria.

## Licença

[MIT](LICENSE)
