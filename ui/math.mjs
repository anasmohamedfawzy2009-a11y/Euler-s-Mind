const invalid = () => { throw new Error("Enter a number, fraction, or short arithmetic expression, such as −3/2."); };
const abs = n => n < 0n ? -n : n;
function fraction(n, d = 1n) {
  if (!d) invalid();
  let a = abs(n), b = abs(d);
  while (b) [a, b] = [b, a % b];
  const g = d < 0n ? -a : a;
  n /= g; d /= g;
  if (abs(n).toString(2).length > 256 || d.toString(2).length > 256) invalid();
  return [n, d];
}
export function value(input) {
  if (typeof input !== "string" || input.length > 96) invalid();
  const source = input.trim().replace(/^[A-Za-z]\s*=\s*/, "").replaceAll("−", "-").replaceAll("×", "*")
    .replaceAll("÷", "/").replaceAll("^", "**").replace(/\\d?frac\{(-?\d+)\}\{(-?\d+)\}/g, "($1/$2)");
  const tokens = source.match(/\d+\.?\d*|\.\d+|\*\*|[()+*/-]|\S/g) || [];
  let i = 0, operations = 0;
  function count() { if (++operations > 40) invalid(); }
  function atom() {
    if (tokens[i] === "(") {
      i++;
      const v = add();
      if (tokens[i++] !== ")") invalid();
      return v;
    }
    const literal = tokens[i++];
    if (!literal || literal.length > 16 || !/^(?:\d+\.?\d*|\.\d+)$/.test(literal)) invalid();
    count();
    const decimals = (literal.split(".")[1] || "").length;
    return fraction(BigInt(literal.replace(".", "")), 10n ** BigInt(decimals));
  }
  function unary() {
    if (["+", "-"].includes(tokens[i])) {
      count();
      const sign = tokens[i++], [n, d] = unary();
      return [sign === "-" ? -n : n, d];
    }
    const [n,d] = atom();
    if (tokens[i] !== "**") return [n,d];
    count(); i++;
    const [exp, den] = unary();
    if (den !== 1n || abs(exp) > 8n || (!n && exp <= 0n)) invalid();
    return exp < 0n ? fraction(d ** -exp, n ** -exp) : fraction(n ** exp, d ** exp);
  }
  function multiply() {
    let v = unary();
    while (["*", "/"].includes(tokens[i])) {
      count();
      const op = tokens[i++], [n, d] = unary();
      v = op === "*" ? fraction(v[0]*n, v[1]*d) : fraction(v[0]*d, v[1]*n);
    }
    return v;
  }
  function add() {
    let v = multiply();
    while (["+", "-"].includes(tokens[i])) {
      count();
      const op = tokens[i++], [n,d] = multiply();
      v = fraction(v[0]*d + (op === "+" ? n : -n)*v[1], v[1]*d);
    }
    return v;
  }
  const result = add();
  if (i !== tokens.length) invalid();
  return result.join("/");
}
export function grade(question, answer) {
  const actual = value(answer);
  const correct = [question.answer,...question.accepted].some(reference => value(reference) === actual);
  return {correct};
}
