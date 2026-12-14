'use strict';
// Rede segura do ecossistema (seção 17). Todo acesso a fonte pública passa por aqui:
//  • só HTTPS, só para domínios que o chamador liste (nada de URL livre vinda de mensagem);
//  • recusa endereços internos (loopback, rede privada, link-local, nuvem) mesmo que o nome aponte para eles, também a cada redirecionamento;
//  • tempo limite, tamanho máximo da resposta, nova tentativa só para falha de rede/5xx e disjuntor por domínio.
// Limite conhecido: o nome é resolvido para validar e de novo pelo fetch; como os domínios são de uma lista fixa e públicos, o risco de DNS rebinding é baixo, mas não é zero.
const dns = require('node:dns').promises;
const net = require('node:net');

class NetError extends Error {
  constructor(code, message) { super(message); this.name = 'NetError'; this.code = code; }
}

function isPrivateAddress(address) {
  const ip = String(address || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (net.isIPv6(ip)) {
    const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return ip === '::' || ip === '::1' || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip) || /^ff/.test(ip);
  }
  return true; // não é um IP válido: trata como inseguro
}

const hostAllowed = (host, allow) => allow.some(rule => host === rule || (rule.startsWith('.') && host.endsWith(rule)));

function createBreaker({ threshold = 4, cooldownMs = 60_000, now = Date.now } = {}) {
  const state = new Map();
  return {
    async run(key, task) {
      const s = state.get(key) || { fails: 0, openedAt: 0 };
      if (s.fails >= threshold && now() - s.openedAt < cooldownMs)
        throw new NetError('CIRCUIT_OPEN', 'Essa fonte está instável agora; tentei demais e pausei por um minuto. Tente de novo daqui a pouco.');
      try { const value = await task(); state.set(key, { fails: 0, openedAt: 0 }); return value; }
      catch (error) {
        if (error?.countsAsFailure !== false) state.set(key, { fails: s.fails + 1, openedAt: now() });
        throw error;
      }
    },
    snapshot: () => Object.fromEntries([...state].map(([key, s]) => [key, { fails: s.fails, open: s.fails >= threshold && now() - s.openedAt < cooldownMs }])),
  };
}

function createSafeFetch({ fetch = (...a) => globalThis.fetch(...a), lookup = host => dns.lookup(host, { all: true }), timeoutMs = 8000, maxBytes = 512 * 1024,
  retries = 1, maxRedirects = 2, breaker = createBreaker(), sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  async function checkUrl(raw, allow) {
    let url; try { url = new URL(raw); } catch { throw new NetError('URL_INVALIDA', 'Endereço inválido.'); }
    if (url.protocol !== 'https:') throw new NetError('SO_HTTPS', 'Só aceito endereços https.');
    if (url.username || url.password) throw new NetError('URL_INVALIDA', 'Endereço com usuário e senha não é aceito.');
    if (!allow?.length || !hostAllowed(url.hostname, allow)) throw new NetError('HOST_NAO_PERMITIDO', 'Esse domínio não está na lista de fontes permitidas.');
    const addresses = net.isIP(url.hostname) ? [{ address: url.hostname }] : await lookup(url.hostname);
    if (!addresses.length || addresses.some(entry => isPrivateAddress(entry.address))) throw new NetError('ENDERECO_INTERNO', 'Esse endereço aponta para a rede interna e foi recusado.');
    return url;
  }
  async function readBody(res) {
    const declared = Number(res.headers?.get?.('content-length'));
    if (declared > maxBytes) throw Object.assign(new NetError('MUITO_GRANDE', 'A resposta da fonte é grande demais.'), { countsAsFailure: false });
    if (!res.body?.getReader) {
      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length > maxBytes) throw Object.assign(new NetError('MUITO_GRANDE', 'A resposta da fonte é grande demais.'), { countsAsFailure: false });
      return buffer;
    }
    const reader = res.body.getReader(), chunks = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) { await reader.cancel().catch(() => {}); throw Object.assign(new NetError('MUITO_GRANDE', 'A resposta da fonte é grande demais.'), { countsAsFailure: false }); }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
  async function once(raw, { allow, headers }) {
    let url = raw;
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const checked = await checkUrl(url, allow);
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs);
      let res;
      try { res = await fetch(checked.href, { method: 'GET', headers: { accept: 'application/json, text/plain;q=0.8', 'user-agent': 'LoboBot/1.0 (+https://github.com/SrOraku/lobo-bot)', ...headers }, redirect: 'manual', signal: controller.signal }); }
      catch (error) { throw new NetError(error?.name === 'AbortError' ? 'TEMPO_ESGOTADO' : 'REDE', error?.name === 'AbortError' ? 'A fonte demorou demais para responder.' : 'Não consegui falar com a fonte agora.'); }
      finally { clearTimeout(timer); }
      if (res.status >= 300 && res.status < 400 && res.headers?.get?.('location')) { url = new URL(res.headers.get('location'), checked).href; continue; }
      if (res.status >= 500) throw new NetError('FONTE_FORA', 'A fonte está fora do ar agora.');
      if (res.status === 429) throw new NetError('LIMITE_DA_FONTE', 'A fonte pediu para esperar um pouco (limite de uso).');
      if (res.status >= 400) throw Object.assign(new NetError(res.status === 404 ? 'NAO_ENCONTRADO' : 'RECUSADO', res.status === 404 ? 'A fonte não encontrou isso.' : `A fonte recusou o pedido (${res.status}).`), { status: res.status, countsAsFailure: false });
      return readBody(res);
    }
    throw new NetError('REDIRECIONAMENTOS', 'A fonte redirecionou demais.');
  }
  return {
    // as: 'json' | 'text' | 'buffer'. Falhas de rede e 5xx tentam de novo (uma vez, por padrão); erros 4xx não.
    async get(url, { allow, headers, as = 'json' } = {}) {
      const key = (() => { try { return new URL(url).hostname; } catch { return 'invalida'; } })();
      const buffer = await breaker.run(key, async () => {
        let last;
        for (let attempt = 0; attempt <= retries; attempt++) {
          try { return await once(url, { allow, headers }); }
          catch (error) {
            last = error;
            if (!['REDE', 'TEMPO_ESGOTADO', 'FONTE_FORA'].includes(error.code) || attempt === retries) break;
            await sleep(250 * 2 ** attempt);
          }
        }
        throw last;
      });
      if (as === 'buffer') return buffer;
      const text = buffer.toString('utf8');
      if (as === 'text') return text;
      try { return JSON.parse(text); } catch { throw new NetError('RESPOSTA_INVALIDA', 'A fonte respondeu algo que não consegui ler.'); }
    },
    breaker,
  };
}

let shared = null;
const sharedFetch = () => shared || (shared = createSafeFetch());

module.exports = { NetError, isPrivateAddress, createBreaker, createSafeFetch, sharedFetch, hostAllowed };
