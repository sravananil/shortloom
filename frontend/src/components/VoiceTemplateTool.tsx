import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Mic,
  Replace,
  Sparkles,
  Square,
  Type,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';

export interface VoiceTemplateOption {
  id: string;
  name: string;
  description: string;
  pitch: number;
  formant: number;
  speed: number;
  default_voice: string;
  mode: string;
}

export interface SystemVoiceOption {
  name: string;
  gender: string;
  culture: string;
}

export interface ConvertedVoiceResult {
  filename: string;
  url: string;
  template_id: string;
  template_name: string;
  duration: number;
}

const DEFAULT_TEMPLATES: VoiceTemplateOption[] = [
  {
    id: 'podcast_deep',
    name: 'Deep Podcast Host',
    description: 'Warm broadcast baritone with controlled studio punch.',
    pitch: -2.4,
    formant: 0.92,
    speed: 1.0,
    default_voice: 'Microsoft David Desktop',
    mode: 'studio',
  },
  {
    id: 'bright_narrator',
    name: 'Crisp Female / High Presenter',
    description: 'Formant-compensated brighter vocal tone with clean presence.',
    pitch: 3.2,
    formant: 1.13,
    speed: 1.02,
    default_voice: 'Microsoft Zira Desktop',
    mode: 'studio',
  },
  {
    id: 'trailer_epic',
    name: 'Cinematic Movie Trailer',
    description: 'Deep chest resonance, weighty sub-bass & wide room aura.',
    pitch: -4.4,
    formant: 0.85,
    speed: 0.96,
    default_voice: 'Microsoft David Desktop',
    mode: 'trailer',
  },
  {
    id: 'hyper_creator',
    name: 'Hyper Shorts Energy',
    description: 'Tight, crisp, upbeat 1.08x creator voice optimized for retention.',
    pitch: 1.4,
    formant: 1.05,
    speed: 1.08,
    default_voice: 'Microsoft David Desktop',
    mode: 'studio',
  },
  {
    id: 'warm_storyteller',
    name: 'Documentary Storyteller',
    description: 'Balanced relaxed narration with smooth broadcast warmth.',
    pitch: -1.0,
    formant: 0.96,
    speed: 0.99,
    default_voice: 'Microsoft Hazel Desktop',
    mode: 'studio',
  },
  {
    id: 'lofi_radio',
    name: 'Retro Walkie / Lo-Fi Radio',
    description: '300-2900Hz vintage radio bandpass with analog harmonic warmth.',
    pitch: 0.0,
    formant: 1.0,
    speed: 1.0,
    default_voice: 'Microsoft David Desktop',
    mode: 'radio',
  },
  {
    id: 'cyber_robot',
    name: 'Sci-Fi Cyber / Android',
    description: 'Metallic ring-modulation and tight robotic stereo slapback.',
    pitch: -1.5,
    formant: 0.95,
    speed: 1.0,
    default_voice: 'Microsoft Zira Desktop',
    mode: 'robot',
  },
];

interface VoiceTemplateToolProps {
  isDark?: boolean;
  compact?: boolean;
  initialScript?: string;
  onAddToAudioTrack?: (res: ConvertedVoiceResult) => void;
  onReplaceMainVoice?: (res: ConvertedVoiceResult) => void;
  activeReplacedVoiceFilename?: string | null;
  onClearReplacedVoice?: () => void;
}

