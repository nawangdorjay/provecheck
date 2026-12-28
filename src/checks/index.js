import * as command from './command.js';
import * as file from './file.js';
import * as text from './text.js';
import * as data from './data.js';
import * as image from './image.js';
import * as video from './video.js';
import * as pdf from './pdf.js';

const MODULES = { command, file, text, data, image, video, pdf };

export function getCheckModule(type) {
  const mod = MODULES[type];
  if (!mod) throw new Error(`unknown check type "${type}"`);
  return mod;
}

export const CHECK_TYPES = Object.keys(MODULES);
