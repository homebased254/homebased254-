import { normalizePhone } from '../types';

export interface PhoneContactEntry {
  id: string;
  name: string;
  phone: string;
  role: 'customer' | 'technician' | 'contact' | 'recent_call';
  location?: string;
  sourceLabel: string;
  lastUsedAt: number;
}

const SAVED_PHONEBOOK_KEY = 'hbe_admin_phonebook_v1';
const RECENT_CALLS_KEY = 'hbe_admin_recent_calls_v1';

export function getSavedPhoneBookContacts(): PhoneContactEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_PHONEBOOK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveContactToPhoneBook(params: {
  name: string;
  phone: string;
  role?: 'customer' | 'technician' | 'contact';
  location?: string;
  sourceLabel?: string;
}): PhoneContactEntry[] {
  const cleanPhone = String(params.phone || '').trim();
  const cleanName = String(params.name || '').trim() || cleanPhone;
  if (!cleanPhone) return getSavedPhoneBookContacts();

  const normNew = normalizePhone(cleanPhone).slice(-9);
  const current = getSavedPhoneBookContacts();
  const filtered = current.filter((c) => {
    const normExisting = normalizePhone(c.phone).slice(-9);
    return normNew ? normExisting !== normNew : c.phone !== cleanPhone;
  });

  const entry: PhoneContactEntry = {
    id: `PB-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
    name: cleanName,
    phone: cleanPhone,
    role: params.role || 'contact',
    location: params.location?.trim() || undefined,
    sourceLabel: params.sourceLabel || 'Saved Phone Book',
    lastUsedAt: Date.now()
  };

  const updated = [entry, ...filtered].slice(0, 500);
  try {
    localStorage.setItem(SAVED_PHONEBOOK_KEY, JSON.stringify(updated));
  } catch {}
  return updated;
}

export function deleteSavedPhoneBookContact(id: string): PhoneContactEntry[] {
  const current = getSavedPhoneBookContacts();
  const updated = current.filter((c) => c.id !== id);
  try {
    localStorage.setItem(SAVED_PHONEBOOK_KEY, JSON.stringify(updated));
  } catch {}
  return updated;
}

export function getRecentCallLogs(): PhoneContactEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_CALLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordRecentCallOrDial(params: {
  name: string;
  phone: string;
  role?: 'customer' | 'technician' | 'contact' | 'recent_call';
  sourceLabel?: string;
  location?: string;
}): PhoneContactEntry[] {
  const cleanPhone = String(params.phone || '').trim();
  if (!cleanPhone || normalizePhone(cleanPhone).length < 7) {
    return getRecentCallLogs();
  }

  const cleanName = String(params.name || '').trim() || cleanPhone;
  const normNew = normalizePhone(cleanPhone).slice(-9);
  const current = getRecentCallLogs();
  const filtered = current.filter((c) => {
    const normExisting = normalizePhone(c.phone).slice(-9);
    return normNew ? normExisting !== normNew : c.phone !== cleanPhone;
  });

  const entry: PhoneContactEntry = {
    id: `RC-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
    name: cleanName,
    phone: cleanPhone,
    role: params.role || 'recent_call',
    location: params.location?.trim() || undefined,
    sourceLabel: params.sourceLabel || 'Recent Dial / Picked',
    lastUsedAt: Date.now()
  };

  const updated = [entry, ...filtered].slice(0, 80);
  try {
    localStorage.setItem(RECENT_CALLS_KEY, JSON.stringify(updated));
  } catch {}
  return updated;
}

export function parseVCardContacts(vcfText: string): { name: string; phone: string }[] {
  const results: { name: string; phone: string }[] = [];
  if (!vcfText || typeof vcfText !== 'string') return results;

  const cards = vcfText.split(/BEGIN:VCARD/i);
  for (const card of cards) {
    if (!card.trim()) continue;
    let name = '';
    const fnMatch = card.match(/^FN(?:;[^:]*)?:(.+)$/im);
    if (fnMatch?.[1]) {
      name = fnMatch[1].replace(/\\,/g, ',').replace(/\\;/g, ' ').trim();
    } else {
      const nMatch = card.match(/^N(?:;[^:]*)?:(.+)$/im);
      if (nMatch?.[1]) {
        const parts = nMatch[1].split(';').map((s) => s.trim()).filter(Boolean);
        name = parts.reverse().join(' ').trim();
      }
    }

    const telRegex = /^TEL(?:;[^:]*)?:(.+)$/gim;
    let telMatch: RegExpExecArray | null;
    while ((telMatch = telRegex.exec(card)) !== null) {
      const rawTel = telMatch[1].replace(/^tel:/i, '').trim();
      if (rawTel && normalizePhone(rawTel).length >= 7) {
        results.push({
          name: name || rawTel,
          phone: rawTel
        });
      }
    }
  }
  return results;
}

