import { UpiProvider } from '../types';

export const PAYTM_UPI_ID = '6294195418@ptsbi';
export const SLICE_UPI_ID = 's7152854891@slc';
export const DEFAULT_PAYEE_NAME = 'SHAJAHAN MINI SUPER STORE';

export interface UpiPaymentParams {
  provider: UpiProvider;
  vpa?: string;
  payeeName?: string;
  amount: number;
  invoiceNumber: string;
}

export function getUpiIdForProvider(
  provider: UpiProvider,
  customPaytm?: string,
  customSlice?: string
): string {
  if (provider === 'Paytm') return (customPaytm || PAYTM_UPI_ID).trim();
  return (customSlice || SLICE_UPI_ID).trim();
}

/**
 * Builds an NPCI-compliant UPI payment deep-link URI for dynamic scannable QR codes.
 */
export function buildUpiUri(params: UpiPaymentParams): string {
  const vpa = params.vpa?.trim() || getUpiIdForProvider(params.provider);
  const payee = (params.payeeName || DEFAULT_PAYEE_NAME).trim();
  const safeAmount = Math.max(0, Math.round(params.amount * 100) / 100);
  const note = `Bill ${params.invoiceNumber}`.trim();

  const query = new URLSearchParams({
    pa: vpa,
    pn: payee,
    am: safeAmount.toFixed(2),
    cu: 'INR',
    tn: note,
  });

  return `upi://pay?${query.toString()}`;
}
