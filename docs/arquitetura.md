# Arquitetura do DeadlockGraph

Este documento descreve como o simulador está organizado, como uma operação percorre o sistema e quais decisões de projeto sustentam a detecção de deadlocks. A análise de custo de cada parte está em [complexidade.md](complexidade.md).

## Camadas

O núcleo (`src/`) é JavaScript puro, sem dependências externas, e não conhece a interface. Cada camada usa apenas as camadas abaixo dela.

```text
ui/                 React + Vite: desenho SVG próprio, painéis e formulários
  │  usa somente dados JSON
src/simulation/     SimulationEngine, catálogo de cenários, EventLog
  │
src/deadlock/       grafo de espera, detecção, análise de impacto, resolução
  │
src/managers/       ResourceManager: posse, solicitações e filas FIFO
  │
src/models/         Process e Resource (estados e validação)
src/algorithms/     BFS, DFS, grafo reverso, detecção de ciclos
  │
src/structures/     DirectedGraph (lista de adjacência)
```

| Pasta | Módulos | Responsabilidade |
|---|---|---|
| `structures/` | `directed-graph.js` | Grafo direcionado com `Map<vértice, Set<vizinhos>>`. Ordem de inserção preservada, consultas devolvem cópias. |
| `algorithms/` | `bfs.js`, `dfs.js`, `reverse-graph.js`, `cycle-detection.js` | Algoritmos genéricos, implementados à mão, que não alteram o grafo recebido. |
| `models/` | `process.js`, `resource.js` | Atributos validados e máquina de estados do processo (`ACTIVE`, `BLOCKED`, `COMPLETED`, `TERMINATED`). |
| `managers/` | `resource-manager.js` | Única porta para alterar o sistema: cadastrar, solicitar, liberar, concluir e encerrar. Mantém o grafo de alocação. |
| `deadlock/` | `wait-for-graph.js`, `deadlock-detector.js`, `impact-analysis.js`, `deadlock-resolver.js` | Derivam análises do gerenciador. Só o resolvedor altera o sistema, e somente encerrando processos. |
| `simulation/` | `simulator.js`, `scenarios.js`, `event-log.js` | Fachada para a interface: executa operações e cenários, registra eventos e devolve snapshots JSON. |
| `ui/src/lib/` | `view-model.js`, `graph-layout.js`, `labels.js` | Funções puras que transformam o snapshot em nós, arestas, posições e textos em português. |
| `ui/src/components/` | 8 componentes | Painéis da interface. |

## Os dois grafos

**Grafo de alocação de recursos (RAG).** Processos e recursos são vértices. A aresta `R → P` significa que R está alocado a P, e a aresta `P → R` significa que P aguarda R. O `ResourceManager` mantém esse grafo atualizado a cada operação.

**Grafo de espera (WFG).** Contém só os processos vivos. Para cada solicitação `P → R` cujo recurso tem dono `R → Q`, cria-se `P → Q`: P espera Q. Ele é reconstruído a partir do RAG sempre que é necessário (`buildWaitForGraph`).

```text
RAG                                    WFG
P1 ──pede──▶ R2 ──alocado a──▶ P2      P1 ──espera──▶ P2
▲                               │      ▲              │
└──alocado a── R1 ◀──pede───────┘      └───espera─────┘

ciclo P1 → R2 → P2 → R1 → P1           ciclo P1 → P2 → P1 = deadlock
```

## Fluxo de uma operação

Exemplo: o usuário clica em **Solicitar** com P2 e R1 selecionados.

1. `App.jsx` chama `engine.requestResource('P2', 'R1')` dentro de um `try/catch`.
2. `SimulationEngine` delega ao `ResourceManager`.
   - Se R1 está livre, o gerenciador cria a aresta `R1 → P2` e devolve `GRANTED`.
   - Se R1 está ocupado, cria `P2 → R1`, coloca P2 no fim da fila FIFO de R1, muda P2 para `BLOCKED` e devolve `WAITING`.
