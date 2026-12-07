import { useMemo, useState } from 'react';
import { describeOperation, scenarioLabel } from '../lib/labels.js';

export default function ScenarioBar({ engine, scenario, run }) {
  const scenarios = useMemo(() => engine.listScenarios(), [engine]);
  const [selected, setSelected] = useState(scenarios[0]?.id ?? '');
  const chosen = scenarios.find(({ id }) => id === selected);
  const loaded = scenario !== null;
  const finished = loaded && scenario.completed;

  return (
    <div className="scenario-bar">
      <div className="scenario-pick">
        <label htmlFor="scenario">Cenário</label>
        <select id="scenario" value={selected} onChange={(event) => setSelected(event.target.value)}>
          {scenarios.map((item) => (
            <option key={item.id} value={item.id}>{scenarioLabel(item).name}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => run((e) => e.loadScenario(selected), () => `Cenário "${scenarioLabel(chosen).name}" carregado.`)}
        >
          Carregar
        </button>
      </div>

      <div className="scenario-run">
        <button
          type="button"
          className="primary"
          disabled={!loaded || finished}
          onClick={() => run((e) => e.step(), (result) => describeOperation(result.operation))}
        >
          Próximo passo
        </button>
        <button type="button" disabled={!loaded || finished} onClick={() => run((e) => e.runAll())}>
          Executar tudo
        </button>
        <button type="button" disabled={!loaded} onClick={() => run((e) => e.restartScenario())}>
          Reiniciar
        </button>
        <button type="button" onClick={() => run((e) => e.reset(), () => 'Simulação limpa.')}>
          Limpar
        </button>
      </div>

      <p className="scenario-status" aria-live="polite">
        {loaded ? (
          <>
            <strong>{scenarioLabel(scenario).name}</strong>
            {' '}
            <span>
              passo {scenario.currentStep} de {scenario.totalSteps}
              {finished ? ', concluído' : ''}
            </span>
            <progress value={scenario.currentStep} max={scenario.totalSteps} />
            <span className="scenario-description">{scenarioLabel(scenario).description}</span>
          </>
        ) : (
          <span>Nenhum cenário carregado. Escolha um cenário ou monte o seu ao lado.</span>
        )}
      </p>
    </div>
  );
}
