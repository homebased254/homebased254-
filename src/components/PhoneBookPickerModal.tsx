import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  BookUser,
  Clock,
  Search,
  Phone,
  Smartphone,
  Upload,
  Plus,
  X,
  UserCheck,
  Wrench,
  Trash2,
  MapPin,
  CheckCircle2,
  AlertCircle,
  ClipboardPaste,
  ExternalLink
} from 'lucide-react';
import {
  Booking,
  CustomerRecord,
  Technician,
  OfflineReceiptRecord,
  SmsLogEntry,
  ActiveLoggedInUser,
  normalizePhone
} from '../types';
import {
  PhoneContactEntry,
  getSavedPhoneBookContacts,
  saveContactToPhoneBook,
  deleteSavedPhoneBookContact,
  getRecentCallLogs,
  recordRecentCallOrDial,
  parseVCardContacts,
  importVCardContacts,
  mergeServerPhoneBookContacts,
  mergeServerRecentCalls,
  parsePhoneContactFromPastedText,
  isRunningInIframe,
  isNativeContactPickerSupported,
  pickFromNativeDevicePhoneBook
} from '../utils/phoneBook';
import {
  fetchAdminPhoneBookOnServer,
  saveAdminPhoneBookContactsOnServer,
  recordAdminRecentCallOnServer,
  deleteAdminPhoneBookContactOnServer
} from '../utils/session';

interface PhoneBookPickerModalProps {
  isOpen: boolean;
  initialTab: 'recent' | 'phonebook';
  initialPaste?: boolean;
  targetField: 'customer' | 'technician';
  customers: CustomerRecord[];
  technicians: Technician[];
  bookings: Booking[];
  offlineReceipts: OfflineReceiptRecord[];
  smsLogs: SmsLogEntry[];
  loggedInUsers: ActiveLoggedInUser[];
  onSelectContact: (entry: { name: string; phone: string; location?: string }) => void;
  onClose: () => void;
}