3. O motor registra o evento (`RESOURCE_ALLOCATED` ou `PROCESS_BLOCKED`) e atualiza a análise:
   1. `detectDeadlocks` constrói o WFG e roda `findCycles`;
   2. `analyzeImpact` faz uma BFS no WFG reverso a partir de cada ciclo;
   3. o motor compara o resultado com os deadlocks anteriores e registra `DEADLOCK_DETECTED` ou `DEADLOCK_RESOLVED` quando algo mudou.
4. A interface pede `getSnapshot()` e `getHistory()` e redesenha. O snapshot é JSON independente: a interface nunca recebe referências internas do motor.

Se a operação for inválida (por exemplo, liberar um recurso que o processo não possui), o gerenciador lança um erro antes de alterar qualquer coisa. O motor não registra evento de sucesso, e a interface mostra o aviso mantendo o estado anterior.

## Resolução

`resolveDeadlocks` encerra processos:

- **Estratégias automáticas** (`LOWEST_PRIORITY`, `FEWEST_RESOURCES`, `MOST_RECENT`): em cada rodada, escolhem uma vítima por deadlock e detectam de novo. As rodadas se repetem até não restar ciclo. Em caso de empate, a vítima é o processo mais recente.
- **`MANUAL`**: encerra apenas o processo indicado.

O encerramento libera os recursos da vítima, e cada recurso passa ao primeiro da fila. Por isso, um encerramento pode desbloquear processos que estavam apenas esperando.

`compareStrategies` executa cada estratégia automática numa cópia nova do sistema e devolve quantas vítimas houve, a prioridade perdida e os recursos liberados. O sistema original não muda.

## Decisões de projeto

| Decisão | Motivo | Consequência |
|---|---|---|
| Recursos de instância única | Com uma só instância, ciclo no WFG equivale a deadlock. | Recursos com várias instâncias exigiriam o algoritmo do banqueiro; isso está fora do escopo. |
| O RAG é a única fonte de posse e solicitação | Evita duas estruturas que precisariam concordar. | O dono de R é o único vizinho de saída de R; o pedido de P é o único vizinho de saída de P. |
| Fila FIFO por recurso | Define quem recebe o recurso liberado de forma justa e determinística. | A fila guarda só a ordem; as arestas `P → R` continuam sendo a verdade. Os testes verificam que as duas concordam. |
| Um processo `BLOCKED` não age | Um processo parado não pode pedir outro recurso. | Cada processo tem no máximo um pedido pendente, então o WFG tem grau de saída ≤ 1. |
| Grau de saída ≤ 1 no WFG | Os ciclos são disjuntos. | Uma única DFS de três cores encontra todos os deadlocks, cada um exatamente uma vez (ver [complexidade.md](complexidade.md)). |
| Processos finalizados saem do grafo | O grafo descreve só o que ainda disputa recursos. | O histórico do processo continua consultável em `getProcesses()`, e o identificador não é reaproveitado. |
| Núcleo independente da interface | Permite testar tudo com `node --test`, sem navegador. | A interface conversa com o núcleo só por `SimulationEngine` e por JSON. |
| Desenho SVG próprio, sem biblioteca de grafos | Mantém a regra do trabalho de não usar bibliotecas de grafos. | Os layouts (bipartido e circular) são determinísticos e testados em `tests/ui/`. |

## Testes

`npm test` roda todos os arquivos `tests/**/*.test.js` com o Node Test Runner.

| Pasta | O que cobre |
|---|---|
| `tests/structures`, `algorithms`, `models`, `managers`, `deadlock`, `simulation` | Testes unitários, um arquivo por módulo de `src/`. |
| `tests/ui` | Lógica pura da interface: layouts, rótulos e modelo de visualização. |
| `tests/integration` | Testes de integração: comparação com um oráculo ingênuo em 200 sistemas aleatórios, invariantes da resolução, os 8 cenários passo a passo e cenários de estresse. |
| `tests/bench` | Garante que os geradores do benchmark produzem as entradas que prometem. |

O **oráculo** (`tests/support/oracle.js`) não usa nenhum algoritmo de grafos do projeto. Para cada processo, ele segue a cadeia "recurso pedido → dono" passo a passo, e a partir disso decide se o processo está em deadlock, bloqueado indiretamente (e a que distância) ou só esperando. Se a DFS, a BFS ou a construção do WFG tivessem um erro, as respostas dos dois métodos deixariam de coincidir.
