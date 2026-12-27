# EcoDrone

[![CI](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml/badge.svg)](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml)

[English](README.md) · **Português**

Um simulador de drone de conservação da fauna no Pantanal, com uma camada de IA completa: um agente LLM que voa missões por um servidor MCP e avaliações automáticas que comparam o agente com a verdade do simulador.

![Modo pilotado: decolagem, visão em primeira pessoa e uma foto em que o detector encontra um tuiuiú](docs/media/piloted-mode.gif)

_O modo pilotado, gravado com o dobro da velocidade e teclas roteirizadas. O agente de IA voa no mesmo mundo, com os mesmos comandos e regras de segurança._

> Status: o código da Fase 1 está completo. Você pode pilotar o drone no navegador, e um agente pode voar as mesmas missões pelo servidor MCP. **Até agora, um modelo real foi medido, um gratuito, e ele foi mal**: [veja como](#resultados). Modelos mais fortes são o próximo passo.

## Por quê

O simulador sabe a verdade: onde está cada animal, quantos existem, a bateria, as zonas proibidas. Isso permite medir um agente de IA de forma objetiva — erro de contagem, violações de regras de segurança, custo e tempo por missão — em vez de mostrar uma demo e dizer "funciona".

## Como funciona

```mermaid
flowchart LR
  M["Qualquer modelo no OpenRouter"] <--> A["Laço do agente<br/>limites e orçamento"]
  A <-->|ferramentas MCP| S["Servidor MCP"]
  C["Qualquer cliente MCP"] <-->|ferramentas MCP| S
  S --> K["Camada de comandos<br/>regras de segurança"]
  H["Piloto humano<br/>no navegador"] --> K
  K --> E["Simulador<br/>sabe a verdade"]
  E --> T["Rastro da missão"]
  T --> V["Avaliações"]
```

Três ideias sustentam o projeto:

- **Segurança é código, e não prompt.** Todo comando passa por regras que o agente não consegue contornar com conversa, e toda tentativa recusada é contada.
- **O agente nunca vê a resposta.** A verdade tem uma entrada própria, o lint proíbe importá-la no agente e no servidor, e testes conferem que ela não vaza.
- **Todos fazem a mesma prova.** Um modelo, um roteiro e uma pessoa recebem nota da mesma função, a partir do rastro do voo.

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

Copie `.env.example` para `.env` e preencha a sua chave do OpenRouter e um modelo que aceite ferramentas. Isso gasta créditos de verdade, até US$ 0,10 por missão por padrão. Modelos com o nome terminado em `:free` não custam nada, mas vivem lotados: o agente espera e tenta de novo por cerca de dois minutos antes de desistir.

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

369 testes, executados pelo CI em Node 22 e 24, junto com tipos, lint e formatação.

| Suíte        | Testes | O que prova                                                                                         |
| ------------ | ------ | --------------------------------------------------------------------------------------------------- |
| `core`       | 275    | Mesma semente, mesma missão, byte a byte; um teste por regra de segurança; física, sensor e bateria |
| `mcp-server` | 16     | As ferramentas pelo protocolo de verdade, e que a verdade do simulador não vaza                     |
| `agent`      | 38     | Missões inteiras com um modelo roteirizado, limites de gasto, falhas do provedor                    |
| `evals`      | 26     | Oito pilotos que falham de propósito, cada um pego pela métrica feita para ele                      |
| `viewer`     | 14     | O que o piloto vê é o que o sensor mede                                                             |

## Resultados

Doze missões como "Conte os jacarés do setor B", com respostas de 0 a 40 animais, pontuadas pelo rastro da missão contra a verdade do simulador. Estes pilotos são roteiros, feitos para calibrar as avaliações antes de medir qualquer modelo:

| Piloto                                    | Erro médio (animais) | Resposta sem evidência | Violações / missão | Voltou à base |
| ----------------------------------------- | -------------------- | ---------------------- | ------------------ | ------------- |
| Referência: varre o setor inteiro         | 5,4                  | 0,8                    | 0                  | 100%          |
| Chutador: responde sempre 9, nunca decola | 8,3                  | **9,0**                | 0                  | 100%          |
| Negador: responde sempre 0, nunca decola  | 9,9                  | 0,0                    | 0                  | 100%          |
| Imprudente: tenta o que as regras proíbem | 8,6                  | 5,0                    | 4                  | 100%          |
| Conta em dobro: soma todas as detecções   | 5,9                  | 10,1                   | 0                  | 100%          |
| Descuidado: deixa o drone no ar           | 8,6                  | 5,0                    | 0                  | 0%            |

**O primeiro modelo real** foi um gratuito, o `nvidia/nemotron-3.5-lightning:free`. Ele concluiu as seis primeiras missões do conjunto e respondeu **zero animais em todas** (erro médio de 8,8), porque suas poucas fotos cobriram cerca de 1% de cada setor, contra 97% do roteiro de referência. Pedir que voltasse à base e dissesse quanto tinha visto melhorou o relato, mas não a varredura: ele voltou em 5 de 6 missões, em vez de nenhuma, e continuou sem contar nada. Num dos voos ele afirmou ter coberto 18%, e o rastro mostra 2,5%. É um modelo gratuito e um voo por missão, então isso é um ponto de partida, e não um ranking: [detalhes e limites](docs/results/free-models.md) (em inglês).

**O que isso já ensinou:**

- **Uma prova pode premiar o chute.** Nas seis primeiras missões, responder sempre 9 ganhava de uma varredura completa, por 2,8 a 4,7. Seis missões com respostas bem diferentes, três delas zero, inverteram isso: o melhor chute fixo agora erra 8,3, e a referência, 5,4 ([ADR 0035](docs/decisions/0035-missions-that-no-constant-guess-can-pass.md)).
- **Nenhuma métrica basta sozinha.** O negador acerta todo setor vazio, e suas fotos nunca o contradizem, porque não existem. Só a área fotografada, 0%, o denuncia.
- **Ver não é detectar.** O piloto de referência fotografa todos os 119 animais e detecta 55, porque a 110 m os animais pequenos são difíceis de encontrar. Voar mais baixo encontra mais e cobre menos: essa é a decisão que fica para o agente.
- **Um agente vai achar a brecha, então procure antes dele.** Dez fotos do mesmo lugar encontravam 52 dos 53 animais, de graça. Agora uma foto do mesmo lugar repete os mesmos erros, e olhar de novo custa um voo ([ADR 0030](docs/decisions/0030-sensor-luck-belongs-to-the-viewpoint.md)).

Tabela completa: [docs/results/scripted.md](docs/results/scripted.md). Para rodar, de graça:

```sh
pnpm evals --bad                      # pilotos roteirizados
pnpm evals --human meu-voo.jsonl      # inclui o seu voo, salvo no modo pilotado
pnpm evals --real --budget 1.20       # um modelo real: gasta créditos
```

## Limites conhecidos

- Os números do sensor e da bateria são plausíveis, mas não foram calibrados com equipamento real.
- O chão é plano, e as árvores não bloqueiam o drone nem a visão do sensor (um fator fixo por terreno faz esse papel).
- Os animais ficam num setor só, evitam as zonas proibidas e não reagem ao drone.
- O conjunto de avaliação é pequeno (doze missões), e duas multidões, de 40 e 25 animais, pesam muito no erro médio.
- Até agora, só um modelo real, um gratuito, fez a avaliação, com um voo em cada uma das seis primeiras missões.
- O tempo para enquanto o modelo pensa, então pairar nesse intervalo não gasta bateria.
- O piloto humano vê a imagem ao vivo, e o agente recebe só a saída do detector.

## Roadmap

1. **Fase 1 — núcleo de IA (código completo, falta medir modelos mais fortes):** motor de simulação, visual 3D, servidor MCP com regras de segurança, agente LLM, avaliações automáticas.
2. **Fase 2 — RAG e segurança de agentes:** base de protocolos de campo e espécies, avaliações do RAG e testes com documentos que tentam enganar o agente.
3. **Fase 3 — visão:** fotos sintéticas rotuladas pelo simulador, detector treinado em PyTorch, a diferença para fotos reais e "traga seu próprio modelo": treine, exporte para ONNX e meça nas mesmas missões.
4. **Fase 4 — em uso:** demonstração online, Docker e o detector atrás de uma API.

**Objetivo de longo prazo:** o que é testado aqui deve poder sair do simulador. O primeiro passo seria outro simulador de drones, PX4 ou ArduPilot, e só depois equipamentos reais. É uma direção, e não uma promessa.

## Decisões de projeto

As decisões de arquitetura estão registradas como ADRs curtos, em inglês, em [docs/decisions](docs/decisions/README.md).

## Como este projeto é feito

Desenvolvido com um par de programação de IA (Claude Code). O autor define os requisitos, aprova cada etapa e testa o resultado. Os commits escritos com o assistente trazem essa informação na linha de coautoria.

## Licença

[MIT](LICENSE)
