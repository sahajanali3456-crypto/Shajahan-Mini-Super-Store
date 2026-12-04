import QRCode from 'qrcode';
import { Product, UpiProvider } from '../types';
import { DEFAULT_PAYEE_NAME, getUpiIdForProvider } from './upi';

export type DecodedQrKind = 'upi' | 'url' | 'phone' | 'text';

export interface ScannedPayloadAnalysis {
  raw: string;
  matchedProduct: Product | null;
  isGeneralQr: boolean;
  qrKind: DecodedQrKind;
  extractedBarcode?: string;
}

/**
 * Extracts a product barcode if the scanned QR payload encodes a store product
 * (either raw barcode digits, `PRODUCT:<barcode>`, or JSON `{ barcode: "..." }`).
 */
export function extractProductMatch(rawInput: string, products: Product[]): Product | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // 1. Direct barcode match
  const exact = products.find((p) => p.barcode === trimmed);
  if (exact) return exact;

  // 2. Prefixed format: PRODUCT:<barcode> or SKU:<barcode>
  const prefixMatch = trimmed.match(/^(?:PRODUCT|SKU|BARCODE)\s*:\s*([A-Za-z0-9_-]+)/i);
  if (prefixMatch?.[1]) {
    const code = prefixMatch[1].trim();
    const byPrefixed = products.find((p) => p.barcode === code || p.id === code);
    if (byPrefixed) return byPrefixed;
  }

  // 3. Structured JSON QR payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { barcode?: string; productId?: string; id?: string };
      if (parsed.barcode) {
        const byBarcode = products.find((p) => p.barcode === String(parsed.barcode).trim());
        if (byBarcode) return byBarcode;
      }
      const idVal = parsed.productId || parsed.id;
      if (idVal) {
        const byId = products.find((p) => p.id === String(idVal).trim());
        if (byId) return byId;
      }
    } catch {
      // Not valid JSON; treat as regular text
    }
  }

  return null;
}

/**
 * Classifies any scanned barcode or QR payload to route intelligently between:
 * - Registered Store Product (BottomSheet -> Add to Bill)
 * - General QR Content (UPI link, URL, phone number, or arbitrary text -> Copy)
 * - Unregistered Barcode (BottomSheet -> Add New Product prefilled)
 */
export function analyzeScannedPayload(rawInput: string, products: Product[]): ScannedPayloadAnalysis {
  const raw = rawInput.trim();
  const matchedProduct = extractProductMatch(raw, products);
  if (matchedProduct) {
    return {
      raw,
      matchedProduct,
      isGeneralQr: false,
      qrKind: 'text',
      extractedBarcode: matchedProduct.barcode,
    };
  }

  // Detect UPI payment URI
  if (/^upi:\/\/pay/i.test(raw) || /^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(raw)) {
    return { raw, matchedProduct: null, isGeneralQr: true, qrKind: 'upi' };
  }

  // Detect Web URL
  if (/^https?:\/\//i.test(raw) || /^www\./i.test(raw)) {
    return { raw, matchedProduct: null, isGeneralQr: true, qrKind: 'url' };
  }

  // Detect Phone number (`tel:...` or formatted phone with +, spaces, or 10-digit Indian mobile starting 6-9)
  if (
    /^tel:/i.test(raw) ||
    /^\+?[0-9][0-9\s-]{8,14}[0-9]$/.test(raw) && (raw.includes('+') || raw.includes(' ') || raw.includes('-') || (raw.length === 10 && /^[6-9]/.test(raw)))
  ) {
    return { raw, matchedProduct: null, isGeneralQr: true, qrKind: 'phone' };
  }

  // Standard retail barcodes: 8-14 digits (EAN-8, UPC-A, EAN-13, GTIN-14) or compact alphanumeric SKU without spaces (4-24 chars)
  const looksLikeBarcode =
    /^[0-9]{8,14}$/.test(raw) ||
    (/^[A-Z0-9_-]{5,24}$/.test(raw) && !raw.includes(' '));

  if (looksLikeBarcode) {
    return {
      raw,
      matchedProduct: null,
      isGeneralQr: false,
      qrKind: 'text',
      extractedBarcode: raw,
    };
  }

  // Anything else (free text, multi-word offer, message, vCard, etc.) is general QR content
  return { raw, matchedProduct: null, isGeneralQr: true, qrKind: 'text' };
}