export const PhoneBookPickerModal: React.FC<PhoneBookPickerModalProps> = ({
  isOpen,
  initialTab,
  initialPaste = false,
  targetField,
  customers,
  technicians,
  bookings,
  offlineReceipts,
  smsLogs,
  loggedInUsers,
  onSelectContact,
  onClose
}) => {
  const [activeTab, setActiveTab] = useState<'recent' | 'phonebook'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'technician' | 'customer' | 'saved'>('all');
  const [savedContacts, setSavedContacts] = useState<PhoneContactEntry[]>(() => getSavedPhoneBookContacts());
  const [recentCalls, setRecentCalls] = useState<PhoneContactEntry[]>(() => getRecentCallLogs());
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);

  // Quick Add & Smart Paste state
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [showSmartPaste, setShowSmartPaste] = useState(initialPaste);
  const [pasteInputText, setPasteInputText] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactRole, setNewContactRole] = useState<'customer' | 'technician' | 'contact'>(
    targetField === 'technician' ? 'technician' : 'customer'
  );
  const [newContactLocation, setNewContactLocation] = useState('');
  const vcfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setShowSmartPaste(Boolean(initialPaste));
    setStatusNotice(null);
    setNewContactRole(targetField === 'technician' ? 'technician' : 'customer');
    fetchAdminPhoneBookOnServer().then((res) => {
      if (res.success) {
        if (Array.isArray(res.contacts)) {
          setSavedContacts(mergeServerPhoneBookContacts(res.contacts));
        }
        if (Array.isArray(res.recentCalls)) {
          setRecentCalls(mergeServerRecentCalls(res.recentCalls));
        }
      }
    });
  }, [isOpen, initialTab, initialPaste, targetField]);

  // Build deduplicated Recent Calls & Activity list
  const recentEntries = useMemo(() => {
    const map = new Map<string, PhoneContactEntry>();
    const addIfNewer = (entry: PhoneContactEntry) => {
      const digits = normalizePhone(entry.phone);
      if (digits.length < 7) return;
      const key = `${digits.slice(-9)}-${entry.name.trim().toLowerCase()}`;
      const existing = map.get(key);
      if (!existing || entry.lastUsedAt > existing.lastUsedAt) {
        map.set(key, entry);
      }
    };

    for (const rc of recentCalls) {
      addIfNewer(rc);
    }

    for (const r of offlineReceipts) {
      const ts = r.updatedAt || r.createdAt || 0;
      addIfNewer({
        id: `off-cust-${r.id}`,
        name: r.customerName,
        phone: r.customerPhone,
        role: 'customer',
        location: r.customerLocation,
        sourceLabel: `Offline Receipt ${r.receiptNumber}`,
        lastUsedAt: ts
      });
      addIfNewer({
        id: `off-tech-${r.id}`,
        name: r.technicianName,
        phone: r.technicianPhone,
        role: 'technician',
        location: r.customerLocation,
        sourceLabel: `Offline Tech · ${r.receiptNumber}`,
        lastUsedAt: ts - 1
      });
    }

    for (const b of bookings) {
      const ts = b.paidAt || b.createdAt || 0;
      addIfNewer({
        id: `bk-cust-${b.id}`,
        name: b.customerName,
        phone: b.customerPhone,
        role: 'customer',
        location: b.estate,
        sourceLabel: `Booking #${b.id}`,
        lastUsedAt: ts
      });
      if (b.technicianPhone) {
        addIfNewer({
          id: `bk-tech-${b.id}`,
          name: b.technicianName || 'Assigned Technician',
          phone: b.technicianPhone,
          role: 'technician',
          location: b.estate,
          sourceLabel: `Tech on #${b.id}`,
          lastUsedAt: ts - 1
        });
      }
    }

    for (const u of loggedInUsers) {
      addIfNewer({
        id: `log-${u.id}`,
        name: u.name,
        phone: u.phone,
        role: u.role === 'technician' ? 'technician' : 'customer',
        location: u.location,
        sourceLabel: `Logged-in ${u.role}`,
        lastUsedAt: u.loggedInAt || 0
      });
    }

    for (const s of smsLogs) {
      addIfNewer({
        id: `sms-${s.id}`,
        name: s.recipientName || s.recipientPhone,
        phone: s.recipientPhone,
        role: 'recent_call',
        sourceLabel: 'Recent SMS Alert',
        lastUsedAt: s.sentAt || 0
      });
    }

    return Array.from(map.values()).sort((a, b) => b.lastUsedAt - a.lastUsedAt);
  }, [recentCalls, offlineReceipts, bookings, loggedInUsers, smsLogs]);

  // Build searchable Phone Book combining Saved/VCF contacts + Customers + Technicians
  const phoneBookEntries = useMemo(() => {
    const map = new Map<string, PhoneContactEntry>();
    const put = (entry: PhoneContactEntry) => {
      const digits = normalizePhone(entry.phone);
      if (digits.length < 7) return;
      const key = `${digits.slice(-9)}-${entry.name.trim().toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, entry);
      }
    };

    for (const pb of savedContacts) {
      put(pb);
    }
    for (const c of customers) {
      put({
        id: `cust-${c.id}`,
        name: c.name,
        phone: c.phone,
        role: 'customer',
        location: c.estate,
        sourceLabel: 'Platform Customer',
        lastUsedAt: c.lastLoginAt || c.registeredAt || 0
      });
    }
    for (const t of technicians) {
      put({
        id: `tech-${t.id}`,
        name: t.name,
        phone: t.phone,
        role: 'technician',
        location: t.estate || t.location,
        sourceLabel: 'Registered Technician',
        lastUsedAt: t.registeredAt || 0
      });
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [savedContacts, customers, technicians]);

  const filteredList = useMemo(() => {
    const source = activeTab === 'recent' ? recentEntries : phoneBookEntries;
    const q = searchQuery.trim().toLowerCase();
    const qDigits = normalizePhone(searchQuery);

    return source.filter((item) => {
      if (activeTab === 'phonebook' && roleFilter !== 'all') {
        if (roleFilter === 'saved' && item.role !== 'contact' && !item.sourceLabel.includes('Phone Book')) {
          return false;
        }
        if (roleFilter === 'customer' && item.role !== 'customer') return false;
        if (roleFilter === 'technician' && item.role !== 'technician') return false;
      }

      if (!q) return true;
      const matchesText =
        item.name.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        (item.location || '').toLowerCase().includes(q) ||
        item.sourceLabel.toLowerCase().includes(q);
      const matchesDigits = qDigits.length >= 3 && normalizePhone(item.phone).includes(qDigits);
      return matchesText || matchesDigits;
    });
  }, [activeTab, recentEntries, phoneBookEntries, searchQuery, roleFilter]);

  if (!isOpen) return null;

  const handlePickEntry = (entry: PhoneContactEntry) => {
    const recentPayload = {
      name: entry.name,
      phone: entry.phone,
      role: entry.role,
      location: entry.location,
      sourceLabel: `Filled ${targetField === 'technician' ? 'Technician' : 'Customer'} Receipt`
    };
    const updatedRecent = recordRecentCallOrDial(recentPayload);
    setRecentCalls(updatedRecent);
    recordAdminRecentCallOnServer(recentPayload);
    onSelectContact({
      name: entry.name,
      phone: entry.phone,
      location: entry.location
    });
    onClose();
  };

  const handleOpenNativeContacts = async () => {
    setStatusNotice(null);
    const res = await pickFromNativeDevicePhoneBook();
    if (res.contact) {
      const contactPayload = {
        name: res.contact.name,
        phone: res.contact.phone,
        role: (targetField === 'technician' ? 'technician' : 'customer') as 'customer' | 'technician',
        sourceLabel: 'Device Phone Book'
      };
      const updated = saveContactToPhoneBook(contactPayload);
      setSavedContacts(updated);
      saveAdminPhoneBookContactsOnServer([contactPayload]);
      recordRecentCallOrDial(contactPayload);
      recordAdminRecentCallOnServer(contactPayload);
      onSelectContact({ name: res.contact.name, phone: res.contact.phone });
      onClose();
    } else if (res.error) {
      setStatusNotice({ type: 'info', message: res.error });
      if (res.blockedByIframe) {
        setShowSmartPaste(true);
      }
    }
  };

  const handleOneTapClipboardPaste = async () => {
    setStatusNotice(null);
    setShowSmartPaste(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        const clip = await navigator.clipboard.readText();
        if (clip && clip.trim()) {
          setPasteInputText(clip.trim());
          const parsed = parsePhoneContactFromPastedText(clip);
          if (parsed) {
            setStatusNotice({
              type: 'success',
              message: `Detected number ${parsed.phone}${parsed.name ? ` (${parsed.name})` : ''} from clipboard. Tap "Use This Number" below.`
            });
          }
          return;
        }
      }
    } catch {
      // Clipboard API restricted in iframe / iOS — user can paste right into the focused box below
    }
    setStatusNotice({
      type: 'info',
      message: 'Long-press or Ctrl+V inside the box below to paste any number or WhatsApp contact text.'
    });
  };

  const handleApplyPastedContact = (saveToPhoneBookToo: boolean) => {
    const parsed = parsePhoneContactFromPastedText(pasteInputText);
    if (!parsed) {
      setStatusNotice({
        type: 'error',
        message: 'No phone number found in pasted text. Paste a number like 0712 345 678 or "Name 0712345678".'
      });
      return;
    }

    const pickedName = parsed.name || '';
    if (saveToPhoneBookToo) {
      const savePayload = {
        name: pickedName || parsed.phone,
        phone: parsed.phone,
        role: (targetField === 'technician' ? 'technician' : 'customer') as 'customer' | 'technician',
        sourceLabel: 'Pasted Contact'
      };
      setSavedContacts(saveContactToPhoneBook(savePayload));
      saveAdminPhoneBookContactsOnServer([savePayload]);
    }
    const recentPayload = {
      name: pickedName || parsed.phone,
      phone: parsed.phone,
      role: (targetField === 'technician' ? 'technician' : 'customer') as 'customer' | 'technician',
      sourceLabel: 'Pasted Number'
    };
    setRecentCalls(recordRecentCallOrDial(recentPayload));
    recordAdminRecentCallOnServer(recentPayload);

    onSelectContact({
      name: pickedName,
      phone: parsed.phone
    });
    setPasteInputText('');
    setShowSmartPaste(false);
    onClose();
  };

  const handleVcfFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = importVCardContacts(text);
      const parsedAll = parseVCardContacts(text).slice(0, 500).map((item) => ({
        name: item.name,
        phone: item.phone,
        role: 'contact' as const,
        sourceLabel: 'Imported Phone Book (.vcf)'
      }));
      if (parsedAll.length > 0) {
        saveAdminPhoneBookContactsOnServer(parsedAll).then((srv) => {
          if (srv.success && Array.isArray(srv.contacts)) {
            setSavedContacts(mergeServerPhoneBookContacts(srv.contacts));
          }
        });
      }
      setSavedContacts(getSavedPhoneBookContacts());
      setActiveTab('phonebook');
      setStatusNotice({
        type: count > 0 ? 'success' : 'info',
        message:
          count > 0
            ? `Imported ${count} phone contact${count > 1 ? 's' : ''} from "${file.name}" into your searchable Neon Phone Book.`
            : 'No new phone numbers found in that .vcf file (existing duplicates skipped).'
      });
    } catch {
      setStatusNotice({ type: 'error', message: 'Failed to read the .vcf contacts file.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleQuickSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContactPhone.trim()) return;
    const payload = {
      name: newContactName.trim() || newContactPhone.trim(),
      phone: newContactPhone.trim(),
      role: newContactRole,
      location: newContactLocation.trim() || undefined,
      sourceLabel: 'Saved Phone Book'
    };
    const updated = saveContactToPhoneBook(payload);
    setSavedContacts(updated);
    saveAdminPhoneBookContactsOnServer([payload]);
    setStatusNotice({
      type: 'success',
      message: `Saved "${payload.name}" to Neon Admin Phone Book.`
    });
    setNewContactName('');
    setNewContactPhone('');
    setNewContactLocation('');
    setShowQuickAdd(false);
  };

  const nativeSupported = isNativeContactPickerSupported();
  const inIframe = isRunningInIframe();
  const parsedPreview = useMemo(() => parsePhoneContactFromPastedText(pasteInputText), [pasteInputText]);
  const currentTabUrl = typeof window !== 'undefined' ? window.location.href : 'https://hbelectronics.co.ke';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-slate-900 border-2 border-orange-500/60 rounded-3xl shadow-2xl overflow-hidden text-white flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-orange-600 via-orange-500 to-purple-800 px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center">
              <BookUser className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-orange-100">
                Filling {targetField === 'technician' ? 'Offline Technician Number' : 'Customer M-Pesa Number'}
              </div>
              <h3 className="text-base sm:text-lg font-black text-white">
                Phone Book &amp; Recent Call Numbers
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            aria-label="Close phone book picker"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="p-3 sm:px-5 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('recent')}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeTab === 'recent'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Recent Calls ({recentEntries.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('phonebook')}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeTab === 'phonebook'
                  ? 'bg-purple-700 text-white shadow-md'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <BookUser className="w-3.5 h-3.5" />
              <span>Phone Book ({phoneBookEntries.length})</span>
            </button>
          </div>

          {/* Paste Number + Device Contacts (Iframe-Safe) + VCF Import + Quick Add */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleOneTapClipboardPaste}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white border border-amber-400/50 text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer"
              title="Paste a phone number or contact copied from your phone's Recent Calls or WhatsApp"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste Number</span>
            </button>

            {inIframe ? (
              <a
                href={currentTabUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold flex items-center gap-1.5"
                title="Browsers block Device Contact Picker inside preview frames. Open in a full browser tab to pick directly from Android Phone Contacts."
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Tab for Contacts</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={handleOpenNativeContacts}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer border ${
                  nativeSupported
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/50'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }`}
                title="Open native device contacts picker (supported on Android Chrome)"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Device Contacts</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => vcfInputRef.current?.click()}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-orange-300 border border-orange-500/40 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              title="Import contacts exported as .vcf from your phone or Google Contacts (saved to Neon)"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import .VCF</span>
            </button>
            <input
              ref={vcfInputRef}
              type="file"
              accept=".vcf,.vcard,text/vcard"
              onChange={handleVcfFileUpload}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => setShowQuickAdd((prev) => !prev)}
              className="px-3 py-1.5 rounded-xl bg-purple-900/70 hover:bg-purple-800 text-purple-100 border border-purple-500/40 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Browser Security Notice Banner when running inside preview iframe */}
        {inIframe && (
          <div className="mx-4 mt-2.5 px-3 py-2 rounded-xl bg-purple-950/70 border border-purple-500/40 text-[11px] text-purple-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span>
              <strong>Preview Security Note:</strong> Browsers block phone OS contacts &amp; call logs inside embedded frames. Use <strong>Paste Number</strong>, search all <strong>Customers &amp; Techs</strong> below, or <strong>Import .VCF</strong> (syncs to Neon).
            </span>
            <a
              href={currentTabUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Open Full Tab</span>
            </a>
          </div>
        )}

        {/* Smart Paste Box (Works 100% of browsers with zero security blocks) */}
        {showSmartPaste && (
          <div className="mx-4 mt-3 p-3.5 rounded-2xl bg-amber-950/40 border border-amber-500/40 space-y-2.5 text-xs shrink-0">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-300 flex items-center gap-1.5">
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Paste from Phone Call Log, SMS, or WhatsApp</span>
              </span>
              <button
                type="button"
                onClick={() => setShowSmartPaste(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              value={pasteInputText}
              onChange={(e) => setPasteInputText(e.target.value)}
              placeholder='Paste here (e.g. "Mary Wanjiru 0712 345 678" or "+254722111222")'
              className="w-full px-3 py-2 bg-slate-950 border border-amber-500/50 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-amber-400"
            />
            {parsedPreview && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 px-3 py-2 rounded-xl border border-emerald-500/40">
                <div className="text-[11px]">
                  Detected:{' '}
                  {parsedPreview.name && <strong className="text-white mr-2">{parsedPreview.name}</strong>}
                  <span className="font-mono font-bold text-emerald-400">{parsedPreview.phone}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleApplyPastedContact(false)}
                    className="px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-extrabold text-[11px] cursor-pointer"
                  >
                    Use Number
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPastedContact(true)}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[11px] cursor-pointer"
                  >
                    Save &amp; Use
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Status Notice */}
        {statusNotice && (
          <div
            className={`mx-4 mt-3 p-2.5 rounded-xl text-xs flex items-start gap-2 shrink-0 border ${
              statusNotice.type === 'success'
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                : statusNotice.type === 'error'
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                : 'bg-sky-500/20 border-sky-500/40 text-sky-200'
            }`}
          >
            {statusNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
            )}
            <span className="flex-1 leading-relaxed">{statusNotice.message}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Add Contact Inline Panel */}
        {showQuickAdd && (
          <form
            onSubmit={handleQuickSaveContact}
            className="mx-4 mt-3 p-3.5 rounded-2xl bg-slate-800/90 border border-purple-500/40 space-y-2.5 text-xs shrink-0"
          >
            <div className="font-bold text-orange-300">Save New Number to Neon Phone Book</div>
            <div className="grid sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Name *"
                required
                value={newContactName}
                onChange={(e) => setNewContactName(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
              <input
                type="tel"
                placeholder="Phone (07...) *"
                required
                value={newContactPhone}
                onChange={(e) => setNewContactPhone(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono"
              />
              <select
                value={newContactRole}
                onChange={(e) => setNewContactRole(e.target.value as any)}
                className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white"
              >
                <option value="customer">Customer</option>
                <option value="technician">Offline Technician</option>
                <option value="contact">General Contact</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Estate / Location (optional)"
                value={newContactLocation}
                onChange={(e) => setNewContactLocation(e.target.value)}
                className="flex-1 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-bold cursor-pointer"
              >
                Save Contact
              </button>
            </div>
          </form>
        )}

        {/* Search & Filter Row */}
        <div className="p-3 sm:px-5 space-y-2 shrink-0">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'recent'
                  ? 'Search recent calls, dialed numbers, or names...'
                  : 'Search phone book by name, 07... number, or estate...'
              }
              className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-400 focus:outline-none focus:border-orange-500"
            />
          </div>

          {activeTab === 'phonebook' && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {[
                { key: 'all', label: 'All Contacts' },
                { key: 'customer', label: 'Customers' },
                { key: 'technician', label: 'Technicians' },
                { key: 'saved', label: `Saved & Imported (${savedContacts.length})` }
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setRoleFilter(f.key as any)}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    roleFilter === f.key
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Contacts / Recent List */}
        <div className="flex-1 overflow-y-auto px-4 pb-5 space-y-2">
          {filteredList.length === 0 ? (
            <div className="text-center py-10 bg-slate-800/40 rounded-2xl border border-slate-800 text-xs text-slate-400 space-y-2">
              <Phone className="w-8 h-8 mx-auto text-slate-600" />
              <div className="font-bold text-slate-200">No matching contacts or recent calls found</div>
              <p className="max-w-sm mx-auto">
                Try another search term, click <strong>Device Contacts</strong> (Android Chrome), or click{' '}
                <strong>Import .VCF</strong> to load your phone contacts.
              </p>
            </div>
          ) : (
            filteredList.slice(0, 120).map((entry) => {
              const isSavedManual = savedContacts.some((s) => s.id === entry.id);
              return (
                <div
                  key={`${entry.id}-${entry.phone}`}
                  className="bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 hover:border-orange-500/60 rounded-2xl p-3 flex items-center justify-between gap-3 transition-all"
                >
                  <button
                    type="button"
                    onClick={() => handlePickEntry(entry)}
                    className="flex-1 text-left flex items-center gap-3 cursor-pointer min-w-0"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        entry.role === 'technician'
                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                          : entry.role === 'customer'
                          ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      }`}
                    >
                      {entry.role === 'technician' ? (
                        <Wrench className="w-4 h-4" />
                      ) : entry.role === 'customer' ? (
                        <UserCheck className="w-4 h-4" />
                      ) : (
                        <Phone className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-xs sm:text-sm truncate">
                          {entry.name}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-300 font-semibold">
                          {entry.sourceLabel}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs mt-0.5">
                        <span className="font-mono font-bold text-sky-400">{entry.phone}</span>
                        {entry.location && (
                          <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 text-orange-400 shrink-0" />
                            {entry.location}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isSavedManual && (
                      <button
                        type="button"
                        onClick={() => {
                          setSavedContacts(deleteSavedPhoneBookContact(entry.id));
                          deleteAdminPhoneBookContactOnServer(entry.id);
                        }}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer"
                        title="Remove saved contact"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handlePickEntry(entry)}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-orange-600 to-purple-700 hover:from-orange-500 hover:to-purple-600 text-white text-xs font-extrabold cursor-pointer shadow-sm"
                    >
                      Use Number
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default PhoneBookPickerModal;
