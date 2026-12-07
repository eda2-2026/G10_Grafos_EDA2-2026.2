# Análise de complexidade

Notação: **V** e **E** são os vértices e arestas do grafo, **P** os processos cadastrados, **R** os recursos, **k** o número de deadlocks e **S** o total de elementos das cadeias de espera devolvidas.

No grafo de alocação, cada recurso tem no máximo um dono e cada processo no máximo um pedido. Portanto, **E = O(V)**. Os tempos medidos estão em [benchmarks.md](benchmarks.md).

## Custo por operação

| Módulo | Operação | Tempo |
|---|---|---|
| `DirectedGraph` (`Map` + `Set`) | inserir/remover/consultar vértice ou aresta | O(1) |
| | `removeVertex` | O(V + E): não há lista de entrada |
| Algoritmos | `bfs`, `dfs`, `reverseGraph` | O(V + E) |
| | `findCycles` (DFS de três cores) | O(V + E) mais o tamanho dos ciclos |
| `ResourceManager` | cadastrar, `requestResource` | O(1) |
| | `releaseResource` | O(q), sendo q o tamanho da fila |
| | `completeProcess`, `terminateProcess` | O(V + E + R) |
| Deadlocks | `buildWaitForGraph`, `detectDeadlocks` | O(P + V + E) |
| | `analyzeImpact` | O(V + E + S) |
| | `resolveDeadlocks` (automático) | O(k · (V + E)) |

## Por que é linear

**Uma DFS acha todos os deadlocks.** Um processo bloqueado espera um único recurso, e cada recurso tem um único dono. Logo, cada vértice do grafo de espera tem no máximo uma aresta de saída, e daí vêm três consequências:
- dois ciclos não podem compartilhar um vértice, então os ciclos são disjuntos;
- quando a DFS entra num ciclo, percorre-o inteiro e o detecta uma única vez;
- a soma dos tamanhos dos ciclos é no máximo V.

Assim, `findCycles` custa O(V) no grafo de espera.

**O impacto vem do grafo reverso.** Quem depende de um ciclo é quem consegue alcançá-lo. Invertendo as arestas, esses processos passam a ser alcançáveis *a partir* do ciclo. Uma BFS iniciada no ciclo encontra todos eles, e o nível de cada um é a distância até o deadlock. Como os ciclos são disjuntos, as BFS não se sobrepõem.

## Onde o custo fica quadrático

Os benchmarks confirmam o previsto. Nos casos lineares, o tempo cerca de dobra quando n dobra; nos três casos abaixo, ele cerca de quadruplica.

| Caso | Causa | Medido | Melhoria possível |
|---|---|---|---|
| `analyzeImpact` numa cadeia de n dependentes | Cada dependente recebe a cadeia completa: S ≈ n²/2. Com os mesmos n dependentes em leque (distância 1), o custo fica linear. | cascata: 6 ms → 487 ms (n 500 → 4 000); leque: 95 ms com n = 64 000 | Devolver só o predecessor de cada dependente |
| Resolver k deadlocks independentes | Cada vítima chama `removeVertex`, que custa O(V + E). | 28 ms → 2,6 s (n 500 → 4 000); com 1 vítima, 526 ms com n = 64 000 | Guardar a lista de entrada no grafo |
| Montar um cenário pelo `SimulationEngine` | A detecção é refeita depois de cada operação. | 48 ms → 2,9 s (100 → 800 processos) | Detecção incremental a partir da aresta nova |

Nos maiores tamanhos dos casos lineares, a razão entre tempos fica entre 2,5 e 3 por efeito de cache e de coleta de lixo, mas fica longe de 4.

Nenhuma dessas melhorias foi implementada: os tamanhos de um simulador educacional (dezenas de processos) não precisam delas.