export interface FlexibleUpiParams {
  provider: UpiProvider;
  vpa?: string;
  payeeName?: string;
  amount?: number | null;
  note?: string;
}

/**
 * Builds an NPCI-compliant UPI URI supporting optional fixed amount and note
 * (for counter standees, fixed-amount payment QRs, or open-amount UPI QRs).
 */
export function buildFlexibleUpiUri(params: FlexibleUpiParams): string {
  const vpa = params.vpa?.trim() || getUpiIdForProvider(params.provider);
  const payee = (params.payeeName || DEFAULT_PAYEE_NAME).trim();
  const query = new URLSearchParams({
    pa: vpa,
    pn: payee,
    cu: 'INR',
  });

  if (params.amount !== undefined && params.amount !== null && Number.isFinite(params.amount) && params.amount > 0) {
    const safeAmount = Math.round(params.amount * 100) / 100;
    query.set('am', safeAmount.toFixed(2));
  }

  const cleanNote = params.note?.trim();
  if (cleanNote) {
    query.set('tn', cleanNote.slice(0, 60));
  }

  return `upi://pay?${query.toString()}`;
}

export interface QrStickerDownloadOptions {
  qrPayload: string;
  storeName: string;
  title: string;
  subtitle?: string;
  priceText?: string;
  footerText?: string;
  logoDataUrl?: string;
  filename: string;
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

/**
 * Renders a crisp, print-ready composite QR sticker PNG (with optional store logo,
 * store name, title, price/subtitle, and high-contrast QR code) and triggers download.
 */
export async function downloadQrStickerPng(opts: QrStickerDownloadOptions): Promise<void> {
  const width = 560;
  const padding = 36;
  const qrSize = 340;
  const hasLogo = Boolean(opts.logoDataUrl);

  const canvas = document.createElement('canvas');
  const height = hasLogo ? 660 : 600;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Clean white card with warm orange header stripe
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#FED7AA';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, width - 20, height - 20);

  let y = padding;

  // Optional store logo
  if (opts.logoDataUrl) {
    try {
      const logoImg = await loadImg(opts.logoDataUrl);
      const logoSize = 58;
      const lx = (width - logoSize) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(lx, y, logoSize, logoSize, 14);
      ctx.clip();
      ctx.drawImage(logoImg, lx, y, logoSize, logoSize);
      ctx.restore();
      y += logoSize + 14;
    } catch {
      // Skip logo gracefully if corrupt
    }
  }

  // Store Name
  ctx.fillStyle = '#C2410C';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(opts.storeName.toUpperCase().slice(0, 36), width / 2, y + 18);
  y += 34;

  // Primary Title
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(opts.title.slice(0, 34), width / 2, y + 20);
  y += 30;

  if (opts.subtitle) {
    ctx.fillStyle = '#475569';
    ctx.font = '500 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(opts.subtitle.slice(0, 44), width / 2, y + 16);
    y += 24;
  }

  // Generate QR DataURL and draw centered
  const qrDataUrl = await QRCode.toDataURL(opts.qrPayload, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
  const qrImg = await loadImg(qrDataUrl);
  const qx = (width - qrSize) / 2;
  ctx.drawImage(qrImg, qx, y + 6, qrSize, qrSize);
  y += qrSize + 24;

  // Price or prominent badge
  if (opts.priceText) {
    ctx.fillStyle = '#FFF7ED';
    ctx.strokeStyle = '#FDBA74';
    ctx.lineWidth = 2;
    const pillW = 240;
    const pillH = 44;
    const px = (width - pillW) / 2;
    ctx.beginPath();
    ctx.roundRect(px, y, pillW, pillH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#C2410C';
    ctx.font = 'bold 24px ui-monospace, Menlo, monospace';
    ctx.fillText(opts.priceText, width / 2, y + 30);
    y += pillH + 16;
  }

  if (opts.footerText) {
    ctx.fillStyle = '#64748B';
    ctx.font = '600 14px ui-monospace, Menlo, monospace';
    ctx.fillText(opts.footerText.slice(0, 46), width / 2, y + 14);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = opts.filename.endsWith('.png') ? opts.filename : `${opts.filename}.png`;
  a.click();
}
