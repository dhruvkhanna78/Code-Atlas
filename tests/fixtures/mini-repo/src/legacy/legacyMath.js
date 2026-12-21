const isOdd = require("./isOdd");
function parityLabel(n) {
  return isOdd(n) ? "odd" : "even";
}
module.exports = { parityLabel };
