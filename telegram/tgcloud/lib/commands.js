/**
 * Slash commands.
 * @module commands
 */
import { MODELS } from './config.js';
import { clearChat, getModel, setModel, spentToday } from './history.js';

const HELP = `I am a Stoic mentor drawing on Meditations. Just write to me.

/clear - forget our conversation
/models - list models
/model <number or name> - switch model
/help - show this`;

/**
 * The numbered model list, marking the chosen and spent ones.
 *
 * @param {number} chatId - Telegram chat ID.
 * @returns {Promise<string>} The list.
 */
async function listModels(chatId) {
  const current = (await getModel(chatId)) ?? MODELS[0];
  const spent = await spentToday();
  return MODELS.map((m, i) => `${m === current ? '→' : '  '} ${i + 1}. ${m}${spent.includes(m) ? ' (quota spent today)' : ''}`).join('\n');
}

/**
 * Switch the chat's model.
 *
 * @param {number} chatId - Telegram chat ID.
 * @param {string} [pick] - Position in the list (from 1) or exact name.
 * @returns {Promise<string>} Confirmation or explanation.
 */
async function switchModel(chatId, pick) {
  const model = /^\d+$/.test(pick ?? '') ? MODELS[Number(pick) - 1] : MODELS.find((m) => m === pick?.toLowerCase());
  if (!model) return `Choose a model by number or name:\n${await listModels(chatId)}`;
  await setModel(chatId, model);
  return `Model switched to ${model}.`;
}

/**
 * Run a command. Unknown ones get the help text.
 *
 * @param {number} chatId - Telegram chat ID.
 * @param {string} text - Message starting with "/".
 * @returns {Promise<string>} Reply to send.
 */
export async function runCommand(chatId, text) {
  const [head, argument] = text.trim().split(/\s+/);
  const command = head.split('@')[0].toLowerCase();
  if (command === '/clear') {
    await clearChat(chatId);
    return 'Conversation memory cleared.';
  }
  if (command === '/models') return listModels(chatId);
  if (command === '/model') return switchModel(chatId, argument);
  return HELP;
}
