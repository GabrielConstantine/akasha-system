'use strict';

const ANSI_COLORS = { reset: '\x1b[0m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', blue: '\x1b[34m', magenta: '\x1b[35m', cyan: '\x1b[36m' };
const colorEnabled = process.stdout.isTTY && !process.env.NO_COLOR;

const paint = (color, text) => (colorEnabled ? `${ANSI_COLORS[color]}${text}${ANSI_COLORS.reset}` : text);
const currentTime = () => new Date().toLocaleTimeString('pt-BR', { hour12: false });

function writeLog(tag, color, message) {
  console.log(`${paint('dim', currentTime())} ${paint(color, tag.padEnd(8))} ${message}`);
}

module.exports = {
  info: (message) => writeLog('INFO', 'cyan', message),
  ok: (message) => writeLog('OK', 'green', message),
  warn: (message) => writeLog('AVISO', 'yellow', message),
  error: (message) => writeLog('ERRO', 'red', message),
  http: (message) => writeLog('HTTP', 'dim', message),
  user: (message) => writeLog('USUARIO', 'blue', message),
  score: (gameName, message) => writeLog(gameName.toUpperCase(), 'magenta', message),
  paint,
};
