// Lists the Gemini models your key can call that support generateContent.
import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

if (!config.geminiApiKey) {
  console.error('GEMINI_API_KEY is missing in backend/.env');
  process.exit(1);
}
const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
const rows = [];
for await (const m of await ai.models.list()) {
  if (!(m.supportedActions || []).includes('generateContent')) continue;
  rows.push(m.name.replace(/^models\//, ''));
}
const flash = rows.filter((n) => n.includes('flash') && !/image|tts|audio|live|embedding/i.test(n));
console.log('Flash text models available to your key:\n  ' + (flash.join('\n  ') || '(none)'));
console.log('\nPick the newest stable one (no "preview"/"exp" if possible) and set GEMINI_MODEL in backend/.env');
