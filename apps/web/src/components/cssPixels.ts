// oxlint-disable-next-line unicorn/prefer-number-coercion -- a CSS length ends in "px", and Number() reads it as NaN
export const cssPixels = (length: string) => Number.parseFloat(length);
