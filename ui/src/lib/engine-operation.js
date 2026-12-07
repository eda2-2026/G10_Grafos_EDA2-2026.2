/**
 * Executa um comando da interface e sempre consulta o estado resultante do motor.
 * Uma execução como runAll() pode concluir passos anteriores antes de falhar;
 * portanto, uma falha não significa que o estado ou o histórico permaneceu inalterado.
 * @param {import('../../../src/simulation/simulator.js').SimulationEngine} engine
 * @param {function} operation Recebe o motor e retorna o resultado de uma operação.
 * @param {function} [successMessage] Monta uma mensagem de sucesso a partir do resultado.
 * @returns {{success: boolean, notice: object|null, snapshot: object, history: object[]}}
 */
export function runEngineOperation(engine, operation, successMessage) {
  let success = false;
  let notice;

  try {
    const result = operation(engine);
    notice = successMessage ? { kind: 'ok', text: successMessage(result) } : null;
    success = true;
  } catch (error) {
    notice = { kind: 'error', text: `Operação inválida: ${error.message}` };
  }

  return {
    success,
    notice,
    snapshot: engine.getSnapshot(),
    history: engine.getHistory(),
  };
}
