'use strict';
const $ = (id) => document.getElementById(id);
const toPercent = (fraction) => `${Math.round(fraction * 100)}%`;
const formatSigned = (number) => (number >= 0 ? `+${number}` : String(number));

const ATTRIBUTE_LABELS = {
  strength: 'Força', dexterity: 'Destreza', constitution: 'Constituição',
  intelligence: 'Inteligência', wisdom: 'Sabedoria', charisma: 'Carisma',
};
const ATTRIBUTE_ABBREVIATIONS = { strength: 'FOR', dexterity: 'DES', constitution: 'CON', intelligence: 'INT', wisdom: 'SAB', charisma: 'CAR' };
const SKILL_KIND_LABELS = { physical: 'Física', magical: 'Mágica' };

function renderSheet(sheet) {
  $('sheet-name').textContent = sheet.heroName;
  $('sheet-subtitle').textContent = `${sheet.className} · ${sheet.age} anos`;
  $('sheet-hero-rank').textContent = sheet.heroRank;
  $('sheet-match-rank').textContent = sheet.matchRank;
  $('sheet-xp').textContent = sheet.xp;
  $('sheet-win-rate').textContent = `${sheet.winRate}%`;
  $('sheet-health').textContent = sheet.maxHealth;
  $('sheet-initiative').textContent = formatSigned(sheet.initiativeBonus);
  $('sheet-wins').textContent = sheet.rankedWins;
  $('sheet-losses').textContent = sheet.rankedLosses;

  $('sheet-progress-bar').querySelector('i').style.width = `${sheet.progress.percent}%`;
  $('sheet-progress-bar').setAttribute('aria-valuenow', sheet.progress.percent);
  $('sheet-progress-text').textContent = sheet.progress.nextRank
    ? `Faltam ${sheet.progress.xpMissing} XP para ${sheet.progress.nextRank}.` : 'Você alcançou o rank máximo.';

  $('sheet-attributes').innerHTML = Object.entries(sheet.attributes).map(([name, { score, modifier }]) =>
    `<div><small>${ATTRIBUTE_LABELS[name]}</small><b>${score}</b><span>${formatSigned(modifier)}</span></div>`).join('');

  $('sheet-skills').innerHTML = sheet.skills.map((skill) =>
    `<li><span>${skill.name} <small>${SKILL_KIND_LABELS[skill.kind]} · ${ATTRIBUTE_ABBREVIATIONS[skill.attribute]} ${formatSigned(skill.modifier)}</small></span>
      <span>Dano ${skill.damage} · acerto ${toPercent(skill.hitChance)}</span>
      <div class="bar"><i style="width:${skill.hitChance * 100}%"></i></div></li>`).join('');

  $('match-history').innerHTML = sheet.history.length
    ? sheet.history.map((match) => `<li class="${match.isVictory ? 'victory' : 'defeat'}"><span>#${match.number} ${match.skillName}</span><span>${match.isVictory ? `Vitória · ${match.damageDealt} dano` : 'Derrota'}</span></li>`).join('')
    : '<li><span>Nenhuma partida ainda.</span></li>';
}

function renderMatchResult(outcome) {
  const { match, sheet } = outcome;
  const box = $('match-result');
  box.className = `rpg-result ${match.isVictory ? 'victory' : 'defeat'}`;
  box.innerHTML = `<strong>${match.isVictory ? 'Vitória!' : 'Derrota'}</strong>
    <span>${sheet.heroName} usou <b>${match.skillName}</b></span>
    <span>d20 (${match.attackRoll}) ${formatSigned(match.modifier)} ${ATTRIBUTE_ABBREVIATIONS[match.attribute]} = ${match.attackTotal} contra CD ${match.difficultyClass}</span>
    <span>${match.isVictory ? `Dano causado: ${match.damageDealt}` : 'Nenhum dano causado'} · Iniciativa: ${match.initiative}</span>
    ${outcome.rankedUp ? `<span class="rank-up">Subiu de rank: ${outcome.previousHeroRank} para ${sheet.heroRank}</span>` : ''}`;
}

(async () => {
  const { user } = await Akasha.initPage();
  const { sheet } = await Akasha.api('/api/rpg/sheet');
  renderSheet(sheet);

  const playButton = $('btn-ranked');
  playButton.addEventListener('click', async () => {
    playButton.disabled = true;
    try {
      const outcome = await Akasha.api('/api/rpg/ranked-match', { method: 'POST' });
      const { match } = outcome;
      console.log(`%c[AKASHA · RPG]%c ${user.heroName} ${match.isVictory ? 'venceu' : 'perdeu'} com ${match.skillName} | d20=${match.attackTotal} vs CD ${match.difficultyClass} | xp=${outcome.sheet.xp} | rank=${outcome.sheet.heroRank}`,
        'background:#d6a84f;color:#231a05;font-weight:bold;padding:2px 6px;border-radius:3px', 'color:inherit');
      renderMatchResult(outcome);
      renderSheet(outcome.sheet);
    } finally { playButton.disabled = false; }
  });

  $('btn-reset').addEventListener('click', async () => {
    if (!confirm('Reiniciar vitórias, derrotas e histórico? Seus atributos serão rolados de novo (4d6).')) return;
    const { sheet: freshSheet } = await Akasha.api('/api/rpg/reset', { method: 'POST' });
    $('match-result').className = 'rpg-result';
    $('match-result').innerHTML = '<span>Ficha reiniciada com novos atributos.</span>';
    renderSheet(freshSheet);
  });
})();
