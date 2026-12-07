'use strict';

// Friendly, expected failures of the entertainment system. `code` always starts with FUN_.
class FunError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'FunError';
    this.code = code;
    Object.assign(this, extra);
  }
}
const fail = (code, message, extra) => { throw new FunError(code, message, extra); };
const isFun = error => error instanceof FunError || /^FUN_/.test(error?.code || '');

module.exports = { FunError, fail, isFun };