export function importVCardContacts(vcfText: string): number {
  const parsed = parseVCardContacts(vcfText);
  if (parsed.length === 0) return 0;

  let current = getSavedPhoneBookContacts();
  const existingKeys = new Set(
    current.map((c) => normalizePhone(c.phone).slice(-9) || c.phone)
  );

  let imported = 0;
  const now = Date.now();
  const newEntries: PhoneContactEntry[] = [];
  for (const item of parsed) {
    const key = normalizePhone(item.phone).slice(-9) || item.phone;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    newEntries.push({
      id: `VCF-${now}-${imported}`,
      name: item.name,
      phone: item.phone,
      role: 'contact',
      sourceLabel: 'Imported Phone Book (.vcf)',
      lastUsedAt: now
    });
    imported += 1;
  }

  if (newEntries.length > 0) {
    current = [...newEntries, ...current].slice(0, 1000);
    try {
      localStorage.setItem(SAVED_PHONEBOOK_KEY, JSON.stringify(current));
    } catch {}
  }
  return imported;
}

export function mergeServerPhoneBookContacts(serverContacts: PhoneContactEntry[]): PhoneContactEntry[] {
  if (!Array.isArray(serverContacts) || serverContacts.length === 0) {
    return getSavedPhoneBookContacts();
  }
  const local = getSavedPhoneBookContacts();
  const byKey = new Map<string, PhoneContactEntry>();
  for (const item of [...serverContacts, ...local]) {
    if (!item?.phone) continue;
    const key = normalizePhone(item.phone).slice(-9) || item.phone;
    const prev = byKey.get(key);
    if (!prev || (item.lastUsedAt || 0) >= (prev.lastUsedAt || 0)) {
      byKey.set(key, item);
    }
  }
  const merged = Array.from(byKey.values()).sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0)).slice(0, 1000);
  try {
    localStorage.setItem(SAVED_PHONEBOOK_KEY, JSON.stringify(merged));
  } catch {}
  return merged;
}

export function mergeServerRecentCalls(serverRecent: PhoneContactEntry[]): PhoneContactEntry[] {
  if (!Array.isArray(serverRecent) || serverRecent.length === 0) {
    return getRecentCallLogs();
  }
  const local = getRecentCallLogs();
  const byKey = new Map<string, PhoneContactEntry>();
  for (const item of [...serverRecent, ...local]) {
    if (!item?.phone) continue;
    const key = normalizePhone(item.phone).slice(-9) || item.phone;
    const prev = byKey.get(key);
    if (!prev || (item.lastUsedAt || 0) >= (prev.lastUsedAt || 0)) {
      byKey.set(key, item);
    }
  }
  const merged = Array.from(byKey.values()).sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0)).slice(0, 100);
  try {
    localStorage.setItem(RECENT_CALLS_KEY, JSON.stringify(merged));
  } catch {}
  return merged;
}

export function parsePhoneContactFromPastedText(rawText: string): { name?: string; phone: string } | null {
  const clean = String(rawText || '').trim();
  if (!clean) return null;

  // Match Kenyan & international numbers formatted with spaces, hyphens, parentheses or +254
  const phoneRegex = /(?:\+?254|0)\s*(?:7|1|[2-6]\d)\d(?:[\s-]*\d){6,8}|\+?\d[\d\s\-()]{7,16}\d/;
  const match = clean.match(phoneRegex);
  if (!match) {
    const fallbackDigits = clean.replace(/\D/g, '');
    if (fallbackDigits.length >= 9 && fallbackDigits.length <= 15) {
      return { phone: fallbackDigits };
    }
    return null;
  }

  const rawMatchedPhone = match[0].trim();
  const phoneDigits = rawMatchedPhone.replace(/[^\d+]/g, '');
  if (phoneDigits.replace(/\D/g, '').length < 7) return null;

  // Extract name from remainder of text if present (e.g. "John Kamau 0712 345 678" or "Mary - +254712345678")
  const remainder = clean
    .replace(match[0], ' ')
    .replace(/[|,:;()\-–—]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const nameCandidate =
    remainder.length >= 2 && /[a-zA-Z]/.test(remainder)
      ? remainder.slice(0, 60)
      : undefined;

  return {
    name: nameCandidate,
    phone: phoneDigits
  };
}

export function isRunningInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function isNativeContactPickerSupported(): boolean {
  try {
    return (
      typeof navigator !== 'undefined' &&
      'contacts' in navigator &&
      typeof (navigator as any).contacts?.select === 'function'
    );
  } catch {
    return false;
  }
}

export function formatKenyanMpesaPhone(rawPhone: string): string {
  const trimmed = String(rawPhone || '').trim();
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('2540') && digits.length >= 13) {
    return `254${digits.slice(4, 13)}`;
  }
  if (digits.startsWith('254') && digits.length >= 12) {
    return digits.slice(0, 12);
  }
  if ((digits.startsWith('07') || digits.startsWith('01')) && digits.length >= 10) {
    return `254${digits.slice(1, 10)}`;
  }
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) {
    return `254${digits}`;
  }
  return trimmed;
}

