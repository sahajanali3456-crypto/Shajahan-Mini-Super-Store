import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  CameraOff,
  SwitchCamera,
  Flashlight,
  Repeat,
  Search,
  Plus,
  Minus,
  ShoppingCart,
  PackagePlus,
  Info,
  QrCode,
  ScanBarcode,
  Copy,
  Check,
  Download,
  Printer,
  Package,
  CreditCard,
  Type,
  Link2,
  Phone,
  FileText,
} from 'lucide-react';
import { Language, Product, StoreSettings, UpiProvider } from '../types';
import { formatINR } from '../utils/billing';
import { t } from '../utils/i18n';
import { getUpiIdForProvider } from '../utils/upi';
import {
  analyzeScannedPayload,
  buildFlexibleUpiUri,
  DecodedQrKind,
  downloadQrStickerPng,
} from '../utils/qr';
import { BottomSheet } from '../components/BottomSheet';
import { Ean13Barcode } from '../components/Ean13Barcode';
import { StoreLogo } from '../components/StoreLogo';

interface ScannerViewProps {
  products: Product[];
  settings: StoreSettings;
  lang: Language;
  initialMode?: 'scan' | 'generate';
  initialProductId?: string | null;
  onConsumeInitialGenerator?: () => void;
  onAddProductToBill: (product: Product, qty: number) => void;
  onCreateNewWithBarcode: (barcode: string) => void;
  onShowToast?: (msg: string) => void;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

type ScannerTopTab = 'scan' | 'generate';
type GeneratorMode = 'product' | 'upi' | 'custom';
type LabelWidth = '58mm' | '80mm';

export const ScannerView: React.FC<ScannerViewProps> = ({
  products,
  settings,
  lang,
  initialMode = 'scan',
  initialProductId = null,
  onConsumeInitialGenerator,
  onAddProductToBill,
  onCreateNewWithBarcode,
  onShowToast,
}) => {
  const [topTab, setTopTab] = useState<ScannerTopTab>(initialMode);

  // ---------------- SCANNER STATES ----------------
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [continuousScan, setContinuousScan] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [recentScans, setRecentScans] = useState<string[]>([]);

  // Smart Scan Result Bottom Sheets
  const [foundProduct, setFoundProduct] = useState<Product | null>(null);
  const [unregisteredCode, setUnregisteredCode] = useState<string | null>(null);
  const [decodedQr, setDecodedQr] = useState<{ raw: string; kind: DecodedQrKind } | null>(null);
  const [decodedCopied, setDecodedCopied] = useState(false);
  const [scanQty, setScanQty] = useState(1);

  // ---------------- QR GENERATOR STATES ----------------
  const [genMode, setGenMode] = useState<GeneratorMode>('product');
  const [selectedProdId, setSelectedProdId] = useState<string>(
    initialProductId || products[0]?.id || ''
  );
  const [upiProvider, setUpiProvider] = useState<UpiProvider>('Paytm');
  const [upiAmount, setUpiAmount] = useState<string>('');
  const [upiNote, setUpiNote] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('Store Special Offer');
  const [customText, setCustomText] = useState<string>(
    `${settings.storeName} · ${settings.location}`
  );
  const [labelWidth, setLabelWidth] = useState<LabelWidth>(
    settings.printerWidth === '80mm' ? '80mm' : '58mm'
  );
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string>('');
  const [downloadingPng, setDownloadingPng] = useState(false);

  const hasNativeDetector = typeof window !== 'undefined' && 'BarcodeDetector' in window;

  // Respond when opened from Product Card -> "Generate QR"
  useEffect(() => {
    if (initialProductId) {
      setTopTab('generate');
      setGenMode('product');
      setSelectedProdId(initialProductId);
      onConsumeInitialGenerator?.();
    } else if (initialMode === 'generate') {
      setTopTab('generate');
      onConsumeInitialGenerator?.();
    }
  }, [initialMode, initialProductId, onConsumeInitialGenerator]);

  // Keep selected product valid if catalog updates
  useEffect(() => {
    if (products.length > 0 && !products.some((p) => p.id === selectedProdId)) {
      setSelectedProdId(products[0].id);
    }
  }, [products, selectedProdId]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  // Stop camera automatically when switching to Create QR Code tab
  useEffect(() => {
    if (topTab === 'generate') {
      stopCamera();
    }
  }, [topTab, stopCamera]);

  const handleSmartScan = useCallback(
    (rawCode: string) => {
      const trimmed = rawCode.trim();
      if (!trimmed) return;
      setRecentScans((prev) => [trimmed, ...prev.filter((c) => c !== trimmed)].slice(0, 6));

      const analysis = analyzeScannedPayload(trimmed, products);
      if (analysis.matchedProduct) {
        if (continuousScan) {
          onAddProductToBill(analysis.matchedProduct, 1);
        } else {
          setUnregisteredCode(null);
          setDecodedQr(null);
          setFoundProduct(analysis.matchedProduct);
          setScanQty(1);
        }
        return;
      }

      if (analysis.isGeneralQr) {
        setFoundProduct(null);
        setUnregisteredCode(null);
        setDecodedCopied(false);
        setDecodedQr({ raw: analysis.raw, kind: analysis.qrKind });
        return;
      }

      setFoundProduct(null);
      setDecodedQr(null);
      setUnregisteredCode(analysis.extractedBarcode || analysis.raw);
    },
    [products, continuousScan, onAddProductToBill]
  );

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError('');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera API is unavailable in this browser. Use Manual Entry below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);

        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities ? (track.getCapabilities() as { torch?: boolean }) : {};
        setTorchSupported(!!caps.torch);

        if (window.BarcodeDetector) {
          const detector = new window.BarcodeDetector({
            formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'],
          });

          const scanLoop = async () => {
            if (!videoRef.current || !streamRef.current) return;
            try {
              if (videoRef.current.readyState >= 2) {
                const detections = await detector.detect(videoRef.current);
                if (detections.length > 0 && detections[0].rawValue) {
                  const val = detections[0].rawValue;
                  const now = Date.now();
                  if (val !== lastScanRef.current.code || now - lastScanRef.current.at > 1800) {
                    lastScanRef.current = { code: val, at: now };
                    handleSmartScan(val);
                  }
                }
              }
            } catch {
              // Frame detection hiccup; continue safely
            }
            rafRef.current = requestAnimationFrame(scanLoop);
          };
          rafRef.current = requestAnimationFrame(scanLoop);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Camera permission denied or device unavailable.';
        setCameraError(`${message} You can still enter barcodes or QR text manually below.`);
      }
    },
    [stopCamera, handleSmartScan]
  );

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const switchCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      startCamera(next);
    }
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleSmartScan(manualCode.trim());
    setManualCode('');
  };

  const copyToClipboard = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const el = document.createElement('textarea');
      el.value = value;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setDecodedCopied(true);
    onShowToast?.('Copied decoded QR content');
    setTimeout(() => setDecodedCopied(false), 1800);
  };

  // ---------------- QR GENERATOR COMPUTATIONS ----------------
  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProdId) || products[0] || null,
    [products, selectedProdId]
  );

  const generatedSpec = useMemo(() => {
    if (genMode === 'product') {
      if (!selectedProduct) {
        return {
          payload: settings.storeName,
          title: 'No product selected',
          subtitle: '',
          priceText: '',
          footerText: '',
          filename: 'product-qr.png',
        };
      }
      return {
        payload: selectedProduct.barcode,
        title: selectedProduct.nameEn,
        subtitle: selectedProduct.nameBn || selectedProduct.category,
        priceText: `${formatINR(selectedProduct.sellingPrice)} / ${selectedProduct.unit}`,
        footerText: `Code: ${selectedProduct.barcode}`,
        filename: `qr-product-${selectedProduct.barcode}.png`,
      };
    }

    if (genMode === 'upi') {
      const vpa = getUpiIdForProvider(upiProvider, settings.paytmUpiId, settings.sliceUpiId);
      const parsedAmt = upiAmount.trim() ? Number(upiAmount) : null;
      const validAmt = parsedAmt !== null && Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : null;
      const uri = buildFlexibleUpiUri({
        provider: upiProvider,
        vpa,
        payeeName: settings.storeName,
        amount: validAmt,
        note: upiNote,
      });
      return {
        payload: uri,
        title: `${upiProvider} UPI Payment`,
        subtitle: upiNote.trim() || 'Scan with any UPI App',
        priceText: validAmt ? formatINR(validAmt) : 'Any Amount (UPI)',
        footerText: vpa,
        filename: `qr-${upiProvider.toLowerCase()}-upi.png`,
      };
    }

    // Custom QR
    const cleanContent = customText.trim() || settings.storeName;
    return {
      payload: cleanContent,
      title: customTitle.trim() || 'Custom Store QR',
      subtitle: cleanContent.length > 42 ? `${cleanContent.slice(0, 42)}…` : cleanContent,
      priceText: '',
      footerText: settings.location,
      filename: 'qr-custom-store.png',
    };
  }, [
    genMode,
    selectedProduct,
    upiProvider,
    upiAmount,
    upiNote,
    customTitle,
    customText,
    settings.storeName,
    settings.location,
    settings.paytmUpiId,
    settings.sliceUpiId,
  ]);

  useEffect(() => {
    if (topTab !== 'generate') return;
    let active = true;
    QRCode.toDataURL(generatedSpec.payload || 'SHAJAHAN MINI SUPER STORE', {
      width: 260,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrPreviewUrl(url);
      })
      .catch(() => {
        if (active) setQrPreviewUrl('');
      });
    return () => {
      active = false;
    };
  }, [topTab, generatedSpec.payload]);

  const handleDownloadQrPng = async () => {
    setDownloadingPng(true);
    try {
      await downloadQrStickerPng({
        qrPayload: generatedSpec.payload,
        storeName: settings.storeName,
        title: generatedSpec.title,
        subtitle: generatedSpec.subtitle,
        priceText: generatedSpec.priceText,
        footerText: generatedSpec.footerText,
        logoDataUrl: settings.logo,
        filename: generatedSpec.filename,
      });
      onShowToast?.('QR PNG downloaded');
    } catch {
      onShowToast?.('Failed to download QR PNG');
    } finally {
      setDownloadingPng(false);
    }
  };

  const qrKindLabel = (kind: DecodedQrKind) => {
    if (kind === 'upi') return 'UPI Payment Link';
    if (kind === 'url') return 'Web Link';
    if (kind === 'phone') return 'Phone Contact';
    return 'Text QR Content';
  };

  const qrKindIcon = (kind: DecodedQrKind) => {
    if (kind === 'upi') return <CreditCard className="w-4 h-4 text-orange-600 dark:text-orange-400" />;
    if (kind === 'url') return <Link2 className="w-4 h-4 text-orange-600 dark:text-orange-400" />;
    if (kind === 'phone') return <Phone className="w-4 h-4 text-orange-600 dark:text-orange-400" />;
    return <FileText className="w-4 h-4 text-orange-600 dark:text-orange-400" />;
  };

  return (
    <div className="px-3.5 py-3.5 space-y-4">
      {/* Dual-Mode Segmented Top Switcher */}
      <div className="no-print grid grid-cols-2 gap-1 p-1 rounded-2xl bg-orange-100/80 dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTopTab('scan')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            topTab === 'scan'
              ? 'bg-orange-500 text-white shadow-xs'
              : 'text-orange-800 dark:text-slate-300 hover:bg-orange-100 dark:hover:bg-slate-800'
          }`}
        >
          <ScanBarcode className="w-4 h-4" />
          {t(lang, 'scannerTabScan')}
        </button>

        <button
          type="button"
          onClick={() => setTopTab('generate')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            topTab === 'generate'
              ? 'bg-orange-500 text-white shadow-xs'
              : 'text-orange-800 dark:text-slate-300 hover:bg-orange-100 dark:hover:bg-slate-800'
          }`}
        >
          <QrCode className="w-4 h-4" />
          {t(lang, 'scannerTabCreate')}
        </button>
      </div>

      {/* ==================== TAB A: QR & BARCODE SCANNER ==================== */}
      {topTab === 'scan' && (
        <div className="space-y-4">
          {/* Camera Viewport Card */}
          <div className="rounded-2xl overflow-hidden bg-slate-950 border border-orange-200/70 dark:border-slate-800">
            <div className="relative aspect-[4/3] w-full flex items-center justify-center bg-slate-950">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />

              {!cameraActive && (
                <div className="p-6 text-center space-y-3">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-900 border border-orange-500/40 flex items-center justify-center text-orange-400">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-white">{t(lang, 'scannerTitle')}</div>
                    <p className="text-xs text-slate-400">
                      Scan product Barcodes (EAN-13, Code 128) or any QR Code (Product, UPI, Phone, Text).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startCamera(facingMode)}
                    className="min-h-[44px] px-5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold active:scale-95 transition"
                  >
                    Start Camera Scanner
                  </button>
                </div>
              )}

              {cameraActive && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-56 h-40 rounded-2xl border-2 border-orange-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.48)]" />
                </div>
              )}
            </div>

            {/* Camera Control Strip */}
            <div className="p-2.5 bg-slate-900 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => (cameraActive ? stopCamera() : startCamera(facingMode))}
                className="min-h-[40px] px-3 inline-flex items-center gap-1.5 rounded-xl bg-slate-800 text-white text-xs font-semibold"
              >
                {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                {cameraActive ? 'Stop' : 'Start'}
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={switchCamera}
                  aria-label="Switch Rear or Front Camera"
                  className="min-h-[40px] px-2.5 inline-flex items-center gap-1 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold"
                >
                  <SwitchCamera className="w-4 h-4" />
                  {facingMode === 'environment' ? 'Rear' : 'Front'}
                </button>

                <button
                  type="button"
                  disabled={!torchSupported}
                  onClick={toggleTorch}
                  aria-label="Toggle Flashlight"
                  className={`min-h-[40px] px-2.5 inline-flex items-center gap-1 rounded-xl text-xs font-semibold ${
                    torchOn
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-200 disabled:opacity-40'
                  }`}
                >
                  <Flashlight className="w-4 h-4" />
                  Torch
                </button>

                <button
                  type="button"
                  onClick={() => setContinuousScan((v) => !v)}
                  aria-label="Toggle Continuous Scan"
                  className={`min-h-[40px] px-2.5 inline-flex items-center gap-1 rounded-xl text-xs font-semibold ${
                    continuousScan
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  <Repeat className="w-4 h-4" />
                  Auto
                </button>
              </div>
            </div>
          </div>

          {/* Honest BarcodeDetector / Camera Notice */}
          {(!hasNativeDetector || cameraError) && (
            <div className="flex items-start gap-2.5 rounded-2xl bg-orange-100/70 dark:bg-orange-950/35 border border-orange-200/80 dark:border-orange-900/60 p-3">
              <Info className="w-4 h-4 text-orange-700 dark:text-orange-400 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed text-orange-900 dark:text-orange-200">
                {cameraError
                  ? cameraError
                  : 'Native BarcodeDetector API works best on Android Chrome. Use the fast Manual QR / Barcode Entry below or a USB/Bluetooth scanner anytime.'}
              </div>
            </div>
          )}

          {/* Fast Manual QR / Barcode Entry */}
          <form
            onSubmit={handleManualLookup}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-2.5"
          >
            <label
              htmlFor="manual-barcode-input"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300"
            >
              Manual QR / Barcode Lookup
            </label>
            <div className="flex items-center gap-2">
              <input
                id="manual-barcode-input"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder={t(lang, 'manualBarcodePlaceholder')}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-orange-50/40 dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 inline-flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold active:scale-95 transition whitespace-nowrap"
              >
                <Search className="w-4 h-4" />
                {t(lang, 'lookupBarcode')}
              </button>
            </div>

            {/* Quick tap sample products from store inventory */}
            <div className="pt-1">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Quick test scan from store catalog:
              </div>
              <div className="space-y-1.5">
                {products.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSmartScan(p.barcode)}
                    className="w-full px-3 py-2 rounded-xl bg-orange-50/50 dark:bg-slate-950 border border-orange-200/70 dark:border-slate-800 flex items-center justify-between text-left hover:border-orange-500 transition"
                  >
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {p.nameEn}
                    </span>
                    <span className="text-[11px] font-mono-num text-orange-700 dark:text-orange-400 shrink-0 ml-2">
                      {p.barcode}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </form>

          {recentScans.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                Recent Scans
              </div>
              <div className="space-y-1">
                {recentScans.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleSmartScan(code)}
                    className="w-full text-left py-1.5 text-xs font-mono-num text-orange-700 dark:text-orange-400 hover:underline truncate"
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB B: QR CODE GENERATOR (CREATE & PRINT) ==================== */}
      {topTab === 'generate' && (
        <div className="space-y-4">
          {/* 3-Mode Generator Selector */}
          <div className="no-print grid grid-cols-3 gap-2">
            {(
              [
                { id: 'product', label: 'Product QR', icon: Package },
                { id: 'upi', label: 'UPI QR', icon: CreditCard },
                { id: 'custom', label: 'Custom QR', icon: Type },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = genMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setGenMode(m.id)}
                  className={`min-h-[48px] rounded-2xl border flex flex-col items-center justify-center gap-1 text-xs font-bold transition ${
                    active
                      ? 'bg-orange-500 border-orange-500 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 border-orange-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* Mode-Specific Controls */}
          <div className="no-print rounded-2xl bg-white dark:bg-slate-900 border border-orange-200/70 dark:border-slate-800 p-3.5 space-y-3">
            {genMode === 'product' && (
              <div>
                <label
                  htmlFor="qr-product-select"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Select Store Product
                </label>
                <select
                  id="qr-product-select"
                  value={selectedProdId}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-orange-50/40 dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nameEn} · {formatINR(p.sellingPrice)} ({p.barcode})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  Scanning this sticker in the POS Scanner instantly pulls up the product to add to a bill.
                </p>
              </div>
            )}

            {genMode === 'upi' && (
              <div className="space-y-3">
                <div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Select Merchant UPI Account
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Paytm', 'Slice'] as UpiProvider[]).map((prov) => {
                      const active = upiProvider === prov;
                      const vpa = getUpiIdForProvider(prov, settings.paytmUpiId, settings.sliceUpiId);
                      return (
                        <button
                          key={prov}
                          type="button"
                          onClick={() => setUpiProvider(prov)}
                          className={`p-2.5 rounded-xl border text-left transition ${
                            active
                              ? 'bg-orange-100 dark:bg-orange-950/50 border-orange-500 text-orange-800 dark:text-orange-200'
                              : 'bg-orange-50/40 dark:bg-slate-950 border-orange-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div className="text-xs font-bold">{prov}</div>
                          <div className="text-[10px] font-mono-num truncate opacity-80">{vpa}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="qr-upi-amount"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Fixed Amount ₹ (Optional)
                    </label>
                    <input
                      id="qr-upi-amount"
                      type="number"
                      min={0}
                      step="0.01"
                      value={upiAmount}
                      onChange={(e) => setUpiAmount(e.target.value)}
                      placeholder="Leave blank for any"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-orange-50/40 dark:bg-slate-950 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="qr-upi-note"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Note (Optional)
                    </label>
                    <input
                      id="qr-upi-note"
                      type="text"
                      value={upiNote}
                      onChange={(e) => setUpiNote(e.target.value)}
                      placeholder="e.g. Counter 1"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-orange-50/40 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>
            )}

            {genMode === 'custom' && (
              <div className="space-y-2.5">
                <div>
                  <label
                    htmlFor="qr-custom-title"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Label Heading
                  </label>
                  <input
                    id="qr-custom-title"
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="e.g. Store Contact / Offer"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-orange-50/40 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="qr-custom-text"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    QR Content (Text, Phone, Link, or Offer)
                  </label>
                  <textarea
                    id="qr-custom-text"
                    rows={3}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    placeholder="Enter text, phone number, or store offer..."
                    className="w-full p-3 rounded-xl border border-orange-200 dark:border-slate-700 bg-orange-50/40 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {/* Thermal Printer Label Width Switcher */}
            <div className="flex items-center justify-between pt-2 border-t border-orange-100 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Thermal Sticker Width
              </span>
              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-orange-100/80 dark:bg-slate-800">
                {(['58mm', '80mm'] as LabelWidth[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setLabelWidth(w)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      labelWidth === w
                        ? 'bg-orange-500 text-white shadow-xs'
                        : 'text-orange-800 dark:text-slate-300'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Printable QR Sticker Preview */}
          <div className="rounded-2xl bg-orange-100/50 dark:bg-slate-900/60 border border-orange-200/70 dark:border-slate-800 p-4">
            <div
              className={`print-area mx-auto ${
                labelWidth === '58mm' ? 'max-w-[250px]' : 'max-w-[310px]'
              } rounded-2xl bg-white text-slate-950 border border-orange-200 p-4 text-center shadow-xs space-y-2`}
            >
              <div className="flex flex-col items-center gap-1.5">
                {settings.logo && (
                  <StoreLogo
                    logo={settings.logo}
                    storeName={settings.storeName}
                    size="sm"
                    rounded="xl"
                  />
                )}
                <div className="text-[10px] font-extrabold tracking-wide uppercase text-orange-700">
                  {settings.storeName}
                </div>
              </div>

              <div className="text-sm font-extrabold text-slate-950 leading-snug">
                {generatedSpec.title}
              </div>

              {generatedSpec.subtitle && (
                <div className="text-[11px] text-slate-600 break-words">
                  {generatedSpec.subtitle}
                </div>
              )}

              <div className="flex justify-center py-1">
                {qrPreviewUrl ? (
                  <img
                    src={qrPreviewUrl}
                    alt={`QR code for ${generatedSpec.title}`}
                    className="w-44 h-44 block rounded-lg border border-slate-100"
                  />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-400">
                    Generating QR...
                  </div>
                )}
              </div>

              {generatedSpec.priceText && (
                <div className="inline-block px-3 py-1 rounded-xl bg-orange-100 text-orange-800 font-mono-num text-sm font-extrabold">
                  {generatedSpec.priceText}
                </div>
              )}

              {generatedSpec.footerText && (
                <div className="text-[10px] font-mono-num text-slate-600 break-all pt-1 border-t border-dashed border-slate-300">
                  {generatedSpec.footerText}
                </div>
              )}
            </div>
          </div>

          {/* Download PNG & Print Label CTAs */}
          <div className="no-print grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={downloadingPng || !qrPreviewUrl}
              onClick={() => void handleDownloadQrPng()}
              className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-orange-100 dark:bg-orange-950/60 hover:bg-orange-200/80 border border-orange-200/80 dark:border-orange-900/70 text-orange-800 dark:text-orange-200 text-xs font-bold active:scale-[0.98] transition"
            >
              <Download className="w-4 h-4" />
              {downloadingPng ? 'Saving...' : 'Download QR (PNG)'}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold active:scale-[0.98] transition"
            >
              <Printer className="w-4 h-4" />
              Print QR Label
            </button>
          </div>
        </div>
      )}

      {/* ==================== BOTTOM SHEET 1: REGISTERED PRODUCT ==================== */}
      <BottomSheet
        open={!!foundProduct}
        onClose={() => setFoundProduct(null)}
        title={foundProduct?.nameEn || 'Product Found'}
        subtitle={foundProduct ? `${foundProduct.nameBn} · ${foundProduct.barcode}` : ''}
      >
        {foundProduct && (
          <div className="space-y-4">
            <div className="flex justify-center">
              <Ean13Barcode code={foundProduct.barcode} height={42} moduleWidth={1.7} />
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-orange-50/70 dark:bg-slate-950 border border-orange-200/70 dark:border-slate-800 p-3 text-center">
              <div>
                <div className="text-[10px] text-slate-500">Retail Price</div>
                <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-white">
                  {formatINR(foundProduct.sellingPrice)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Wholesale</div>
                <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-white">
                  {formatINR(foundProduct.wholesalePrice)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">In Stock</div>
                <div
                  className={`text-sm font-bold font-mono-num ${
                    foundProduct.stock > 0
                      ? 'text-orange-700 dark:text-orange-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {foundProduct.stock} {foundProduct.unit}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Quantity to Add
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setScanQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-orange-100 dark:bg-slate-800 text-orange-800 dark:text-slate-100"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center text-base font-extrabold font-mono-num">
                  {scanQty}
                </span>
                <button
                  type="button"
                  onClick={() => setScanQty((q) => Math.min(Math.max(1, foundProduct.stock), q + 1))}
                  aria-label="Increase quantity"
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-orange-500 text-white"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={foundProduct.stock <= 0}
              onClick={() => {
                onAddProductToBill(foundProduct, scanQty);
                setFoundProduct(null);
              }}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-400 text-white text-sm font-bold"
            >
              <ShoppingCart className="w-4 h-4" />
              {foundProduct.stock > 0
                ? `${t(lang, 'addToBill')} · ${formatINR(foundProduct.sellingPrice * scanQty)}`
                : 'Out of Stock'}
            </button>
          </div>
        )}
      </BottomSheet>

      {/* ==================== BOTTOM SHEET 2: UNREGISTERED BARCODE ==================== */}
      <BottomSheet
        open={!!unregisteredCode}
        onClose={() => setUnregisteredCode(null)}
        title="Code Not Registered"
        subtitle={unregisteredCode || ''}
      >
        {unregisteredCode && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              No product in {settings.storeName} matches code{' '}
              <strong className="font-mono-num">{unregisteredCode}</strong>. Register it as a new product now?
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  const code = unregisteredCode;
                  setUnregisteredCode(null);
                  onCreateNewWithBarcode(code);
                }}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold"
              >
                <PackagePlus className="w-4 h-4" />
                Add New Product ({unregisteredCode})
              </button>
              <button
                type="button"
                onClick={() => void copyToClipboard(unregisteredCode)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-100 dark:bg-slate-800 text-orange-800 dark:text-slate-200 text-xs font-bold"
              >
                {decodedCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {decodedCopied ? 'Copied Code' : 'Copy Code'}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* ==================== BOTTOM SHEET 3: GENERAL QR DECODED CONTENT ==================== */}
      <BottomSheet
        open={!!decodedQr}
        onClose={() => setDecodedQr(null)}
        title="Decoded QR Content"
        subtitle={decodedQr ? qrKindLabel(decodedQr.kind) : ''}
      >
        {decodedQr && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-orange-700 dark:text-orange-400">
              {qrKindIcon(decodedQr.kind)}
              <span>{qrKindLabel(decodedQr.kind)}</span>
            </div>

            <div className="rounded-2xl bg-orange-50/70 dark:bg-slate-950 border border-orange-200/80 dark:border-slate-800 p-3.5 text-xs font-mono-num text-slate-900 dark:text-slate-100 break-all leading-relaxed">
              {decodedQr.raw}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void copyToClipboard(decodedQr.raw)}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
              >
                {decodedCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {decodedCopied ? t(lang, 'copied') : 'Copy Content'}
              </button>
              <button
                type="button"
                onClick={() => setDecodedQr(null)}
                className="min-h-[46px] rounded-xl bg-orange-100 dark:bg-slate-800 text-orange-800 dark:text-slate-200 text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
