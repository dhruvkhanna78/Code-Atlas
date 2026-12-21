const { describeNumber } = require("./legacyFormat");
function getLegacySummary(n) {
  return describeNumber(n);
}
module.exports = getLegacySummary;