export async function pickPhoneNumberOnlyFromDeviceContacts(): Promise<{
  supported: boolean;
  blockedByIframe?: boolean;
  cancelledByUser?: boolean;
  phone?: string;
  rawPhone?: string;
  error?: string;
}> {
  if (isRunningInIframe()) {
    return {
      supported: isNativeContactPickerSupported(),
      blockedByIframe: true,
      error:
        'Device Contact Picker is blocked inside embedded frames. Enter the number manually, use Recent / Phone Book, or open in a standalone HTTPS Chrome tab.'
    };
  }

  if (!isNativeContactPickerSupported()) {
    return {
      supported: false,
      error:
        'Native Contact Picker is supported on Android Chrome/Edge over HTTPS. Please enter the phone number manually or choose from Recent / Phone Book.'
    };
  }

  try {
    // Privacy-first: strictly request ONLY ['tel'] and a single contact upon user tap
    const contacts = await (navigator as any).contacts.select(['tel'], { multiple: false });
    if (!Array.isArray(contacts) || contacts.length === 0) {
      return {
        supported: true,
        cancelledByUser: true,
        error: 'No phone number selected from contacts.'
      };
    }

    const first = contacts[0];
    const pickedTel =
      Array.isArray(first?.tel) && first.tel[0]
        ? String(first.tel[0]).trim()
        : '';

    if (!pickedTel) {
      return {
        supported: true,
        error: 'The selected contact does not contain a phone number. Please enter it manually.'
      };
    }

    const formatted = formatKenyanMpesaPhone(pickedTel);
    return {
      supported: true,
      phone: formatted,
      rawPhone: pickedTel
    };
  } catch (err: any) {
    const msg = String(err?.message || '');
    const isSecurityOrFrame =
      err?.name === 'SecurityError' ||
      msg.toLowerCase().includes('top-level') ||
      msg.toLowerCase().includes('frame') ||
      msg.toLowerCase().includes('gesture');
    return {
      supported: true,
      blockedByIframe: isSecurityOrFrame,
      error: isSecurityOrFrame
        ? 'Browser security prevented opening Device Contacts in this window. Please enter the phone number manually or open in a full Chrome tab.'
        : msg || 'Unable to read selected contact phone number. Please enter it manually.'
    };
  }
}

export async function pickFromNativeDevicePhoneBook(): Promise<{
  supported: boolean;
  blockedByIframe?: boolean;
  contact?: { name: string; phone: string };
  error?: string;
}> {
  if (isRunningInIframe()) {
    return {
      supported: isNativeContactPickerSupported(),
      blockedByIframe: true,
      error:
        'Browser security restricts Device Contact Picker inside embedded preview frames. Use "Open Standalone Tab", "Paste Number", or "Import .VCF" below (all synced to Neon).'
    };
  }

  if (!isNativeContactPickerSupported()) {
    return {
      supported: false,
      error:
        'Direct Device Contact Picker is only supported on Android Chrome/Edge top-level tabs. On iPhone/Desktop, use "Paste Number", "Import .VCF", or search the HBElectronics Phone Book below.'
    };
  }

  try {
    const contacts = await (navigator as any).contacts.select(['tel'], { multiple: false });
    if (!Array.isArray(contacts) || contacts.length === 0) {
      return { supported: true, error: 'No contact selected.' };
    }
    const first = contacts[0];
    const pickedPhone =
      Array.isArray(first.tel) && first.tel[0]
        ? formatKenyanMpesaPhone(String(first.tel[0]).trim())
        : '';
    if (!pickedPhone) {
      return { supported: true, error: 'The selected contact has no phone number stored.' };
    }
    return {
      supported: true,
      contact: {
        name: pickedPhone,
        phone: pickedPhone
      }
    };
  } catch (err: any) {
    const msg = String(err?.message || '');
    const isSecurityOrFrame =
      err?.name === 'SecurityError' ||
      msg.toLowerCase().includes('top-level') ||
      msg.toLowerCase().includes('frame') ||
      msg.toLowerCase().includes('gesture');
    return {
      supported: true,
      blockedByIframe: isSecurityOrFrame,
      error: isSecurityOrFrame
        ? 'Browser security prevented opening your device contacts in this frame. Open this page in a top-level browser tab or use Paste Number / Import .VCF below.'
        : msg || 'Could not access device contacts.'
    };
  }
}
