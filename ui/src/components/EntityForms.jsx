import { useState } from 'react';
import { nextFreeId } from '../lib/view-model.js';

export default function EntityForms({ snapshot, run }) {
  const usedIds = [...snapshot.processes, ...snapshot.resources].map(({ id }) => id);
  const suggestedProcess = nextFreeId('P', usedIds);
  const suggestedResource = nextFreeId('R', usedIds);
  const [process, setProcess] = useState({ id: '', name: '', priority: 5 });
  const [resource, setResource] = useState({ id: '', name: '', type: '' });

  function createProcess(event) {
    event.preventDefault();
    const id = process.id || suggestedProcess;
    const ok = run(
      (engine) => engine.createProcess({
        id, name: process.name || `Processo ${id}`, priority: Number(process.priority),
      }),
      (result) => `Processo ${result.id} criado.`,
    );
    if (ok) {
      setProcess({ id: '', name: '', priority: 5 });
    }
  }

  function createResource(event) {
    event.preventDefault();
    const id = resource.id || suggestedResource;
    const options = { id, name: resource.name || `Recurso ${id}` };
    if (resource.type) {
      options.type = resource.type;
    }
    const ok = run((engine) => engine.createResource(options), (result) => `Recurso ${result.id} criado.`);
    if (ok) {
      setResource({ id: '', name: '', type: '' });
    }
  }

  return (
    <section className="panel">
      <h2>Cadastro</h2>
      <form className="form" onSubmit={createProcess}>
        <h3>Novo processo</h3>
        <div className="field-row">
          <label>
            Identificador
            <input
              value={process.id}
              placeholder={suggestedProcess}
              onChange={(event) => setProcess({ ...process, id: event.target.value })}
            />
          </label>
          <label>
            Prioridade
            <input
              type="number"
              min="1"
              max="10"
              value={process.priority}
              onChange={(event) => setProcess({ ...process, priority: event.target.value })}
            />
          </label>
        </div>
        <label>
          Nome
          <input
            value={process.name}
            placeholder="Ex.: Editor de texto"
            onChange={(event) => setProcess({ ...process, name: event.target.value })}
          />
        </label>
        <button type="submit">Criar processo</button>
      </form>

      <form className="form" onSubmit={createResource}>
        <h3>Novo recurso</h3>
        <div className="field-row">
          <label>
            Identificador
            <input
              value={resource.id}
              placeholder={suggestedResource}
              onChange={(event) => setResource({ ...resource, id: event.target.value })}
            />
          </label>
          <label>
            Tipo
            <input
              value={resource.type}
              placeholder="generic"
              onChange={(event) => setResource({ ...resource, type: event.target.value })}
            />
          </label>
        </div>
        <label>
          Nome
          <input
            value={resource.name}
            placeholder="Ex.: Impressora"
            onChange={(event) => setResource({ ...resource, name: event.target.value })}
          />
        </label>
        <button type="submit">Criar recurso</button>
      </form>
    </section>
  );
}
