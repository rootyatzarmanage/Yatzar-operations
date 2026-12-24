export const adjustmentFormulaLimit: number;
export const formulaOperators: string[];
export const formulaFunctions: string[];
export function compileFormula(source: string, fields: string[]): (values: Record<string, number>) => number;
