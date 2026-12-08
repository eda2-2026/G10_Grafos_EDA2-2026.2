# DeadlockGraph

**Número do grupo:** 10<br>
**Conteúdo da disciplina:** Grafos<br>
**Semestre:** 2026.2

## Alunos

| Matrícula | Aluno |
| -- | -- |
| 241011054 | Enzo Menali Vettorato |
| 241025971 | Paulo Vitor Gomes |

### Vídeo de apresentação

https://drive.google.com/file/d/1hDCH8bmqqdWmmdt8xZrt1uWj2FfV9_jq/view?usp=sharing

## Sobre

O DeadlockGraph simula processos que disputam recursos compartilhados. Ele detecta deadlocks, mostra quais processos são afetados por eles e aplica estratégias para resolvê-los, usando grafos.

Um **deadlock** acontece quando processos esperam uns pelos outros em círculo. Por exemplo: P1 tem R1 e pede R2, enquanto P2 tem R2 e pede R1. Nenhum dos dois consegue continuar sem uma intervenção. O projeto é um simulador educacional: não se trata de um sistema operacional real.

### Os dois grafos

- **Grafo de alocação de recursos (RAG):** os vértices são processos e recursos. A aresta `R → P` indica que o recurso está alocado ao processo; a aresta `P → R` indica que o processo aguarda o recurso.
- **Grafo de espera (WFG):** construído a partir do RAG, contém só processos. A aresta `P1 → P2` indica que P1 aguarda um recurso que está com P2. Como cada recurso tem uma única instância, **um ciclo nesse grafo é um deadlock**.

### Algoritmos

Todos foram implementados manualmente, sem bibliotecas de grafos.

| Algoritmo | Onde é usado | Arquivo |
| -- | -- | -- |
| Lista de adjacência | Armazenamento dos dois grafos | `src/structures/directed-graph.js` |
| DFS de três cores | Detecção de ciclos (deadlocks) no grafo de espera | `src/algorithms/cycle-detection.js` |
| Grafo reverso + BFS | Processos bloqueados indiretamente por um deadlock e sua distância até o ciclo | `src/deadlock/impact-analysis.js` |
| BFS e DFS genéricas | Base das análises; percorrem cadeias de espera | `src/algorithms/bfs.js`, `src/algorithms/dfs.js` |

Como cada processo bloqueado espera exatamente um recurso, o grafo de espera tem **grau de saída ≤ 1**. Por isso, os ciclos são disjuntos, e uma única DFS encontra todos os deadlocks em **O(V + E)**.

### O que o simulador faz

- Cadastra processos (com prioridade de 1 a 10) e recursos; solicita, libera, finaliza e encerra processos. Os pedidos a recursos ocupados entram numa fila FIFO.
- Detecta os deadlocks após cada operação e mostra cada ciclo nos dois grafos.
- Classifica os processos em **em deadlock**, **bloqueado indiretamente**, **em espera** ou **ativo**.
- Resolve deadlocks encerrando processos, com quatro estratégias:
  - manual;
  - menor prioridade;
  - menos recursos alocados;
  - criado mais recentemente.

  Também compara as três estratégias automáticas sem alterar o sistema.
- Oferece oito cenários prontos, que podem ser executados passo a passo, e registra o histórico de eventos e as métricas da busca.

### Documentação técnica

- [Arquitetura](docs/arquitetura.md): camadas, fluxo de uma operação e decisões de projeto.
- [Análise de complexidade](docs/complexidade.md): custo de cada operação, justificativas e comparação com as medições.
- [Benchmarks](docs/benchmarks.md): tempos medidos para entradas de até 64 mil vértices.

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/1-tela-inicial.png"><img src="docs/screenshots/1-tela-inicial.png" alt="Tela inicial do DeadlockGraph" width="100%"></a>
      <p><b>Tela inicial:</b> cenários, cadastro, operações e os dois grafos.</p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/2-deadlock-simples.png"><img src="docs/screenshots/2-deadlock-simples.png" alt="Deadlock simples" width="100%"></a>
      <p><b>Deadlock simples:</b> P1 e P2 esperam um pelo outro; o ciclo aparece em vermelho nos dois grafos.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/3-bloqueio-em-cascata.png"><img src="docs/screenshots/3-bloqueio-em-cascata.png" alt="Bloqueio em cascata" width="100%"></a>
      <p><b>Bloqueio em cascata:</b> P3 e P4 não fazem parte do ciclo, mas dependem dele (distâncias 1 e 2).</p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/4-comparacao-de-estrategias.png"><img src="docs/screenshots/4-comparacao-de-estrategias.png" alt="Comparação de estratégias" width="100%"></a>
      <p><b>Comparação de estratégias:</b> cada estratégia automática escolhe uma vítima diferente.</p>
    </td>
  </tr>
