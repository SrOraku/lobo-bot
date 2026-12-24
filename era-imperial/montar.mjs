// Junta fonte/*.js e a tela num único www/index.html, sem dependências.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.dirname(fileURLToPath(import.meta.url));
const fonte = path.join(raiz, 'fonte');
const ler = (nome) => fs.readFileSync(path.join(fonte, nome), 'utf8');
const nomes = fs.readdirSync(fonte).filter((n) => /^[dsvgu]\d_.*\.js$/.test(n));
// Dados, simulação, retratos e desenho vão juntos: os trabalhadores leem este mesmo texto.
const motor = ['d', 's', 'v', 'g'].flatMap((p) => nomes.filter((n) => n[0] === p).sort()).map(ler).join('\n');
const tela = nomes.filter((n) => n[0] === 'u').sort().map(ler).join('\n');
const html = ler('jogo.html').replace('/*MOTOR*/', () => motor).replace('/*TELA*/', () => tela);
fs.mkdirSync(path.join(raiz, 'www'), { recursive: true });
fs.writeFileSync(path.join(raiz, 'www', 'index.html'), html);
console.log(`www/index.html: ${(html.length / 1024).toFixed(0)} KB`);
