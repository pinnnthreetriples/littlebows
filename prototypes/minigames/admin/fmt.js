// Numbers as the owner reads them: Russian decimal comma, one decimal.
/** 0.123 → «12,3%» */
export const pct = (x) => `${(x * 100).toFixed(1).replace(".", ",")}%`;
/** 31.4 → «31,4» */
export const one = (x) => x.toFixed(1).replace(".", ",");
