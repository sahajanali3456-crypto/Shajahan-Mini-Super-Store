// Genuine GS1 EAN-13 95-module encoder with exact L/G/R parity tables and modulo-10 check digit

const L_CODES: Record<string, string> = {
  '0': '0001101',
  '1': '0011001',
  '2': '0010011',
  '3': '0111101',
  '4': '0100011',
  '5': '0110001',
  '6': '0101111',
  '7': '0111011',
  '8': '0110111',
  '9': '0001011',
};

const G_CODES: Record<string, string> = {
  '0': '0100111',
  '1': '0110011',
  '2': '0011011',
  '3': '0100001',
  '4': '0011101',
  '5': '0111001',
  '6': '0000101',
  '7': '0010001',
  '8': '0001001',
  '9': '0010111',
};

const R_CODES: Record<string, string> = {
  '0': '1110010',
  '1': '1100110',
  '2': '1101100',
  '3': '1000010',
  '4': '1011100',
  '5': '1001110',
  '6': '1010000',
  '7': '1000100',
  '8': '1001000',
  '9': '1110100',
};

// First digit determines parity pattern for digits 2..7 (indices 1..6)
const FIRST_DIGIT_PARITY: Record<string, string> = {
  '0': 'LLLLLL',
  '1': 'LLGLGG',
  '2': 'LLGGLG',
  '3': 'LLGGGL',
  '4': 'LGLLGG',
  '5': 'LGGLLG',
  '6': 'LGGGLL',
  '7': 'LGLGLG',
  '8': 'LGLGGL',
  '9': 'LGGLGL',
};

/**
 * Computes GS1 modulo-10 check digit for a 12-digit numeric string.
 */
export function calculateEan13CheckDigit(first12: string): string {
  const clean = first12.replace(/\D/g, '');
  if (clean.length !== 12) {
    throw new Error(`EAN-13 check digit requires exactly 12 digits, got ${clean.length}`);
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(clean[i]);
    // 1-indexed odd positions (i = 0,2,4,...) weight 1; even positions (i = 1,3,5,...) weight 3
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return String(check);
}

/**
 * Validates whether a string is a valid 13-digit EAN-13 barcode with correct check digit.
 */
export function isValidEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  const expected = calculateEan13CheckDigit(code.slice(0, 12));
  return code[12] === expected;
}

/**
 * Normalizes a 12-digit or 13-digit input into a valid 13-digit EAN-13 code, or null if invalid.
 */
export function normalizeToEan13(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 12) {
    return digits + calculateEan13CheckDigit(digits);
  }
  if (digits.length === 13 && isValidEan13(digits)) {
    return digits;
  }
  return null;
}

/**
 * Generates a valid 13-digit Indian GS1 (prefix 890) EAN-13 barcode.
 */
export function generateIndianEan13(seedNumber?: number): string {
  const prefix = '890';
  let body = '';
  if (typeof seedNumber === 'number') {
    body = String(Math.abs(Math.floor(seedNumber)) % 1000000000).padStart(9, '0');
  } else {
    for (let i = 0; i < 9; i++) {
      body += Math.floor(Math.random() * 10);
    }
  }
  const first12 = prefix + body;
  return first12 + calculateEan13CheckDigit(first12);
}

export interface Ean13EncodingResult {
  code: string;
  modules: string; // Exactly 95 bits ('1' = black bar, '0' = white space)
  valid: boolean;
}

/**
 * Encodes a valid 13-digit EAN-13 barcode into an exact 95-module bitstring:
 * Start guard (3) + Left 6 digits (42) + Center guard (5) + Right 6 digits (42) + End guard (3) = 95 modules.
 */
export function encodeEan13Modules(rawCode: string): Ean13EncodingResult | null {
  const code = normalizeToEan13(rawCode);
  if (!code) return null;

  const firstDigit = code[0];
  const parityPattern = FIRST_DIGIT_PARITY[firstDigit];
  if (!parityPattern) return null;

  let leftBits = '';
  for (let i = 0; i < 6; i++) {
    const d = code[i + 1];
    leftBits += parityPattern[i] === 'L' ? L_CODES[d] : G_CODES[d];
  }

  let rightBits = '';
  for (let i = 0; i < 6; i++) {
    const d = code[i + 7];
    rightBits += R_CODES[d];
  }

  const modules = `101${leftBits}01010${rightBits}101`;
  return {
    code,
    modules,
    valid: modules.length === 95,
  };
}
