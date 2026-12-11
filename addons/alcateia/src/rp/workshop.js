import { GameError, integer } from '../game/validation.js';
import { ensureRP } from './state.js';
import { getRPItem } from './shop.js';
import { getJob } from './jobs.js';

export const RECIPES = [
  { id: 'lampiao', materials: { prisma: 1, resina: 1 }, energy: 5, careers: ['Tecnologia', 'Construção'] },
  { id: 'tala', materials: { fibra: 1, curativo: 1 }, energy: 4, careers: ['Saúde', 'Rural'] },
  { id: 'racampo', materials: { fruta: 2, fibra: 1 }, energy: 4, careers: ['Serviços', 'Rural'] },
  // Ecossistema integrado: materiais da Floresta Viva viram itens de batalha da Alcateia.
  { id: 'couraca', materials: { couro: 2, fibra: 1 }, energy: 6, careers: ['Construção', 'Rural'] },
  { id: 'garras', materials: { couro: 1, prisma: 1 }, energy: 6, careers: ['Segurança', 'Tecnologia'] },
  { id: 'unguento', materials: { resina: 2, fibra: 2 }, energy: 5, careers: ['Saúde', 'Rural'] },
  { id: 'totem', materials: { galhada: 1, resina: 2, prisma: 1 }, energy: 8, careers: ['Artes', 'Política'] },
];
function cost(recipe, rp) {
  return rp.jobId && recipe.careers.includes(getJob(rp.jobId).category) ? recipe.energy - 2 : recipe.energy;
}
function materials(recipe) {
  return Object.entries(recipe.materials).map(([id, qty]) => qty + '× ' + id).join(' + ');
}
export function workshop(player, args, now) {
  const rp = ensureRP(player, now);
  const view = lines => ({ type: 'field-report', title: 'OFICINA DO FAROL', lines });
  if (!args.length || (args.length === 1 && args[0] === 'receitas')) {
    return view([...RECIPES.map(recipe => `${recipe.id} • ${materials(recipe)} • ${cost(recipe, rp)} energia\n${getRPItem(recipe.id).description}`),
      'Insumos: prisma, resina e fibra em !rploja oficina; couro (!cacar), galhada (!avistar) e todos os outros também vêm da Floresta Viva ou do !mercado.',
      'Use !oficina fabricar ID. Profissões afins gastam 2 de energia a menos. Itens de batalha: !usar ID.']);
  }
  const recipe = RECIPES.find(entry => entry.id === args[1]);
  if (args.length !== 2 || args[0] !== 'fabricar' || !recipe) throw new GameError('Use !oficina receitas ou !oficina fabricar ID.');
  if (rp.jailedUntil > now) throw new GameError('Aguarde o fim da prisão RP para usar a oficina.');
  const energy = cost(recipe, rp);
  if (rp.energy < energy) throw new GameError('Falta energia para fabricar. Consulte !rp perfil.');
  for (const [id, needed] of Object.entries(recipe.materials)) {
    if ((rp.inventory[id] || 0) < needed) throw new GameError('Faltam ingredientes. Receita: ' + materials(recipe));
  }
  const next = integer((rp.inventory[recipe.id] || 0) + 1, { max: 999, label: 'Estoque' });
  for (const [id, count] of Object.entries(recipe.materials)) {
    rp.inventory[id] -= count;
    if (!rp.inventory[id]) delete rp.inventory[id];
  }
  rp.energy -= energy;
  rp.inventory[recipe.id] = next;
  rp.updatedAt = player.updatedAt = now;
  // "crafted" alimenta a missão semanal da oficina (registrada na mesma transação, pelo serviço do jogo).
  return { ...view([`Você fabricou ${getRPItem(recipe.id).name}. Estoque: ${next}. Energia gasta: ${energy}.`, getRPItem(recipe.id).description]), crafted: recipe.id };
}