</table>

## Instalação

**Linguagem:** JavaScript (ES Modules)<br>
**Framework:** React 19 + Vite 8 (somente na interface)

Pré-requisitos: [Node.js](https://nodejs.org/) 20.19+ ou 22.12+, e npm.

```bash
git clone https://github.com/eda2-2026/G10_Grafos_EDA2-2026.2.git
cd G10_Grafos_EDA2-2026.2
npm install
```

O núcleo (`src/`) não tem dependências: os testes e os benchmarks rodam só com o Node.

## Uso

| Comando | O que faz |
| -- | -- |
| `npm run dev` | Abre a interface em modo de desenvolvimento (o endereço aparece no terminal, normalmente `http://localhost:5173`). |
| `npm run build` e `npm run preview` | Gera a versão de produção em `ui/dist/` e a serve localmente. |
| `npm test` | Roda os 339 testes automatizados. |
| `npm run bench` | Mede os algoritmos e imprime as tabelas (cerca de 2 minutos). `npm run bench -- --write` também atualiza `docs/benchmarks.md`. |

### Passo a passo na interface

1. Em **Cenário**, escolha *Deadlock simples* e clique em **Carregar**.
2. Clique em **Próximo passo** algumas vezes e acompanhe os grafos. Quando P2 pede R1, o ciclo P1 → R2 → P2 → R1 → P1 fica vermelho, e o painel à direita mostra o deadlock.
3. Em **Resolução**, escolha uma estratégia e clique em **Resolver deadlocks**. A vítima é encerrada, o recurso dela passa ao próximo da fila, e o histórico registra cada evento.
4. Carregue *Bloqueio em cascata* e clique em **Executar tudo** para ver os bloqueados indiretamente, em laranja.
5. Também é possível montar um cenário próprio em **Cadastro** e **Operações**.

## Outros

### Estrutura do projeto

```text
src/
├── structures/   DirectedGraph (lista de adjacência)
├── algorithms/   BFS, DFS, grafo reverso, detecção de ciclos
├── models/       Process e Resource
├── managers/     ResourceManager (posse, pedidos, filas FIFO)
├── deadlock/     grafo de espera, detecção, impacto, resolução
└── simulation/   SimulationEngine, cenários, histórico de eventos
ui/               interface React + Vite com desenho SVG próprio
tests/            testes unitários, de integração e de estresse
bench/            geradores de entradas e benchmarks
docs/             documentação técnica e screenshots
```

### Testes

Os 339 testes rodam com o Node Test Runner:

- **unitários:** um arquivo por módulo de `src/` e da lógica da interface;
- **integração:** o resultado da detecção e da análise de impacto é comparado com um oráculo ingênuo em 200 sistemas aleatórios; também são verificados os invariantes após cada estratégia de resolução;
- **cenários completos:** os 8 cenários são executados passo a passo e conferidos com o oráculo;
- **estresse:** anel com 1 000 processos, 500 deadlocks independentes e uma cascata com 1 000 dependentes.

### Decisões e limitações

- Cada recurso tem **uma única instância**. Recursos com várias instâncias exigiriam outro critério de detecção (algoritmo do banqueiro), fora do escopo.
- Um processo bloqueado não faz novos pedidos até ser atendido.
- A resolução é sempre por **encerramento** de processos: não há preempção nem rollback.
- Para manter os eventos em tempo real, o motor refaz a detecção depois de cada operação. Isso basta para a escala do simulador, que tem dezenas de processos; os custos em escala maior estão em [complexidade.md](docs/complexidade.md).


