'use strict';

// `upTo` é o limite superior inclusivo de cada faixa; a ordem da lista define o índice do rank.
const MATCH_RANKS = [
  { name: 'Ferro', upTo: 10 }, { name: 'Bronze', upTo: 20 }, { name: 'Prata', upTo: 50 },
  { name: 'Ouro', upTo: 70 }, { name: 'Platina', upTo: 80 }, { name: 'Diamante', upTo: 90 },
  { name: 'Lendário', upTo: 100 }, { name: 'Imortal', upTo: Infinity },
];

const HERO_RANKS = [
  { name: 'Ferro', upTo: 500 }, { name: 'Bronze', upTo: 1000 }, { name: 'Prata', upTo: 2500 },
  { name: 'Ouro', upTo: 4000 }, { name: 'Platina', upTo: 7000 }, { name: 'Diamante', upTo: 10000 },
  { name: 'Ascendente', upTo: 12000 }, { name: 'Imortal', upTo: 15000 }, { name: 'Radiante', upTo: Infinity },
];

const findRankIndex = (rankTable, value) => rankTable.findIndex((rank) => value <= rank.upTo);

// rankedScore = vitórias - derrotas / 2;  xp = rankedScore * 200 (nunca negativo)
const calculateRankedScore = (wins, losses) => wins - losses / 2;
const calculateXp = (rankedScore) => Math.max(0, rankedScore * 200);

const getMatchRank = (rankedScore) => MATCH_RANKS[findRankIndex(MATCH_RANKS, rankedScore)].name;
const getHeroRankIndex = (xp) => findRankIndex(HERO_RANKS, xp);
const getHeroRank = (xp) => HERO_RANKS[getHeroRankIndex(xp)].name;

function getHeroProgress(xp) {
  const currentIndex = getHeroRankIndex(xp);
  const currentRank = HERO_RANKS[currentIndex];
  const floor = currentIndex === 0 ? 0 : HERO_RANKS[currentIndex - 1].upTo;
  if (currentRank.upTo === Infinity) return { nextRank: null, xpMissing: 0, percent: 100, floor, ceiling: null };

  const percent = Math.max(0, Math.min(100, ((xp - floor) / (currentRank.upTo - floor)) * 100));
  return {
    nextRank: HERO_RANKS[currentIndex + 1].name,
    xpMissing: Math.ceil(currentRank.upTo - xp + 1),
    percent: Math.round(percent),
    floor,
    ceiling: currentRank.upTo,
  };
}

module.exports = { MATCH_RANKS, HERO_RANKS, calculateRankedScore, calculateXp, getMatchRank, getHeroRank, getHeroRankIndex, getHeroProgress };
