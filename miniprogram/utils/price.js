// 与 products.price_cents（INT UNSIGNED）保持一致
const PRICE_CENTS_MAX = 4294967295;

// 把「元」输入转成整数「分」，全程不使用浮点数。
// 做法是按字符串拆出整数位和小数位，再拼成整数分：
//   "18.50" -> 18 * 100 + 50 = 1850
//   "18.5"  -> 18 * 100 + 50 = 1850
//   "18"    -> 18 * 100 + 0  = 1800
function yuanInputToCents(input) {
  const text = String(input === null || input === undefined ? '' : input).trim();

  // 只接受「若干位数字」或「若干位数字 + 小数点 + 1~2 位数字」
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return null;
  }

  const parts = text.split('.');
  const yuanPart = parts[0];

  let fenPart = parts[1] || '';
  if (fenPart.length === 0) {
    fenPart = '00';
  } else if (fenPart.length === 1) {
    fenPart = fenPart + '0';
  }

  const cents = Number(yuanPart) * 100 + Number(fenPart);

  if (!Number.isSafeInteger(cents)) {
    return null;
  }

  return cents;
}

module.exports=yuanInputToCents
