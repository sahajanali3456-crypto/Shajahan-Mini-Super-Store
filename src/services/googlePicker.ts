import { SheetsAuthError } from './googleSheets';

export type GooglePickerMode = 'spreadsheets' | 'json_backup' | 'all_files';

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  lastEditedUtc?: number;
  iconUrl?: string;
}

export interface GooglePickerResult {
  action: 'picked' | 'cancel';
  docs: PickedDriveFile[];
}

interface RawPickerDoc {
  id?: string;
  name?: string;
  mimeType?: string;
  url?: string;
  lastEditedUtc?: number;
  iconUrl?: string;
}

interface RawPickerResponse {
  action?: string;
  docs?: RawPickerDoc[];
}

interface GoogleDocsView {
  setIncludeFolders(include: boolean): GoogleDocsView;
  setMimeTypes(mimeTypes: string): GoogleDocsView;
  setSelectFolderEnabled(enabled: boolean): GoogleDocsView;
}

interface GooglePickerBuilder {
  addView(view: unknown): GooglePickerBuilder;
  setOAuthToken(token: string): GooglePickerBuilder;
  setOrigin(origin: string): GooglePickerBuilder;
  setTitle(title: string): GooglePickerBuilder;
  setCallback(cb: (data: RawPickerResponse) => void): GooglePickerBuilder;
  build(): { setVisible(visible: boolean): void };
}

declare global {
  interface Window {
    gapi?: {
      load: (
        api: string,
        options: {
          callback: () => void;
          onerror?: () => void;
          timeout?: number;
          ontimeout?: () => void;
        }
      ) => void;
    };
    google?: {
      picker?: {
        PickerBuilder: new () => GooglePickerBuilder;
        DocsView: new (viewId?: string) => GoogleDocsView;
        ViewId: {
          DOCS: string;
          SPREADSHEETS: string;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
        };
      };
    };
  }
}

const GAPI_SCRIPT_URL = 'https://apis.google.com/js/api.js';
let pickerLoadPromise: Promise<void> | null = null;

/**
 * Resolves the top-most ancestor origin when embedded inside an iframe (e.g. AI Studio preview),
 * falling back to window.location.origin when running standalone.
 */
export function resolvePickerOrigin(loc?: {
  origin: string;
  ancestorOrigins?: ArrayLike<string>;
}): string {
  const target = loc || (typeof window !== 'undefined' ? window.location : { origin: '' });
  if (target.ancestorOrigins && target.ancestorOrigins.length > 0) {
    return target.ancestorOrigins[target.ancestorOrigins.length - 1];
  }
  return target.origin;
}

/**
 * Normalizes raw Google Picker doc entries into clean PickedDriveFile records.
 */
export function normalizePickedDocs(rawDocs: RawPickerDoc[] | undefined): PickedDriveFile[] {
  if (!Array.isArray(rawDocs)) return [];
  return rawDocs
    .filter((d): d is RawPickerDoc & { id: string } => Boolean(d && typeof d.id === 'string' && d.id.length > 0))
    .map((d) => ({
      id: d.id,
      name: String(d.name || 'Untitled File'),
      mimeType: String(d.mimeType || ''),
      url:
        d.url ||
        (d.mimeType === 'application/vnd.google-apps.spreadsheet'
          ? `https://docs.google.com/spreadsheets/d/${d.id}/edit`
          : `https://drive.google.com/file/d/${d.id}/view`),
      lastEditedUtc: typeof d.lastEditedUtc === 'number' ? d.lastEditedUtc : undefined,
      iconUrl: typeof d.iconUrl === 'string' ? d.iconUrl : undefined,
    }));
}

function loadGapiScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Picker is only available in the browser.'));
  }
  if (window.gapi) return Promise.resolve();

  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GAPI_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Picker script.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GAPI_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Picker script.'));
    document.head.appendChild(script);
  });
}

export function loadGooglePickerApi(): Promise<void> {
  if (typeof window !== 'undefined' && window.google?.picker?.PickerBuilder) {
    return Promise.resolve();
  }
  if (pickerLoadPromise) return pickerLoadPromise;

  pickerLoadPromise = loadGapiScript()
    .then(
      () =>
        new Promise<void>((resolve, reject) => {
          if (!window.gapi) {
            reject(new Error('Google API loader unavailable.'));
            return;
          }
          window.gapi.load('picker', {
            callback: () => {
              if (window.google?.picker?.PickerBuilder) {
                resolve();
              } else {
                reject(new Error('Google Picker library failed to initialize.'));
              }
            },
            onerror: () => reject(new Error('Failed to initialize Google Picker module.')),
            timeout: 15000,
            ontimeout: () => reject(new Error('Timed out loading Google Picker.')),
          });
        })
    )
    .catch((err) => {
      pickerLoadPromise = null;
      throw err;
    });

  return pickerLoadPromise;
}

/**
 * Opens the native Google Drive Picker widget (client-side only, without a developer key).
 */
export async function openGooglePicker(options: {
  accessToken: string;
  mode?: GooglePickerMode;
  title?: string;
}): Promise<GooglePickerResult> {
  const { accessToken, mode = 'spreadsheets', title } = options;
  if (!accessToken) {
    throw new SheetsAuthError(
      'Google authorization required to open Google Picker. Please sign in with Google.',
      401
    );
  }

  await loadGooglePickerApi();
  const pickerApi = window.google?.picker;
  if (!pickerApi) {
    throw new Error('Google Picker API is not available.');
  }

  const pickerOrigin = resolvePickerOrigin();

  return new Promise<GooglePickerResult>((resolve) => {
    const builder = new pickerApi.PickerBuilder();

    if (mode === 'spreadsheets') {
      const sheetsView = new pickerApi.DocsView(pickerApi.ViewId.SPREADSHEETS)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(false);
      builder.addView(sheetsView);
    } else if (mode === 'json_backup') {
      const jsonView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
        .setIncludeFolders(true)
        .setMimeTypes('application/json');
      builder.addView(jsonView);
      builder.addView(pickerApi.ViewId.DOCS);
    } else {
      builder.addView(pickerApi.ViewId.DOCS);
      builder.addView(pickerApi.ViewId.SPREADSHEETS);
    }

    if (title) {
      builder.setTitle(title);
    }

    builder
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setCallback((data: RawPickerResponse) => {
        if (data.action === pickerApi.Action.PICKED) {
          resolve({
            action: 'picked',
            docs: normalizePickedDocs(data.docs),
          });
        } else if (data.action === pickerApi.Action.CANCEL) {
          resolve({ action: 'cancel', docs: [] });
        }
      });

    const picker = builder.build();
    picker.setVisible(true);
  });
}

/**
 * Downloads a text/JSON file picked from Google Drive using the user's OAuth access token.
 */
export async function downloadDriveFileText(
  accessToken: string,
  fileId: string
): Promise<string> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401 || res.status === 403) {
    throw new SheetsAuthError(
      'Google Drive authorization expired or missing permissions. Please sign in with Google again.',
      res.status
    );
  }
  if (!res.ok) {
    throw new Error(`Failed to download file from Google Drive (${res.status}).`);
  }
  return await res.text();
}
