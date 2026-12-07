'use strict';
// Windows: VMP-Signatur NACH der (optionalen) Code-Signatur.
const vmpSign = require('./vmp-sign');

async function afterSign(context) {
  if (context.electronPlatformName === 'win32') vmpSign(context.appOutDir);
}
module.exports = afterSign;
module.exports.default = afterSign;
