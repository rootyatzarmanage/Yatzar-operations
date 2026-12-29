const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];
function w99(n) {
  return n < 20
    ? ONES[n]
    : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
}
function w999(n) {
  const h = Math.floor(n / 100),
    r = n % 100;
  return (
    (h ? ONES[h] + " Hundred" + (r ? " and " : "") : "") + (r ? w99(r) : "")
  );
}
function wordsIndian(n) {
  n = Math.floor(n);
  if (!n) return "Zero";
  const parts = [];
  const cr = Math.floor(n / 1e7);
  n %= 1e7;
  const lk = Math.floor(n / 1e5);
  n %= 1e5;
  const th = Math.floor(n / 1000);
  n %= 1000;
  if (cr) parts.push(wordsIndian(cr) + " Crore");
  if (lk) parts.push(w99(lk) + " Lakh");
  if (th) parts.push(w99(th) + " Thousand");
  if (n) parts.push(w999(n));
  return parts.join(" ");
}
function wordsIntl(n) {
  n = Math.floor(n);
  if (!n) return "Zero";
  const sc = ["", "Thousand", "Million", "Billion"];
  const parts = [];
  let i = 0;
  while (n > 0) {
    const c = n % 1000;
    if (c) parts.unshift(w999(c) + (sc[i] ? " " + sc[i] : ""));
    n = Math.floor(n / 1000);
    i++;
  }
  return parts.join(" ");
}
export function amountWords(x, code) {
  x = Math.round((Number(x) || 0) * 100) / 100;
  const whole = Math.floor(x),
    frac = Math.round((x - whole) * 100);
  if (code === "INR")
    return (
      "Rupees " +
      wordsIndian(whole) +
      (frac ? " and " + w99(frac) + " Paise" : "") +
      " only"
    );
  const names = {
    USD: ["US Dollars", "Cents"],
    EUR: ["Euros", "Cents"],
    GBP: ["Pounds Sterling", "Pence"],
    AED: ["UAE Dirhams", "Fils"],
    SAR: ["Saudi Riyals", "Halalas"],
    QAR: ["Qatari Riyals", "Dirhams"],
    SGD: ["Singapore Dollars", "Cents"],
    AUD: ["Australian Dollars", "Cents"],
    NZD: ["New Zealand Dollars", "Cents"],
    CAD: ["Canadian Dollars", "Cents"],
    JPY: ["Japanese Yen", ""],
    MYR: ["Malaysian Ringgit", "Sen"],
  }[code] || [code, "Cents"];
  return (
    names[0] +
    " " +
    wordsIntl(whole) +
    (frac && names[1] ? " and " + w99(frac) + " " + names[1] : "") +
    " only"
  );
}

export function rupeesInWords(value) {
  const totalPaise = Math.round(Math.abs(value) * 100);
  const whole = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;
  const sign = value < 0 && totalPaise > 0 ? "Minus " : "";
  return (
    sign + wordsIndian(whole) + " Rupees" +
    (paise ? " and " + w99(paise) + " Paise" : "") + " Only"
  );
}
