import { useEffect, useState } from 'react';
import {
  Loader2,
  Mic,
  Plus,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { GeminiVoiceName, SupportedLanguage } from '../types/studio';
import {
  deleteCustomNativeSpeaker,
  getDefaultNativeSpeaker,
  getNativeSpeakersForLanguage,
  previewNativeSpeakerSample,
  saveCustomNativeSpeaker,
  stopNativeSpeakerPreview,
  type NativeSpeakerProfile,
} from '../utils/nativeSpeakers';
import { LANGUAGE_LABELS } from '../utils/languageEngine';

const VOICE_CHOICES: Array<{ id: GeminiVoiceName; label: string }> = [
  { id: 'Charon', label: 'Charon (Deep Warm Male)' },
  { id: 'Kore', label: 'Kore (Expressive Female)' },
  { id: 'Fenrir', label: 'Fenrir (Bold Elder / Epic)' },
  { id: 'Puck', label: 'Puck (Crisp Broadcast)' },
  { id: 'Zephyr', label: 'Zephyr (Gentle Lyric)' },
];

interface NativeSpeakerPickerProps {
  language: SupportedLanguage;
  selectedSpeakerId?: string;
  onSelectSpeaker: (speaker: NativeSpeakerProfile) => void;
  compact?: boolean;
  darkSurface?: boolean;
}

export function NativeSpeakerPicker({
  language,
  selectedSpeakerId,
  onSelectSpeaker,
  compact = false,
  darkSurface = false,
}: NativeSpeakerPickerProps) {
  const [speakers, setSpeakers] = useState<NativeSpeakerProfile[]>(() =>
    getNativeSpeakersForLanguage(language)
  );
  const [showAddForm, setShowAddForm] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Add custom native speaker form fields
  const [newName, setNewName] = useState('');
  const [newRegion, setNewRegion] = useState('');
  const [newGender, setNewGender] = useState<'male' | 'female'>('male');
  const [newAge, setNewAge] = useState<'young' | 'adult' | 'elder'>('adult');
  const [newVoice, setNewVoice] = useState<GeminiVoiceName>('Charon');
  const [newStyle, setNewStyle] = useState('');
  const [newSample, setNewSample] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const list = getNativeSpeakersForLanguage(language);
    setSpeakers(list);
    if (!selectedSpeakerId || !list.some((s) => s.id === selectedSpeakerId)) {
      onSelectSpeaker(getDefaultNativeSpeaker(language));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  useEffect(() => {
    return () => stopNativeSpeakerPreview();
  }, []);

  const activeSpeaker =
    speakers.find((s) => s.id === selectedSpeakerId) ?? speakers[0] ?? getDefaultNativeSpeaker(language);

  const handleAudition = async () => {
    if (isPreviewing) {
      stopNativeSpeakerPreview();
      setIsPreviewing(false);
      return;
    }
    setPreviewError(null);
    setIsPreviewing(true);
    try {
      await previewNativeSpeakerSample(activeSpeaker);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Preview unavailable.');
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleCreateCustom = () => {
    const cleanName = newName.trim();
    if (!cleanName) {
      setFormError('Enter a name for the native speaker.');
      return;
    }
    setFormError(null);
    const region = newRegion.trim() || `Native ${LANGUAGE_LABELS[language]} Speaker`;
    const stylePrompt =
      newStyle.trim() ||
      `Authentic native ${LANGUAGE_LABELS[language]} ${newGender} ${newAge} speaker (${region}) with warm natural pronunciation and clear cadence`;
    const sampleText =
      newSample.trim() || activeSpeaker.sampleText;

    const created = saveCustomNativeSpeaker({
      name: cleanName,
      language,
      regionDialect: region,
      gender: newGender,
      ageGroup: newAge,
      voiceName: newVoice,
      stylePrompt,
      sampleText,
    });

    const refreshed = getNativeSpeakersForLanguage(language);
    setSpeakers(refreshed);
    onSelectSpeaker(created);
    setNewName('');
    setNewRegion('');
    setNewStyle('');
    setNewSample('');
    setShowAddForm(false);
  };

  const handleDeleteCustom = (id: string) => {
    deleteCustomNativeSpeaker(id);
    const refreshed = getNativeSpeakersForLanguage(language);
    setSpeakers(refreshed);
    if (activeSpeaker.id === id) {
      onSelectSpeaker(refreshed[0] ?? getDefaultNativeSpeaker(language));
    }
  };

  const labelClass = darkSurface
    ? 'text-[11px] font-semibold uppercase tracking-wider text-amber-300'
    : 'text-xs font-semibold text-slate-700 dark:text-slate-300';
  const selectClass = darkSurface
    ? 'rounded-lg border border-white/20 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none'
    : 'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!compact && (
          <span className={`inline-flex items-center gap-1 ${labelClass}`}>
            <Mic className="h-3.5 w-3.5" />
            Native Speaker:
          </span>
        )}
        <select
          aria-label="Select native speaker"
          value={activeSpeaker.id}
          onChange={(e) => {
            const match = speakers.find((s) => s.id === e.target.value);
            if (match) onSelectSpeaker(match);
          }}
          className={selectClass}
        >
          {speakers.map((sp) => (
            <option key={sp.id} value={sp.id}>
              {sp.name} — {sp.regionDialect} ({sp.voiceName})
              {sp.isCustom ? ' ★' : ''}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => void handleAudition()}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            darkSurface
              ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              : 'border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 dark:border-teal-700 dark:bg-teal-950/40 dark:text-teal-200'
          }`}
        >
          {isPreviewing ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" />
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5" />
              <span>Preview Voice</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            darkSurface
              ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
          }`}
        >
          {showAddForm ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
          <span>{showAddForm ? 'Close' : 'Add Native Speaker'}</span>
        </button>

        {activeSpeaker.isCustom && (
          <button
            type="button"
            aria-label={`Remove custom speaker ${activeSpeaker.name}`}
            onClick={() => handleDeleteCustom(activeSpeaker.id)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {previewError && (
        <p className="text-[11px] text-red-600 dark:text-red-400">{previewError}</p>
      )}

      {showAddForm && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-3 text-xs dark:border-teal-800/60 dark:bg-slate-900">
          <div className="font-semibold text-slate-900 dark:text-white">
            Create Custom {LANGUAGE_LABELS[language]} Native Speaker
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Speaker name (e.g. Tulluu)"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              value={newRegion}
              onChange={(e) => setNewRegion(e.target.value)}
              placeholder="Region / dialect (e.g. Hararghe)"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <select
              value={newVoice}
              onChange={(e) => setNewVoice(e.target.value as GeminiVoiceName)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {VOICE_CHOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <select
                value={newGender}
                onChange={(e) => setNewGender(e.target.value as 'male' | 'female')}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
              <select
                value={newAge}
                onChange={(e) => setNewAge(e.target.value as 'young' | 'adult' | 'elder')}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="young">Young</option>
                <option value="adult">Adult</option>
                <option value="elder">Elder</option>
              </select>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={newStyle}
              onChange={(e) => setNewStyle(e.target.value)}
              placeholder="Accent / delivery style (optional)"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              value={newSample}
              onChange={(e) => setNewSample(e.target.value)}
              placeholder="Audition sample sentence (optional)"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          {formError && <p className="text-[11px] text-red-600 dark:text-red-400">{formError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreateCustom}
              className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-600"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save &amp; Select Speaker</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
