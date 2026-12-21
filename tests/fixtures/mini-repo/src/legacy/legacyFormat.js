const { parityLabel } = require("./legacyMath");
function describeNumber(n) {
  return n + " is " + parityLabel(n);
}
module.exports = { describeNumber };
