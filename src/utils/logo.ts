export const ALLOWED_LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
export const MAX_LOGO_DIMENSION = 256;

/**
 * Validates and compresses a user-selected image file to a lightweight
 * square-bounded Base64 Data URL (max 256x256px) using HTML5 Canvas
 * so it persists reliably offline inside IndexedDB.
 */
export function compressLogoFileToDataUrl(
  file: File,
  maxSize: number = MAX_LOGO_DIMENSION
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No image file selected.'));
      return;
    }
    if (file.type && !ALLOWED_LOGO_MIME_TYPES.includes(file.type.toLowerCase())) {
      reject(new Error('Please select a PNG, JPG, or WEBP image.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read the selected image.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Invalid image file data.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode image. Try another PNG, JPG, or WEBP file.'));
      img.onload = () => {
        try {
          const origW = img.naturalWidth || img.width || maxSize;
          const origH = img.naturalHeight || img.height || maxSize;
          const scale = Math.min(1, maxSize / Math.max(origW, origH));
          const targetW = Math.max(1, Math.round(origW * scale));
          const targetH = Math.max(1, Math.round(origH * scale));

          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(src);
            return;
          }

          ctx.clearRect(0, 0, targetW, targetH);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, targetW, targetH);

          // Keep transparency for PNG/WEBP, compress JPG tightly
          const preferPng = file.type === 'image/png';
          let dataUrl = preferPng
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/webp', 0.84);

          // Fallback to JPEG if browser lacks WebP encoding or PNG is overly large (>140KB)
          if (!dataUrl.startsWith('data:image/')) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.84);
          } else if (preferPng && dataUrl.length > 160_000) {
            const webp = canvas.toDataURL('image/webp', 0.85);
            dataUrl = webp.startsWith('data:image/webp')
              ? webp
              : canvas.toDataURL('image/jpeg', 0.85);
          }

          resolve(dataUrl);
        } catch {
          reject(new Error('Failed to resize store logo.'));
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
