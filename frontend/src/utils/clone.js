export const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
