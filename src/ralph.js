'use strict';
const END_REASONS = ['time', 'lives'];
const MAX_CLICKS_PER_SECOND = 10;

// O teto de cliques por segundo barra pontuações forjadas.
function validateStats(stats) {
  const isIntegerBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  if (!isIntegerBetween(stats.hits, 0, 500)) return 'Acertos inválidos.';
  if (!isIntegerBetween(stats.mistakes, 0, 500)) return 'Erros inválidos.';
  if (!isIntegerBetween(stats.felix, 0, 500)) return 'Valor inválido.';
  if (!isIntegerBetween(stats.seconds, 1, 90)) return 'Tempo inválido.';
  if (!isIntegerBetween(stats.bestStreak, 0, 500)) return 'Sequência inválida.';
  if (!END_REASONS.includes(stats.endReason)) return 'Motivo de fim inválido.';
  if (stats.hits + stats.mistakes + stats.felix > stats.seconds * MAX_CLICKS_PER_SECOND) return 'Cliques acima do possível.';
  return null;
}

function calculateResult(stats) {
  const clicks = stats.hits + stats.mistakes + stats.felix;
  return {
    ...stats,
    clicks,
    points: stats.hits,
    accuracy: clicks ? Math.round((stats.hits / clicks) * 100) : 0,
  };
}

module.exports = { validateStats, calculateResult };
