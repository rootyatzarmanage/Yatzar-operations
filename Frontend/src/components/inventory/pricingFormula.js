export const adjustmentFormulaLimit = 512;
export const formulaOperators = ["+", "-", "*", "/", "%", "(", ")", ">", ">=", "<", "<=", "=", "!=", "AND", "OR", "NOT"];
const functions = {
  IF: [3, (args, read) => read(args[0]) ? read(args[1]) : read(args[2])],
  MIN: [2, (args, read) => Math.min(...args.map(read))],
  MAX: [2, (args, read) => Math.max(...args.map(read))],
  ROUND: [1, (args, read) => Math.round(read(args[0]))],
  CEIL: [1, (args, read) => Math.ceil(read(args[0]))],
  FLOOR: [1, (args, read) => Math.floor(read(args[0]))],
  ABS: [1, (args, read) => Math.abs(read(args[0]))],
};
export const formulaFunctions = Object.keys(functions);
const operators = {
  OR: [1, (left, right) => left || right() ? 1 : 0],
  AND: [2, (left, right) => left && right() ? 1 : 0],
  "=": [3, (left, right) => Number(left === right())],
  "!=": [3, (left, right) => Number(left !== right())],
  ">": [4, (left, right) => Number(left > right())],
  ">=": [4, (left, right) => Number(left >= right())],
  "<": [4, (left, right) => Number(left < right())],
  "<=": [4, (left, right) => Number(left <= right())],
  "+": [5, (left, right) => left + right()],
  "-": [5, (left, right) => left - right()],
  "*": [6, (left, right) => left * right()],
  "/": [6, (left, right) => left / right()],
  "%": [6, (left, right) => left % right()],
};

export function compileFormula(source, fields) {
  if (!source.trim() || source.length > adjustmentFormulaLimit) throw new Error(`Enter a formula of 1 to ${adjustmentFormulaLimit} characters.`);
  const tokens = [];
  const pattern = /\s+|(?:\d+(?:\.\d*)?|\.\d+)|[A-Za-z_][A-Za-z_0-9]*|>=|<=|!=|[+*/%(),=<>-]/gy;
  while (pattern.lastIndex < source.length) {
    const match = pattern.exec(source);
    if (!match) throw new Error("The formula contains an unsupported character.");
    if (match[0].trim()) tokens.push(match[0].toUpperCase());
  }
  const available = new Set(fields);
  let index = 0;
  const expect = (token) => {
    if (tokens[index++] !== token) throw new Error(`Expected "${token}".`);
  };
  function operand() {
    const token = tokens[index++];
    if (token === "(") {
      const value = expression(0);
      expect(")");
      return value;
    }
    if (["-", "+", "NOT"].includes(token)) {
      const value = token === "NOT" ? expression(3) : operand();
      return (read) => token === "NOT" ? Number(!read(value)) : token === "-" ? -read(value) : read(value);
    }
    if (!token) throw new Error("Complete the formula after the last operator.");
    if (/^[\d.]/.test(token)) return () => Number(token);
    if (Object.hasOwn(functions, token) && tokens[index] === "(") {
      index++;
      const [count, evaluate] = functions[token];
      const args = [expression(0)];
      while (tokens[index] === ",") {
        index++;
        args.push(expression(0));
      }
      expect(")");
      if (args.length !== count) throw new Error(`${token} requires ${count} arguments.`);
      return (read) => evaluate(args, read);
    }
    if (!available.has(token)) throw new Error(`"${token}" is unavailable in this formula.`);
    return (_read, values) => values[token];
  }
  function expression(minimum) {
    let left = operand();
    while (Object.hasOwn(operators, tokens[index]) && operators[tokens[index]][0] >= minimum) {
      const [priority, evaluate] = operators[tokens[index++]];
      const previous = left;
      const right = expression(priority + 1);
      left = (read) => evaluate(read(previous), () => read(right));
    }
    return left;
  }
  const root = expression(0);
  if (index !== tokens.length) throw new Error(`Unexpected "${tokens[index]}".`);
  return (values) => {
    const read = (node) => {
      const value = node(read, values);
      if (!Number.isFinite(value)) throw new Error("The formula returned an invalid number. Check inputs and division by zero.");
      return value;
    };
    return read(root);
  };
}
