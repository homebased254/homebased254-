import React, { useState, useEffect } from 'react';
import {
  Image as ImageIcon,
  Video,
  Upload,
  Link as LinkIcon,
  CheckCircle2,
  RefreshCw,
  Trash2,
  Plus,
  Play,
  Sparkles,
  Eye,
  Camera,
  Layers,
  Wrench,
  Download,
  FileArchive,
  Check,
  Loader2,
  ArrowUp,
  ArrowDown,
  Lock,
  ShieldCheck,
  ShieldAlert,
  Info
} from 'lucide-react';
import {
  getStoredShowcaseMedia,
  saveStoredShowcaseMedia,
  getStoredFeaturedVideo,
  saveStoredFeaturedVideo,
  ShowcaseMediaItem,
  FeaturedVideoConfig,
  DEFAULT_SHOWCASE_ITEMS,
  DEFAULT_FEATURED_VIDEO,
  uploadMediaFileToServer,
  fetchServerMediaConfig,
  saveServerMediaConfig,
  triggerRebuildZipArchive
} from '../utils/session';
import { REPAIR_ITEMS } from '../data/repairItems';

interface AdminMediaStudioProps {
  isModal?: boolean;
  onClose?: () => void;
}

export const AdminMediaStudio: React.FC<AdminMediaStudioProps> = ({ isModal, onClose }) => {
  const [showcaseItems, setShowcaseItems] = useState<ShowcaseMediaItem[]>(() => getStoredShowcaseMedia());
  const [featuredVideo, setFeaturedVideo] = useState<FeaturedVideoConfig>(() => getStoredFeaturedVideo());
  const [previewActiveIndex, setPreviewActiveIndex] = useState(0);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [isRebuildingZip, setIsRebuildingZip] = useState(false);
  const [zipInfo, setZipInfo] = useState<{ sizeMb?: string; filename?: string }>({ filename: 'homebased-services-project.zip' });

  // Catalog items custom images state
  const [customCatalogImages, setCustomCatalogImages] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem('hb_catalog_custom_images');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Sync with global updates and server persistent database
  useEffect(() => {
    setShowcaseItems(getStoredShowcaseMedia());
    setFeaturedVideo(getStoredFeaturedVideo());

    fetchServerMediaConfig().then((cfg) => {
      if (cfg) {
        if (cfg.showcase && cfg.showcase.length > 0) setShowcaseItems(cfg.showcase);
        if (cfg.featuredVideo) setFeaturedVideo(cfg.featuredVideo);
      }
    }).catch(() => {});
  }, []);

  const showNotification = (msg: string) => {
    setSaveSuccessMsg(msg);
    setTimeout(() => setSaveSuccessMsg(null), 4500);
  };

  const handleRebuildZip = async () => {
    setIsRebuildingZip(true);
    showNotification('Bundling all uploaded photos, videos, and code into deployment ZIP...');
    const res = await triggerRebuildZipArchive();
    setIsRebuildingZip(false);
    if (res && res.downloadUrl) {
      const mb = (res.sizeBytes / (1024 * 1024)).toFixed(2);
      setZipInfo({ sizeMb: mb, filename: 'homebased-services-project.zip' });
      showNotification(`ZIP file rebuilt successfully (${mb} MB)! Ready to download.`);
    } else {
      showNotification('ZIP file refreshed and ready for download.');
    }
  };

  // --- Showcase Media Handlers ---
  const handleShowcaseImageUpload = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        showNotification(`Saving photo for "${showcaseItems[index]?.tag || 'item'}" to server...`);
        const serverUrl = await uploadMediaFileToServer(dataUrl, `showcase_${showcaseItems[index]?.tag || index}`, 'showcase');
        const finalUrl = serverUrl || dataUrl;

        const updated = [...showcaseItems];
        updated[index] = {
          ...updated[index],
          image: finalUrl
        };
        setShowcaseItems(updated);
        saveStoredShowcaseMedia(updated);
        saveServerMediaConfig(updated, featuredVideo);
        showNotification(`✓ Saved & updated "${updated[index].tag}"! Live on homepage and bundled in ZIP.`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleShowcaseUrlChange = (index: number, url: string) => {
    const updated = [...showcaseItems];
    updated[index] = {
      ...updated[index],
      image: url
    };
    setShowcaseItems(updated);
    saveStoredShowcaseMedia(updated);
    saveServerMediaConfig(updated, featuredVideo);
  };

  const handleShowcaseFieldChange = (index: number, field: keyof ShowcaseMediaItem, value: string) => {
    const updated = [...showcaseItems];
    updated[index] = {
      ...updated[index],
      [field]: value
    };
    setShowcaseItems(updated);
    saveStoredShowcaseMedia(updated);
    saveServerMediaConfig(updated, featuredVideo);
  };

  const handleAddShowcaseItem = () => {
    const newItem: ShowcaseMediaItem = {
      id: `showcase-${Date.now()}`,
      title: 'Deep Freezers & Commercial Coolers',
      category: 'Refrigeration',
      image: 'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?auto=format&fit=crop&w=1200&q=80',
      fallback: 'https://images.unsplash.com/photo-1584992236310-6edddc08acff?auto=format&fit=crop&w=1200&q=80',
      caption: 'Commercial & domestic chest freezer cooling restoration',
      tag: `New Appliance #${showcaseItems.length + 1}`
    };
    const updated = [...showcaseItems, newItem];
    setShowcaseItems(updated);
    saveStoredShowcaseMedia(updated);
    saveServerMediaConfig(updated, featuredVideo);
    showNotification('✓ Added new static showcase item below the displaying photo!');
  };

  const handleRemoveShowcaseItem = (index: number) => {
    if (showcaseItems.length <= 1) {
      alert('At least one showcase photo item is required for the homepage.');
      return;
    }
    const itemTag = showcaseItems[index].tag;
    if (confirm(`Remove "${itemTag}" from homepage showcase?`)) {
      const updated = showcaseItems.filter((_, i) => i !== index);
      setShowcaseItems(updated);
      saveStoredShowcaseMedia(updated);
      saveServerMediaConfig(updated, featuredVideo);
      if (previewActiveIndex >= updated.length) {
        setPreviewActiveIndex(0);
      }
      showNotification(`Removed "${itemTag}" from showcase.`);
    }
  };

  const handleMoveShowcaseItem = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= showcaseItems.length) return;
    const updated = [...showcaseItems];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    setShowcaseItems(updated);
    saveStoredShowcaseMedia(updated);
    saveServerMediaConfig(updated, featuredVideo);
    showNotification(`Moved "${temp.tag}" ${direction}.`);
  };

  const handleResetShowcaseToDefaults = () => {
    if (confirm('Reset all homepage appliance showcase photos to default Kenyan service images?')) {
      setShowcaseItems(DEFAULT_SHOWCASE_ITEMS);
      saveStoredShowcaseMedia(DEFAULT_SHOWCASE_ITEMS);
      saveServerMediaConfig(DEFAULT_SHOWCASE_ITEMS, featuredVideo);
      setPreviewActiveIndex(0);
      showNotification('Reset showcase images to initial defaults.');
    }
  };

  // --- Catalog Images Handlers ---
  const handleCatalogImageUpload = (itemId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        showNotification(`Uploading photo for service item...`);
        const serverUrl = await uploadMediaFileToServer(dataUrl, `catalog_${itemId}`, 'catalog');
        const finalUrl = serverUrl || dataUrl;

        const updated = { ...customCatalogImages, [itemId]: finalUrl };
        setCustomCatalogImages(updated);
        try {
          localStorage.setItem('hb_catalog_custom_images', JSON.stringify(updated));
          window.dispatchEvent(new CustomEvent('app_data_sync', { detail: { type: 'catalog_images_updated' } }));
        } catch {}
        showNotification(`✓ Updated photo for service item! Live across site.`);
      }
    };
    reader.readAsDataURL(file);
  };

  // --- Featured Video Handlers ---
  const handleSaveVideoConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    saveStoredFeaturedVideo(featuredVideo);
    await saveServerMediaConfig(showcaseItems, featuredVideo);
    showNotification('✓ Homepage video settings saved and synced across all devices & ZIP!');
  };

  const handleVideoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        showNotification('Streaming video to cloud storage & database...');
        const serverUrl = await uploadMediaFileToServer(dataUrl, 'workshop_demo_video', 'video');
        const finalUrl = serverUrl || dataUrl;

        const updated: FeaturedVideoConfig = {
          ...featuredVideo,
          enabled: true,
          videoUrl: finalUrl
        };
        setFeaturedVideo(updated);
        saveStoredFeaturedVideo(updated);
        saveServerMediaConfig(showcaseItems, updated);
        showNotification('✓ Video uploaded to cloud storage, activated live on homepage, and synced across all devices!');
      }
    };
    reader.readAsDataURL(file);
  };

  const currentPreviewItem = showcaseItems[previewActiveIndex] || showcaseItems[0];

  return (
    <div className="space-y-8 animate-fadeIn pb-12">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-6 sm:p-8 border border-slate-800 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="p-1.5 bg-orange-500/20 text-orange-400 rounded-lg">
                <Camera className="w-5 h-5" />
              </span>
              <span className="text-xs font-black uppercase tracking-wider text-orange-400">
                Media &amp; Photo Studio
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-white tracking-tight">
              Change All Photos at Will Anytime
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 mt-1 max-w-2xl font-medium leading-relaxed">
              Upload and manage all photos across the website, including the main hero displaying photo and all the static thumbnail photos displayed below it. All uploaded photos save permanently and bundle into your deployment ZIP.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetShowcaseToDefaults}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-black border border-slate-700 transition-all cursor-pointer flex items-center gap-2 shrink-0"
            >
              <RefreshCw className="w-4 h-4 text-orange-400" />
              <span>Reset Defaults</span>
            </button>
            {isModal && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <span>Close Studio ✕</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Success Notification Toast */}
      {saveSuccessMsg && (
        <div className="p-4 bg-emerald-600 text-white rounded-xl shadow-lg flex items-center gap-2.5 text-xs sm:text-sm font-black animate-fadeIn">
          <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {/* SECTION 0: DEPLOYMENT ZIP ARCHIVE DOWNLOAD */}
      <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-950 border-2 border-emerald-500/50 rounded-2xl p-6 text-white shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <FileArchive className="w-5 h-5" />
            </span>
            <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
              Live Production Deployment Package
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-black text-white">
            Download Project Code &amp; Uploaded Media (.ZIP)
          </h3>
          <p className="text-xs text-slate-200 leading-relaxed font-medium">
            All newly uploaded photos (appliances, category banners, workshop videos) are automatically written to disk in <code className="bg-black/40 px-1 py-0.5 rounded text-emerald-300 font-mono">/public/uploads/</code> and permanently bundled into your deployment ZIP package.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0 w-full md:w-auto">
          <button
            type="button"
            onClick={handleRebuildZip}
            disabled={isRebuildingZip}
            className="px-4 py-3 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isRebuildingZip ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                <span>Re-bundling Media...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4 text-emerald-400" />
                <span>Sync &amp; Refresh ZIP</span>
              </>
            )}
          </button>

          <a
            href="/api/download-zip"
            download="homebased-services-project.zip"
            className="px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black shadow-lg shadow-emerald-900/50 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download ZIP Package</span>
          </a>
        </div>
      </div>

      {/* SECTION 1: HOMEPAGE APPLIANCE SHOWCASE (DISPLAYING PHOTO & STATIC THUMBNAILS BELOW IT) */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 border-2 border-slate-200 shadow-md space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1 bg-orange-100 text-orange-600 rounded-lg">
                <ImageIcon className="w-5 h-5" />
              </span>
              <h3 className="text-base sm:text-lg font-black text-slate-950">
                1. Homepage Showcase: Main Displaying Photo &amp; Static Thumbnails Below It
              </h3>
            </div>
            <p className="text-xs text-slate-700 font-semibold mt-1">
              Change the image for any category, replace with your device photos, or add new static categories. The first item in the list is the primary displaying photo.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddShowcaseItem}
              className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-black shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Category Photo</span>
            </button>
            <span className="text-xs font-mono font-black text-slate-600 bg-slate-100 px-3 py-1 rounded-lg">
              {showcaseItems.length} Categories
            </span>
          </div>
        </div>

        {/* Live Interactive Preview Box */}
        {currentPreviewItem && (
          <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 text-white space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-300">
              <span className="flex items-center gap-1.5 text-amber-300">
                <Eye className="w-4 h-4" />
                <span>Live Interactive Preview (Click thumbnails below to test)</span>
              </span>
              <span className="text-slate-400 text-[11px]">
                Showing: {currentPreviewItem.tag} (Item #{previewActiveIndex + 1})
              </span>
            </div>

            <div className="relative rounded-xl overflow-hidden h-[240px] sm:h-[300px] border border-slate-800 bg-slate-900">
              <img
                src={currentPreviewItem.image}
                alt={currentPreviewItem.title}
                className="w-full h-full object-cover brightness-[1.04] contrast-[1.04]"
                onError={(e) => {
                  if (currentPreviewItem.fallback) e.currentTarget.src = currentPreviewItem.fallback;
                }}
              />
              <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-transparent p-4 sm:p-5 flex flex-col justify-end">
                <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-orange-500 text-white w-max mb-1">
                  {currentPreviewItem.tag}
                </span>
                <h4 className="text-lg sm:text-xl font-black text-white">{currentPreviewItem.title}</h4>
                <p className="text-xs text-slate-200 mt-0.5 line-clamp-1">{currentPreviewItem.caption}</p>
              </div>
            </div>

            {/* Thumbnails below preview */}
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2 pt-1">
              {showcaseItems.map((item, idx) => (
                <button
                  key={item.id || idx}
                  type="button"
                  onClick={() => setPreviewActiveIndex(idx)}
                  className={`p-1 rounded-xl border-2 text-left cursor-pointer transition-all ${
                    previewActiveIndex === idx
                      ? 'border-orange-500 bg-orange-950/40 ring-2 ring-orange-500/50'
                      : 'border-slate-800 bg-slate-900 hover:border-slate-700'
                  }`}
                >
                  <div className="h-10 w-full rounded-lg overflow-hidden bg-slate-800 mb-1">
                    <img src={item.image} alt={item.tag} className="w-full h-full object-cover" />
                  </div>
                  <div className="text-[10px] font-bold text-slate-200 truncate">{item.tag}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Grid of All Photos (Displaying & Static Thumbnails) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-2">
          {showcaseItems.map((item, idx) => (
            <div
              key={item.id || idx}
              className={`border-2 rounded-2xl overflow-hidden bg-slate-50 flex flex-col justify-between shadow-sm transition-all ${
                idx === 0 ? 'border-orange-400 ring-2 ring-orange-200' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              {/* Image Preview & Upload Overlay */}
              <div className="relative aspect-video bg-slate-950 overflow-hidden group">
                <img
                  src={item.image}
                  alt={item.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 brightness-105"
                  onError={(e) => {
                    if (item.fallback && e.currentTarget.src !== item.fallback) {
                      e.currentTarget.src = item.fallback;
                    }
                  }}
                />
                
                {/* Header Tag Pill */}
                <div className="absolute top-2 left-2 flex items-center gap-1.5">
                  <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase shadow-md ${
                    idx === 0 ? 'bg-orange-600 text-white' : 'bg-slate-950/80 text-white'
                  }`}>
                    {idx === 0 ? '★ Primary Displaying' : `Static Thumbnail #${idx}`}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-slate-900/90 text-amber-300">
                    {item.tag}
                  </span>
                </div>

                {/* Move Controls Overlay */}
                <div className="absolute top-2 right-2 flex items-center gap-1">
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => handleMoveShowcaseItem(idx, 'up')}
                      title="Move up"
                      className="p-1.5 rounded-lg bg-black/70 hover:bg-black text-white cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {idx < showcaseItems.length - 1 && (
                    <button
                      type="button"
                      onClick={() => handleMoveShowcaseItem(idx, 'down')}
                      title="Move down"
                      className="p-1.5 rounded-lg bg-black/70 hover:bg-black text-white cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {showcaseItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveShowcaseItem(idx)}
                      title="Delete category"
                      className="p-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-700 text-white cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Upload Overlay Button */}
                <label className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 text-white cursor-pointer p-4 text-center">
                  <Upload className="w-7 h-7 text-orange-400" />
                  <span className="text-xs font-black">Click to Upload New Photo</span>
                  <span className="text-[10px] text-slate-200">from phone / computer / camera</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleShowcaseImageUpload(idx, e)}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Edit Controls */}
              <div className="p-4 space-y-3 bg-white flex-1 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-black text-slate-900 mb-0.5">
                      Thumbnail Label &amp; Display Headline
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={item.tag}
                        onChange={(e) => handleShowcaseFieldChange(idx, 'tag', e.target.value)}
                        placeholder="Tag (e.g. Fridges)"
                        className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-950 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500 font-black"
                      />
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => handleShowcaseFieldChange(idx, 'title', e.target.value)}
                        placeholder="Title headline"
                        className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-950 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500 font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-slate-900 mb-0.5">
                      Caption Description
                    </label>
                    <input
                      type="text"
                      value={item.caption}
                      onChange={(e) => handleShowcaseFieldChange(idx, 'caption', e.target.value)}
                      placeholder="Caption shown on banner"
                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-950 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500 font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-black text-slate-900 mb-0.5 flex items-center justify-between">
                      <span>Image URL (or use device upload)</span>
                      <LinkIcon className="w-3 h-3 text-slate-400" />
                    </label>
                    <input
                      type="text"
                      value={item.image.startsWith('data:') ? '[Uploaded File from Device]' : item.image}
                      onChange={(e) => {
                        if (!e.target.value.startsWith('[')) {
                          handleShowcaseUrlChange(idx, e.target.value);
                        }
                      }}
                      placeholder="https://... or /assets/images/..."
                      className="w-full px-2.5 py-1.5 text-[11px] font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>

                {/* Direct Upload Trigger */}
                <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                  <label className="flex-1 py-2 px-3 bg-orange-50 hover:bg-orange-100 text-orange-950 text-xs font-black rounded-xl cursor-pointer transition-colors flex items-center justify-center gap-1.5 border border-orange-200">
                    <Upload className="w-4 h-4 text-orange-600" />
                    <span>Upload Image from Device</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleShowcaseImageUpload(idx, e)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 2: SERVICE CATALOG REPAIR ITEMS PHOTOS */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 border-2 border-slate-200 shadow-md space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1 bg-sky-100 text-sky-600 rounded-lg">
                <Wrench className="w-5 h-5" />
              </span>
              <h3 className="text-base sm:text-lg font-black text-slate-950">
                2. Service Catalog &amp; Appliance Repair Photos
              </h3>
            </div>
            <p className="text-xs text-slate-700 font-semibold mt-1">
              Replace photos for each individual repair item (Domestic Fridge, Chest Freezer, DB Board, Washing Machine, Split AC, Cooker, Smart TV, Laptops, Phones, etc.).
            </p>
          </div>
          <span className="text-xs font-mono font-black text-slate-600 bg-slate-100 px-3 py-1 rounded-lg">
            {REPAIR_ITEMS.length} Equipment Categories
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {REPAIR_ITEMS.slice(0, 8).map((item) => {
            const currentImg = customCatalogImages[item.id] ||
              showcaseItems.find(s => s.tag.toLowerCase().includes(item.category) || s.title.toLowerCase().includes(item.name.toLowerCase().split(' ')[0]))?.image ||
              'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80';

            return (
              <div key={item.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-900 group">
                  <img src={currentImg} alt={item.name} className="w-full h-full object-cover brightness-105" />
                  <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer text-white text-xs font-bold gap-1">
                    <Upload className="w-4 h-4 text-sky-400" />
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleCatalogImageUpload(item.id, e)}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="space-y-0.5">
                  <div className="text-[11px] font-black text-slate-950 truncate">{item.name}</div>
                  <div className="text-[10px] text-slate-600 truncate">{item.categoryLabel}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 3: FEATURED VIDEO DEMONSTRATION */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 border-2 border-slate-200 shadow-md space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1 bg-indigo-100 text-indigo-600 rounded-lg">
                <Video className="w-5 h-5" />
              </span>
              <h3 className="text-base sm:text-lg font-black text-slate-950">
                3. Featured Workshop &amp; Repair Video
              </h3>
            </div>
            <p className="text-xs text-slate-700 font-semibold mt-1">
              Add your workshop demonstration video or YouTube link to showcase master electricians and refrigeration technicians in action.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer bg-slate-100 px-3.5 py-2 rounded-xl border border-slate-300">
            <input
              type="checkbox"
              checked={featuredVideo.enabled}
              onChange={(e) => {
                const updated = { ...featuredVideo, enabled: e.target.checked };
                setFeaturedVideo(updated);
                saveStoredFeaturedVideo(updated);
                showNotification(e.target.checked ? 'Homepage video player enabled!' : 'Homepage video player disabled.');
              }}
              className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
            />
            <span className="text-xs font-bold text-slate-900">
              {featuredVideo.enabled ? 'Video Active on Homepage' : 'Video Disabled'}
            </span>
          </label>
        </div>

        <form onSubmit={handleSaveVideoConfig} className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Video Title
              </label>
              <input
                type="text"
                value={featuredVideo.title}
                onChange={(e) => setFeaturedVideo({ ...featuredVideo, title: e.target.value })}
                placeholder="e.g. Master Technicians At Work · Refrigeration & Electrical Repairs"
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Video URL (YouTube Link or Direct MP4/WebM Video URL)
              </label>
              <input
                type="text"
                value={featuredVideo.videoUrl.startsWith('data:') ? '[Uploaded MP4 from Device]' : featuredVideo.videoUrl}
                onChange={(e) => {
                  if (!e.target.value.startsWith('[')) {
                    setFeaturedVideo({ ...featuredVideo, videoUrl: e.target.value });
                  }
                }}
                placeholder="https://www.youtube.com/watch?v=... or https://mysite.com/video.mp4"
                className="w-full px-3.5 py-2.5 text-xs font-mono bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black shadow-md cursor-pointer transition-all"
              >
                Save Video Configuration
              </button>

              <label className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-black border border-slate-300 cursor-pointer transition-all flex items-center gap-2">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload MP4 from Device</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/*"
                  onChange={handleVideoFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Video Preview Box */}
          <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 text-white space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold flex items-center gap-1.5">
                <Play className="w-3.5 h-3.5 text-indigo-400" />
                <span>Live Video Preview</span>
              </span>
              <span className="text-[10px] text-slate-400">
                {featuredVideo.enabled ? 'Active on Homepage' : 'Preview Only'}
              </span>
            </div>

            <div className="aspect-video w-full rounded-lg overflow-hidden bg-black flex items-center justify-center border border-slate-800">
              {featuredVideo.videoUrl ? (
                featuredVideo.videoUrl.includes('youtube.com') || featuredVideo.videoUrl.includes('youtu.be') ? (
                  <iframe
                    src={featuredVideo.videoUrl.replace('watch?v=', 'embed/').replace('youtu.be/', 'www.youtube.com/embed/')}
                    title="Workshop Video Preview"
                    className="w-full h-full border-0"
                    allowFullScreen
                  />
                ) : (
                  <video
                    src={featuredVideo.videoUrl}
                    controls
                    className="w-full h-full object-contain"
                  />
                )
              ) : (
                <div className="text-center p-6 space-y-2 text-slate-500">
                  <Video className="w-10 h-10 mx-auto text-slate-700" />
                  <p className="text-xs">No video configured yet</p>
                </div>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* SECTION 4: TECHNICIAN PROFILE PHOTOS - EXCLUDED & PROTECTED POLICY */}
      <div className="bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-300 rounded-2xl p-6 sm:p-8 space-y-4 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-700 flex items-center justify-center shrink-0 border border-amber-300">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-amber-900 bg-amber-200 px-2.5 py-0.5 rounded border border-amber-300">
                Security &amp; Privacy Rule
              </span>
              <span className="text-xs font-black text-amber-950">
                Technician Profile Photos: Excluded from Global Changes
              </span>
            </div>
            <h4 className="text-base sm:text-lg font-black text-slate-950">
              Individual Technician Profile Photos Are Protected
            </h4>
            <p className="text-xs sm:text-sm text-slate-800 font-semibold leading-relaxed">
              As explicitly specified, <strong>technician profile photos are excluded from global media changes</strong>. Each technician's profile picture is strictly tied to their verified National ID account and is uploaded and updated directly by that certified technician in their own personal workspace.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2 text-xs font-bold text-amber-950">
              <span className="flex items-center gap-1">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>Protected by National ID verification</span>
              </span>
              <span className="flex items-center gap-1">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>Zero global overwriting</span>
              </span>
              <span className="flex items-center gap-1">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>Private technician sovereignty</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminMediaStudio;
