'use strict';
// macOS: VMP-Signatur VOR der Code-Signatur.
const vmpSign = require('./vmp-sign');

async function afterPack(context) {
  if (context.electronPlatformName === 'darwin') vmpSign(context.appOutDir);
}
module.exports = afterPack;
module.exports.default = afterPack;