const VoiceTemplateTool: React.FC<VoiceTemplateToolProps> = ({
  isDark = true,
  compact = false,
  initialScript = '',
  onAddToAudioTrack,
  onReplaceMainVoice,
  activeReplacedVoiceFilename,
  onClearReplacedVoice,
}) => {
  const [scenario, setScenario] = useState<'audio' | 'tts'>('audio');
  const [templates, setTemplates] = useState<VoiceTemplateOption[]>(DEFAULT_TEMPLATES);
  const [systemVoices, setSystemVoices] = useState<SystemVoiceOption[]>([
    { name: 'Microsoft David Desktop', gender: 'Male', culture: 'en-US' },
    { name: 'Microsoft Zira Desktop', gender: 'Female', culture: 'en-US' },
    { name: 'Microsoft Hazel Desktop', gender: 'Female', culture: 'en-GB' },
  ]);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('podcast_deep');
  const [pitchOverride, setPitchOverride] = useState<number>(-2.4);
  const [speedOverride, setSpeedOverride] = useState<number>(1.0);

  // Scenario 1: Upload or Live Mic
  const [uploadedAudio, setUploadedAudio] = useState<File | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [rawPreviewUrl, setRawPreviewUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  // Scenario 2: Offline SAPI5 Text-to-Voice
  const [ttsText, setTtsText] = useState(initialScript || '');
  const [ttsVoice, setTtsVoice] = useState('Microsoft David Desktop');
  const [ttsRate, setTtsRate] = useState(0);

  const [isConverting, setIsConverting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [converted, setConverted] = useState<ConvertedVoiceResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    fetch(`${API_BASE_URL}/voice-templates`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.templates) && d.templates.length > 0) setTemplates(d.templates);
      })
      .catch(() => {});

    fetch(`${API_BASE_URL}/voice-system-voices`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.voices) && d.voices.length > 0) {
          setSystemVoices(d.voices);
          setTtsVoice(d.voices[0].name);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecRef.current && mediaRecRef.current.state === 'recording') {
        mediaRecRef.current.stop();
      }
    };
  }, []);

  const handleSelectTemplate = (tpl: VoiceTemplateOption) => {
    setSelectedTemplateId(tpl.id);
    setPitchOverride(tpl.pitch);
    setSpeedOverride(tpl.speed);
    if (tpl.default_voice) {
      const exists = systemVoices.find((v) => v.name === tpl.default_voice);
      if (exists) setTtsVoice(exists.name);
    }
  };

  const handleStartRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setRecordedBlob(blob);
        setUploadedAudio(null);
        setRawPreviewUrl(URL.createObjectURL(blob));
      };
      recorder.start();
      mediaRecRef.current = recorder;
      setIsRecording(true);
      setRecordSeconds(0);
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError('Microphone permission denied or unavailable.');
    }
  };

  const handleStopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecRef.current && mediaRecRef.current.state === 'recording') {
      mediaRecRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleConvert = async () => {
    setIsConverting(true);
    setError(null);
    try {
      let resp: Response;
      if (scenario === 'audio') {
        const audioBlob = uploadedAudio || recordedBlob;
        if (!audioBlob) {
          throw new Error('Record your voice with the mic or upload an audio file first.');
        }
        const fd = new FormData();
        fd.append('mode', 'audio');
        fd.append('template_id', selectedTemplateId);
        fd.append('pitch_semitones', String(pitchOverride));
        fd.append('speed', String(speedOverride));
        fd.append(
          'audio',
          audioBlob,
          uploadedAudio ? uploadedAudio.name : `mic_recording_${Date.now()}.webm`
        );
        resp = await makeAuthenticatedRequest(`${API_BASE_URL}/convert-voice`, {
          method: 'POST',
          body: fd,
        });
      } else {
        if (!ttsText.trim()) {
          throw new Error('Enter a text script for offline Text-to-Voice.');
        }
        resp = await makeAuthenticatedRequest(`${API_BASE_URL}/convert-voice`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'tts',
            template_id: selectedTemplateId,
            text: ttsText.trim(),
            system_voice: ttsVoice,
            tts_rate: ttsRate,
            pitch_semitones: pitchOverride,
            speed: speedOverride,
          }),
        });
      }
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Voice template conversion failed');
      }
      setConverted({
        filename: data.filename,
        url: data.url,
        template_id: data.template_id,
        template_name: data.template_name,
        duration: data.duration,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Conversion failed');
    } finally {
      setIsConverting(false);
    }
  };

  const cardBg = isDark
    ? 'bg-[#12141C] border-white/10 text-gray-100'
    : 'bg-white border-gray-200 text-gray-900 shadow-sm';
  const subPanel = isDark
    ? 'bg-[#181B25] border-white/[0.08]'
    : 'bg-gray-50 border-gray-200';
  const inputCls = isDark
    ? 'bg-[#0C0D11] border-white/10 text-white'
    : 'bg-white border-gray-300 text-gray-900';

  return (
    <div className={`rounded-2xl border ${compact ? 'p-3 space-y-3' : 'p-5 space-y-5'} ${cardBg}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setUploadedAudio(f);
            setRecordedBlob(null);
            setRawPreviewUrl(URL.createObjectURL(f));
            setError(null);
          }
          e.target.value = '';
        }}
      />

      {/* Title & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-white shrink-0">
            <Volume2 className="w-4 h-4" />
          </div>
          <div>
            <h3 className={`font-bold ${compact ? 'text-xs' : 'text-base'}`}>
              Fixed Voice Templates (Offline DSP + TTS)
            </h3>
            {!compact && (
              <p className={`text-xs ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                Zero cloud AI — formant-preserved librosa pitch/EQ templates + local Windows SAPI5 voiceover
              </p>
            )}
          </div>
        </div>

        <div className="flex rounded-lg p-0.5 bg-black/30 border border-white/10 text-[11px]">
          <button
            type="button"
            onClick={() => setScenario('audio')}
            className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition ${
              scenario === 'audio' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            <Mic className="w-3 h-3" />
            <span>Record / Upload</span>
          </button>
          <button
            type="button"
            onClick={() => setScenario('tts')}
            className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition ${
              scenario === 'tts' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            <Type className="w-3 h-3" />
            <span>Text to Voice</span>
          </button>
        </div>
      </div>

      {/* Scenario Input */}
      <div className={`rounded-xl border p-3 space-y-2.5 ${subPanel}`}>
        {scenario === 'audio' ? (
          <>
            <div className="flex flex-wrap gap-2">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={handleStartRecording}
                  className="flex-1 py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Record Mic</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="flex-1 py-2 px-3 rounded-lg bg-red-600 animate-pulse text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop ({recordSeconds}s)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`flex-1 py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 ${inputCls}`}
              >
                <Upload className="w-3.5 h-3.5 text-purple-400" />
                <span className="truncate max-w-[140px]">
                  {uploadedAudio ? uploadedAudio.name : 'Upload Voice File'}
                </span>
              </button>
            </div>

            {rawPreviewUrl && (
              <div className="space-y-1">
                <div className="text-[10px] text-gray-400">Original Input Preview</div>
                <audio controls src={rawPreviewUrl} className="w-full h-8" />
              </div>
            )}
          </>
        ) : (
          <>
            <textarea
              rows={compact ? 3 : 4}
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              placeholder="Type your Short/Reel voiceover script here..."
              className={`w-full px-3 py-2 rounded-lg border text-xs resize-y ${inputCls}`}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-400 mb-1">Base System Voice</label>
                <select
                  value={ttsVoice}
                  onChange={(e) => setTtsVoice(e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                >
                  {systemVoices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.gender}, {v.culture})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                  <span>Speech Rate</span>
                  <span>{ttsRate > 0 ? `+${ttsRate}` : ttsRate}</span>
                </div>
                <input
                  type="range"
                  min={-4}
                  max={4}
                  step={1}
                  value={ttsRate}
                  onChange={(e) => setTtsRate(Number(e.target.value))}
                  className="w-full accent-purple-500"
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Fixed Voice Template Selector Grid */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span>Select Fixed Voice Template</span>
          <span className="text-[10px] text-purple-400">Formant-Preserved DSP</span>
        </div>
        <div className={`grid ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'} gap-1.5`}>
          {templates.map((tpl) => {
            const active = selectedTemplateId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelectTemplate(tpl)}
                className={`p-2 rounded-xl border text-left transition ${
                  active
                    ? 'bg-purple-600/20 border-purple-500 text-white'
                    : isDark
                    ? 'bg-[#161822] border-white/[0.07] hover:border-white/25 text-gray-300'
                    : 'bg-gray-50 border-gray-200 hover:border-purple-400 text-gray-800'
                }`}
              >
                <div className="text-[11px] font-semibold truncate">{tpl.name}</div>
                <div className="text-[10px] opacity-70 line-clamp-2 mt-0.5">{tpl.description}</div>
              </button>
            );
          })}
        </div>

        {/* Fine-Tune Pitch & Speed */}
        <div className={`rounded-xl border p-2.5 grid grid-cols-2 gap-3 ${subPanel}`}>
          <div>
            <div className="flex justify-between text-[10px] text-gray-400">
              <span>Pitch Shift</span>
              <span className="font-mono text-purple-300">
                {pitchOverride > 0 ? `+${pitchOverride}` : pitchOverride} st
              </span>
            </div>
            <input
              type="range"
              min={-7}
              max={7}
              step={0.2}
              value={pitchOverride}
              onChange={(e) => setPitchOverride(Number(e.target.value))}
              className="w-full accent-purple-500"
            />
          </div>
          <div>
            <div className="flex justify-between text-[10px] text-gray-400">
              <span>Pace</span>
              <span className="font-mono text-purple-300">{speedOverride.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.8}
              max={1.3}
              step={0.02}
              value={speedOverride}
              onChange={(e) => setSpeedOverride(Number(e.target.value))}
              className="w-full accent-purple-500"
            />
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={handleConvert}
        disabled={isConverting}
        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
      >
        {isConverting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
        <span>{isConverting ? 'Converting Voice...' : 'Convert to Fixed Template'}</span>
      </button>

      {error && <div className="text-xs text-red-400">{error}</div>}

      {converted && (
        <div className={`rounded-xl border p-3 space-y-2.5 border-emerald-500/35 ${subPanel}`}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Converted: {converted.template_name} ({converted.duration}s)</span>
            </span>
            <a
              href={`${API_BASE_URL}${converted.url}`}
              download={converted.filename}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              <span>WAV</span>
            </a>
          </div>
          <audio controls src={`${API_BASE_URL}${converted.url}`} className="w-full h-9" />

          {(onAddToAudioTrack || onReplaceMainVoice) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {onAddToAudioTrack && (
                <button
                  type="button"
                  onClick={() => onAddToAudioTrack(converted)}
                  className="py-1.5 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold flex items-center justify-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Add to Audio Track</span>
                </button>
              )}
              {onReplaceMainVoice && (
                <button
                  type="button"
                  onClick={() => onReplaceMainVoice(converted)}
                  className="py-1.5 px-2.5 rounded-lg bg-[#FF5C35] hover:bg-[#FF6E4B] text-white text-[11px] font-semibold flex items-center justify-center gap-1"
                >
                  <Replace className="w-3.5 h-3.5" />
                  <span>Replace Main Track Voice</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {activeReplacedVoiceFilename && onClearReplacedVoice && (
        <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/35 text-[11px] text-amber-200">
          <span className="truncate">Main Voice Replaced: {activeReplacedVoiceFilename}</span>
          <button
            type="button"
            onClick={onClearReplacedVoice}
            className="text-amber-300 underline font-semibold shrink-0 ml-2"
          >
            Restore Original
          </button>
        </div>
      )}
    </div>
  );
};

export default VoiceTemplateTool;
