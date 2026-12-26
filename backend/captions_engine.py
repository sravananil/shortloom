"""
ShortLoom AI Captions & Subtitle Generator Engine
-------------------------------------------------
Pipeline:
Video Upload -> Audio Extraction (FFmpeg 16kHz mono WAV) -> Language Detection (Whisper)
-> Speech Recognition (Whisper word-level timestamps) -> Mode Processing:
   - Mode A (Default): Phonetic Transliteration (Romanized spoken pronunciation, NO translation)
   - Mode B: Original Native Script
   - Mode C: Translation Subtitles
-> Timestamp Alignment & Wrapping -> ASS/SRT/VTT/TXT Generation -> FFmpeg Burn-In (Audio Untouched)
"""

import json
import os
import re
import subprocess
import threading
import unicodedata
import wave

import numpy as np

# Lazy singleton Whisper model (thread-safe load + CUDA/CPU inference lock)
_whisper_model = None
_whisper_load_lock = threading.Lock()
_whisper_infer_lock = threading.Lock()

SUPPORTED_CAPTION_LANGUAGES = [
    {"code": "auto", "name": "Auto Detect (Recommended)"},
    {"code": "te", "name": "Telugu (తెలుగు)"},
    {"code": "hi", "name": "Hindi (हिन्दी)"},
    {"code": "ta", "name": "Tamil (தமிழ்)"},
    {"code": "kn", "name": "Kannada (ಕನ್ನಡ)"},
    {"code": "ml", "name": "Malayalam (മലയാളം)"},
    {"code": "mr", "name": "Marathi (मराठी)"},
    {"code": "bn", "name": "Bengali (বাংলা)"},
    {"code": "gu", "name": "Gujarati (ગુજરાતી)"},
    {"code": "pa", "name": "Punjabi (ਪੰਜਾਬੀ)"},
    {"code": "en", "name": "English"},
    {"code": "es", "name": "Spanish"},
    {"code": "fr", "name": "French"},
    {"code": "de", "name": "German"},
    {"code": "ja", "name": "Japanese"},
    {"code": "ko", "name": "Korean"},
    {"code": "ar", "name": "Arabic"},
]

LANGUAGE_CODE_TO_NAME = {item["code"]: item["name"].split(" (")[0] for item in SUPPORTED_CAPTION_LANGUAGES}


def get_whisper_model(model_size="small"):
    """Load and cache OpenAI Whisper model once on CUDA (if available) or CPU."""
    global _whisper_model
    if _whisper_model is not None:
        return _whisper_model
    with _whisper_load_lock:
        if _whisper_model is not None:
            return _whisper_model
        import torch
        import whisper

        device = "cuda" if torch.cuda.is_available() else "cpu"
        print(f"🎙️ Loading Whisper '{model_size}' on {device} for AI Captions Tool...")
        _whisper_model = whisper.load_model(model_size, device=device)
        return _whisper_model


def _strip_latin_diacritics(text):
    """Ensure clean ASCII A-Z phonetic text without academic diacritics like ā, ī, ḍ, ṭ, ṇ."""
    if not text:
        return ""
    # Replace common Indic Romanization diacritics cleanly while preserving basic punctuation
    nfkd = unicodedata.normalize("NFKD", text)
    cleaned = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", cleaned).strip()


def _has_non_latin_script(text):
    for ch in text or "":
        if ord(ch) > 127 and ch.isalpha():
            return True
    return False


# ---------------------------------------------------------------------------
# Offline Natural Phonetic Transliteration Engine (Zero-Network Fallback)
# Supports Telugu, Devanagari (Hindi/Marathi), Tamil, Kannada, Malayalam,
# Bengali, Gujarati, Gurmukhi (Punjabi), Oriya, plus general Unicode fallback.
# ---------------------------------------------------------------------------

def _build_indic_tables():
    """Return script block specs for natural spoken Romanization (without diacritics)."""
    return [
        # Telugu: U+0C00..U+0C7F
        {
            "name": "te",
            "start": 0x0C00,
            "end": 0x0C7F,
            "virama": "\u0C4D",
            "anusvara": "\u0C02",
            "visarga": "\u0C03",
            "chandrabindu": "\u0C01",
            "nukta": "",
            "drop_final_schwa": False,
            "vowels": {
                "\u0C05": "a", "\u0C06": "aa", "\u0C07": "i", "\u0C08": "ee",
                "\u0C09": "u", "\u0C0A": "oo", "\u0C0B": "ru", "\u0C0E": "e",
                "\u0C0F": "e", "\u0C10": "ai", "\u0C12": "o", "\u0C13": "o",
                "\u0C14": "au",
            },
            "matras": {
                "\u0C3E": "aa", "\u0C3F": "i", "\u0C40": "ee", "\u0C41": "u",
                "\u0C42": "oo", "\u0C43": "ru", "\u0C44": "roo", "\u0C46": "e",
                "\u0C47": "e", "\u0C48": "ai", "\u0C4A": "o", "\u0C4B": "o",
                "\u0C4C": "au",
            },
            "consonants": {
                "\u0C15": "k", "\u0C16": "kh", "\u0C17": "g", "\u0C18": "gh", "\u0C19": "ng",
                "\u0C1A": "ch", "\u0C1B": "chh", "\u0C1C": "j", "\u0C1D": "jh", "\u0C1E": "ny",
                "\u0C1F": "t", "\u0C20": "th", "\u0C21": "d", "\u0C22": "dh", "\u0C23": "n",
                "\u0C24": "th", "\u0C25": "th", "\u0C26": "d", "\u0C27": "dh", "\u0C28": "n",
                "\u0C2A": "p", "\u0C2B": "ph", "\u0C2C": "b", "\u0C2D": "bh", "\u0C2E": "m",
                "\u0C2F": "y", "\u0C30": "r", "\u0C31": "r", "\u0C32": "l", "\u0C33": "l",
                "\u0C34": "zh", "\u0C35": "v", "\u0C36": "sh", "\u0C37": "sh", "\u0C38": "s",
                "\u0C39": "h", "\u0C58": "ch", "\u0C59": "j",
            },
            "word_replacements": {
                "ఇక్కడ": "Ekkada",
                "ఉన్న": "Vunna",
                "ఉన్నారు": "Vunnaru",
            },
        },
        # Devanagari (Hindi / Marathi / Sanskrit): U+0900..U+097F
        {
            "name": "hi",
            "start": 0x0900,
            "end": 0x097F,
            "virama": "\u094D",
            "anusvara": "\u0902",
            "visarga": "\u0903",
            "chandrabindu": "\u0901",
            "nukta": "\u093C",
            "drop_final_schwa": True,
            "vowels": {
                "\u0905": "a", "\u0906": "aa", "\u0907": "i", "\u0908": "ee",
                "\u0909": "u", "\u090A": "oo", "\u090B": "ri", "\u090F": "e",
                "\u0910": "ai", "\u0913": "o", "\u0914": "au",
            },
            "matras": {
                "\u093E": "a", "\u093F": "i", "\u0940": "ee", "\u0941": "u",
                "\u0942": "oo", "\u0943": "ri", "\u0947": "e", "\u0948": "ai",
                "\u094B": "o", "\u094C": "au", "\u0945": "e", "\u0949": "o",
            },
            "consonants": {
                "\u0915": "k", "\u0916": "kh", "\u0917": "g", "\u0918": "gh", "\u0919": "ng",
                "\u091A": "ch", "\u091B": "chh", "\u091C": "j", "\u091D": "jh", "\u091E": "ny",
                "\u091F": "t", "\u0920": "th", "\u0921": "d", "\u0922": "dh", "\u0923": "n",
                "\u0924": "t", "\u0925": "th", "\u0926": "d", "\u0927": "dh", "\u0928": "n",
                "\u092A": "p", "\u092B": "ph", "\u092C": "b", "\u092D": "bh", "\u092E": "m",
                "\u092F": "y", "\u0930": "r", "\u0932": "l", "\u0933": "l", "\u0935": "v",
                "\u0936": "sh", "\u0937": "sh", "\u0938": "s", "\u0939": "h",
                "\u0958": "q", "\u0959": "kh", "\u095A": "gh", "\u095B": "z",
                "\u095C": "d", "\u095D": "dh", "\u095E": "f", "\u095F": "y",
            },
            "word_replacements": {
                "आप": "Aap",
                "का": "Ka",
                "की": "Ki",
                "के": "Ke",
                "है": "Hai",
                "हैं": "Hain",
                "स्वागत": "Swagat",
                "नमस्कार": "Namaskar",
                "नहीं": "Nahi",
            },
        },
        # Tamil: U+0B80..U+0BFF
        {
            "name": "ta",
            "start": 0x0B80,
            "end": 0x0BFF,
            "virama": "\u0BCD",
            "anusvara": "\u0B82",
            "visarga": "\u0B83",
            "chandrabindu": "",
            "nukta": "",
            "drop_final_schwa": False,
            "vowels": {
                "\u0B85": "a", "\u0B86": "aa", "\u0B87": "i", "\u0B88": "ee",
                "\u0B89": "u", "\u0B8A": "oo", "\u0B8E": "e", "\u0B8F": "e",
                "\u0B90": "ai", "\u0B92": "o", "\u0B93": "o", "\u0B94": "au",
            },
            "matras": {
                "\u0BBE": "aa", "\u0BBF": "i", "\u0BC0": "ee", "\u0BC1": "u",
                "\u0BC2": "oo", "\u0BC6": "e", "\u0BC7": "e", "\u0BC8": "ai",
                "\u0BCA": "o", "\u0BCB": "o", "\u0BCC": "au",
            },
            "consonants": {
                "\u0B95": "k", "\u0B99": "ng", "\u0B9A": "ch", "\u0B9C": "j",
                "\u0B9E": "ny", "\u0B9F": "t", "\u0BA3": "n", "\u0BA4": "th",
                "\u0BA8": "n", "\u0BA9": "n", "\u0BAA": "p", "\u0BAE": "m",
                "\u0BAF": "y", "\u0BB0": "r", "\u0BB1": "r", "\u0BB2": "l",
                "\u0BB3": "l", "\u0BB4": "zh", "\u0BB5": "v", "\u0BB6": "sh",
                "\u0BB7": "sh", "\u0BB8": "s", "\u0BB9": "h",
            },
            "word_replacements": {
                "அனைவருக்கும்": "Anaivarukkum",
                "வணக்கம்": "Vanakkam",
            },
        },
        # Kannada: U+0C80..U+0CFF
        {
            "name": "kn",
            "start": 0x0C80,
            "end": 0x0CFF,
            "virama": "\u0CCD",
            "anusvara": "\u0C82",
            "visarga": "\u0C83",
            "chandrabindu": "",
            "nukta": "\u0CBC",
            "drop_final_schwa": False,
            "vowels": {
                "\u0C85": "a", "\u0C86": "aa", "\u0C87": "i", "\u0C88": "ee",
                "\u0C89": "u", "\u0C8A": "oo", "\u0C8B": "ru", "\u0C8E": "e",
                "\u0C8F": "e", "\u0C90": "ai", "\u0C92": "o", "\u0C93": "o",
                "\u0C94": "au",
            },
            "matras": {
                "\u0CBE": "a", "\u0CBF": "i", "\u0CC0": "ee", "\u0CC1": "u",
                "\u0CC2": "oo", "\u0CC3": "ru", "\u0CC6": "e", "\u0CC7": "e",
                "\u0CC8": "ai", "\u0CCA": "o", "\u0CCB": "o", "\u0CCC": "au",
            },
            "consonants": {
                "\u0C95": "k", "\u0C96": "kh", "\u0C97": "g", "\u0C98": "gh", "\u0C99": "ng",
                "\u0C9A": "ch", "\u0C9B": "chh", "\u0C9C": "j", "\u0C9D": "jh", "\u0C9E": "ny",
                "\u0C9F": "t", "\u0CA0": "th", "\u0CA1": "d", "\u0CA2": "dh", "\u0CA3": "n",
                "\u0CA4": "t", "\u0CA5": "th", "\u0CA6": "d", "\u0CA7": "dh", "\u0CA8": "n",
                "\u0CAA": "p", "\u0CAB": "ph", "\u0CAC": "b", "\u0CAD": "bh", "\u0CAE": "m",
                "\u0CAF": "y", "\u0CB0": "r", "\u0CB1": "r", "\u0CB2": "l", "\u0CB3": "l",
                "\u0CB5": "v", "\u0CB6": "sh", "\u0CB7": "sh", "\u0CB8": "s", "\u0CB9": "h",
            },
            "word_replacements": {
                "ಎಲ್ಲರಿಗೂ": "Ellarigu",
                "ನಮಸ್ಕಾರ": "Namaskara",
            },
        },
        # Malayalam: U+0D00..U+0D7F
        {
            "name": "ml",
            "start": 0x0D00,
            "end": 0x0D7F,
            "virama": "\u0D4D",
            "anusvara": "\u0D02",
            "visarga": "\u0D03",
            "chandrabindu": "\u0D01",
            "nukta": "",
            "drop_final_schwa": False,
            "vowels": {
                "\u0D05": "a", "\u0D06": "aa", "\u0D07": "i", "\u0D08": "ee",
                "\u0D09": "u", "\u0D0A": "oo", "\u0D0B": "ru", "\u0D0E": "e",
                "\u0D0F": "e", "\u0D10": "ai", "\u0D12": "o", "\u0D13": "o",
                "\u0D14": "au",
            },
            "matras": {
                "\u0D3E": "aa", "\u0D3F": "i", "\u0D40": "ee", "\u0D41": "u",
                "\u0D42": "oo", "\u0D43": "ru", "\u0D46": "e", "\u0D47": "e",
                "\u0D48": "ai", "\u0D4A": "o", "\u0D4B": "o", "\u0D4C": "au",
                "\u0D57": "au",
            },
            "consonants": {
                "\u0D15": "k", "\u0D16": "kh", "\u0D17": "g", "\u0D18": "gh", "\u0D19": "ng",
                "\u0D1A": "ch", "\u0D1B": "chh", "\u0D1C": "j", "\u0D1D": "jh", "\u0D1E": "ny",
                "\u0D1F": "t", "\u0D20": "th", "\u0D21": "d", "\u0D22": "dh", "\u0D23": "n",
                "\u0D24": "th", "\u0D25": "th", "\u0D26": "d", "\u0D27": "dh", "\u0D28": "n",
                "\u0D2A": "p", "\u0D2B": "ph", "\u0D2C": "b", "\u0D2D": "bh", "\u0D2E": "m",
                "\u0D2F": "y", "\u0D30": "r", "\u0D31": "r", "\u0D32": "l", "\u0D33": "l",
                "\u0D34": "zh", "\u0D35": "v", "\u0D36": "sh", "\u0D37": "sh", "\u0D38": "s",
                "\u0D39": "h", "\u0D3A": "t",
                # Chillu consonants
                "\u0D7A": "n", "\u0D7B": "n", "\u0D7C": "r", "\u0D7D": "l", "\u0D7E": "l", "\u0D7F": "k",
            },
            "chillu": {"\u0D7A", "\u0D7B", "\u0D7C", "\u0D7D", "\u0D7E", "\u0D7F"},
            "word_replacements": {
                "എല്ലാവർക്കും": "Ellavarkkum",
                "സ്വാഗതം": "Swagatham",
            },
        },
        # Bengali / Assamese: U+0980..U+09FF
        {
            "name": "bn",
            "start": 0x0980,
            "end": 0x09FF,
            "virama": "\u09CD",
            "anusvara": "\u0982",
            "visarga": "\u0983",
            "chandrabindu": "\u0981",
            "nukta": "\u09BC",
            "drop_final_schwa": True,
            "vowels": {
                "\u0985": "o", "\u0986": "aa", "\u0987": "i", "\u0988": "ee",
                "\u0989": "u", "\u098A": "oo", "\u098B": "ri", "\u098F": "e",
                "\u0990": "oi", "\u0993": "o", "\u0994": "ou",
            },
            "matras": {
                "\u09BE": "a", "\u09BF": "i", "\u09C0": "ee", "\u09C1": "u",
                "\u09C2": "oo", "\u09C3": "ri", "\u09C7": "e", "\u09C8": "oi",
                "\u09CB": "o", "\u09CC": "ou",
            },
            "consonants": {
                "\u0995": "k", "\u0996": "kh", "\u0997": "g", "\u0998": "gh", "\u0999": "ng",
                "\u099A": "ch", "\u099B": "chh", "\u099C": "j", "\u099D": "jh", "\u099E": "ny",
                "\u099F": "t", "\u09A0": "th", "\u09A1": "d", "\u09A2": "dh", "\u09A3": "n",
                "\u09A4": "t", "\u09A5": "th", "\u09A6": "d", "\u09A7": "dh", "\u09A8": "n",
                "\u09AA": "p", "\u09AB": "ph", "\u09AC": "b", "\u09AD": "bh", "\u09AE": "m",
                "\u09AF": "j", "\u09B0": "r", "\u09B2": "l", "\u09B6": "sh", "\u09B7": "sh",
                "\u09B8": "s", "\u09B9": "h", "\u09DC": "r", "\u09DD": "rh", "\u09DF": "y",
            },
            "word_replacements": {},
        },
        # Gujarati: U+0A80..U+0AFF
        {
            "name": "gu",
            "start": 0x0A80,
            "end": 0x0AFF,
            "virama": "\u0ACD",
            "anusvara": "\u0A82",
            "visarga": "\u0A83",
            "chandrabindu": "\u0A81",
            "nukta": "\u0ABC",
            "drop_final_schwa": True,
            "vowels": {
                "\u0A85": "a", "\u0A86": "aa", "\u0A87": "i", "\u0A88": "ee",
                "\u0A89": "u", "\u0A8A": "oo", "\u0A8B": "ru", "\u0A8F": "e",
                "\u0A90": "ai", "\u0A93": "o", "\u0A94": "au",
            },
            "matras": {
                "\u0ABE": "a", "\u0ABF": "i", "\u0AC0": "ee", "\u0AC1": "u",
                "\u0AC2": "oo", "\u0AC3": "ru", "\u0AC7": "e", "\u0AC8": "ai",
                "\u0ACB": "o", "\u0ACC": "au",
            },
            "consonants": {
                "\u0A95": "k", "\u0A96": "kh", "\u0A97": "g", "\u0A98": "gh", "\u0A99": "ng",
                "\u0A9A": "ch", "\u0A9B": "chh", "\u0A9C": "j", "\u0A9D": "jh", "\u0A9E": "ny",
                "\u0A9F": "t", "\u0AA0": "th", "\u0AA1": "d", "\u0AA2": "dh", "\u0AA3": "n",
                "\u0AA4": "t", "\u0AA5": "th", "\u0AA6": "d", "\u0AA7": "dh", "\u0AA8": "n",
                "\u0AAA": "p", "\u0AAB": "ph", "\u0AAC": "b", "\u0AAD": "bh", "\u0AAE": "m",
                "\u0AAF": "y", "\u0AB0": "r", "\u0AB2": "l", "\u0AB3": "l", "\u0AB5": "v",
                "\u0AB6": "sh", "\u0AB7": "sh", "\u0AB8": "s", "\u0AB9": "h",
            },
            "word_replacements": {},
        },
        # Gurmukhi (Punjabi): U+0A00..U+0A7F
        {
            "name": "pa",
            "start": 0x0A00,
            "end": 0x0A7F,
            "virama": "\u0A4D",
            "anusvara": "\u0A02",
            "visarga": "\u0A03",
            "chandrabindu": "\u0A01",
            "nukta": "\u0A3C",
            "drop_final_schwa": True,
            "vowels": {
                "\u0A05": "a", "\u0A06": "aa", "\u0A07": "i", "\u0A08": "ee",
                "\u0A09": "u", "\u0A0A": "oo", "\u0A0F": "e", "\u0A10": "ai",
                "\u0A13": "o", "\u0A14": "au",
            },
            "matras": {
                "\u0A3E": "a", "\u0A3F": "i", "\u0A40": "ee", "\u0A41": "u",
                "\u0A42": "oo", "\u0A47": "e", "\u0A48": "ai", "\u0A4B": "o",
                "\u0A4C": "au",
            },
            "consonants": {
                "\u0A15": "k", "\u0A16": "kh", "\u0A17": "g", "\u0A18": "gh", "\u0A19": "ng",
                "\u0A1A": "ch", "\u0A1B": "chh", "\u0A1C": "j", "\u0A1D": "jh", "\u0A1E": "ny",
                "\u0A1F": "t", "\u0A20": "th", "\u0A21": "d", "\u0A22": "dh", "\u0A23": "n",
                "\u0A24": "t", "\u0A25": "th", "\u0A26": "d", "\u0A27": "dh", "\u0A28": "n",
                "\u0A2A": "p", "\u0A2B": "ph", "\u0A2C": "b", "\u0A2D": "bh", "\u0A2E": "m",
                "\u0A2F": "y", "\u0A30": "r", "\u0A32": "l", "\u0A33": "l", "\u0A35": "v",
                "\u0A36": "sh", "\u0A38": "s", "\u0A39": "h",
            },
            "word_replacements": {},
        },
    ]


_INDIC_TABLES = _build_indic_tables()


def _detect_char_table(ch):
    code = ord(ch)
    for tbl in _INDIC_TABLES:
        if tbl["start"] <= code <= tbl["end"]:
            return tbl
    return None


def _romanize_indic_word(word):
    """Deterministically transliterate a single native-script word to natural Romanized spelling."""
    if not word:
        return word

    # Strip leading/trailing punctuation cleanly while preserving Indic combining marks (matras/virama/anusvara)
    punct = r"""\s\.,!?;:'"()\[\]{}<>«»“”‘’—–\-…|/\\।॥"""
    m = re.match(rf"^([{punct}]*)(.*?)([{punct}]*)$", word, flags=re.UNICODE)
    if not m:
        return word
    lead, core, trail = m.group(1), m.group(2), m.group(3)
    trail = trail.replace("।", ".").replace("॥", ".")
    if not core:
        return word

    # Check exact table overrides for well-known natural words
    first_tbl = None
    for ch in core:
        first_tbl = _detect_char_table(ch)
        if first_tbl:
            break
    if not first_tbl:
        # Non-Indic Unicode (e.g., accented Latin/Arabic/CJK fallback)
        norm = unicodedata.normalize("NFKD", core).encode("ascii", "ignore").decode("ascii")
        return f"{lead}{norm or core}{trail}"

    if core in first_tbl.get("word_replacements", {}):
        return f"{lead}{first_tbl['word_replacements'][core]}{trail}"

    out = []
    n = len(core)
    i = 0
    while i < n:
        ch = core[i]
        tbl = _detect_char_table(ch)
        if not tbl:
            out.append(ch)
            i += 1
            continue

        # Handle Hindi/Devanagari nukta pairs (e.g. क + ़ = q, ज + ़ = z, फ + ़ = f)
        if tbl["nukta"] and i + 1 < n and core[i + 1] == tbl["nukta"]:
            nukta_map = {
                "\u0915": "q", "\u0916": "kh", "\u0917": "gh",
                "\u091C": "z", "\u0921": "r", "\u0922": "rh", "\u092B": "f",
            }
            base_c = nukta_map.get(ch, tbl["consonants"].get(ch, ""))
            i += 1  # consume nukta
        else:
            base_c = None

        if ch in tbl["vowels"]:
            out.append(tbl["vowels"][ch])
            i += 1
        elif ch in tbl["consonants"] or base_c is not None:
            c_sound = base_c if base_c is not None else tbl["consonants"][ch]
            # Special Malayalam 'വ' after virama -> 'w' (e.g. സ്വാഗതം -> Swagatham)
            if tbl["name"] in ("te", "hi", "kn", "ml") and ch in ("\u0C35", "\u0935", "\u0CB5", "\u0D35") and out and out[-1] in ("s", "d", "k", "t", "th"):
                c_sound = "w"

            if ch in tbl.get("chillu", set()):
                out.append(c_sound)
                i += 1
                continue

            nxt = core[i + 1] if i + 1 < n else ""
            if nxt == tbl["virama"]:
                # Virama suppresses inherent vowel (also strip trailing ZWNJ if present)
                out.append(c_sound)
                i += 2
                if i < n and core[i] == "\u200c":
                    i += 1
            elif nxt in tbl["matras"]:
                vowel = tbl["matras"][nxt]
                # Word-final Telugu/Kannada/Malayalam long vowel relaxation for natural readability
                is_final_matra = (i + 2 == n) or (i + 3 == n and core[i + 2] == tbl["anusvara"])
                if is_final_matra and vowel == "ee" and tbl["name"] == "te":
                    vowel = "i"
                if is_final_matra and vowel == "aa" and tbl["name"] in ("te", "ml"):
                    vowel = "a"
                out.append(c_sound + vowel)
                i += 2
            else:
                # Inherent schwa 'a'
                is_last = (i == n - 1)
                if is_last and tbl.get("drop_final_schwa") and len(out) >= 1:
                    out.append(c_sound)
                else:
                    out.append(c_sound + "a")
                i += 1
        elif ch == tbl["anusvara"]:
            # Nasalization: 'n' before dentals/palatals/velars, 'm' at word end or labials
            nxt = core[i + 1] if i + 1 < n else ""
            if not nxt or nxt in ("\u0C2A", "\u0C2B", "\u0C2C", "\u0C2D", "\u0C2E", "\u092A", "\u092B", "\u092C", "\u092D", "\u092E", "\u0BAA", "\u0BAE", "\u0CAA", "\u0CAE", "\u0D2A", "\u0D2E"):
                out.append("m")
            else:
                out.append("n")
            i += 1
        elif ch == tbl["chandrabindu"]:
            out.append("n")
            i += 1
        elif ch == tbl["visarga"]:
            out.append("ha")
            i += 1
        elif ch in tbl["matras"]:
            out.append(tbl["matras"][ch])
            i += 1
        else:
            # Skip zero-width joiners/non-joiners cleanly
            if ch not in ("\u200c", "\u200d"):
                out.append(ch)
            i += 1

    roman = "".join(out)
    # Collapse awkward triple letters like 'kkk' -> 'kk'
    roman = re.sub(r"([a-zA-Z])\1\1+", r"\1\1", roman)
    if roman:
        roman = roman[0].upper() + roman[1:]
    return f"{lead}{roman}{trail}"


def romanize_phonetic_text(text):
    """Offline natural phonetic Romanization preserving original words & punctuation."""
    if not text or not _has_non_latin_script(text):
        return (text or "").strip()
    tokens = re.split(r"(\s+)", text.strip())
    converted = [tok if tok.isspace() else _romanize_indic_word(tok) for tok in tokens]
    return re.sub(r"\s+", " ", "".join(converted)).strip()


def _distribute_word_timings(text, start, end, source_words=None):
    """Map new text tokens onto timestamps using aligned source_words or proportional envelope."""
    tokens = [t for t in (text or "").strip().split() if t]
    if not tokens:
        return []
    if source_words and len(source_words) == len(tokens):
        return [
            {
                "word": tok,
                "start": round(float(source_words[i]["start"]), 2),
                "end": round(max(float(source_words[i]["end"]), float(source_words[i]["start"]) + 0.05), 2),
            }
            for i, tok in enumerate(tokens)
        ]
    if source_words and len(source_words) >= 2:
        # Preserve spoken cadence across source_words envelope when token counts differ slightly
        m = len(source_words)
        n = len(tokens)
        out = []
        for i, tok in enumerate(tokens):
            f0 = i / n
            f1 = (i + 1) / n
            sw0 = source_words[min(m - 1, int(f0 * m))]
            sw1 = source_words[min(m - 1, max(0, int(f1 * m) - 1))]
            ws = round(float(sw0["start"]), 2)
            we = round(max(ws + 0.05, float(sw1["end"])), 2)
            out.append({"word": tok, "start": ws, "end": we})
        return out
    s = float(start)
    e = max(s + 0.2, float(end))
    step = (e - s) / len(tokens)
    out = []
    for i, tok in enumerate(tokens):
        ws = round(s + i * step, 2)
        we = round(max(ws + 0.05, s + (i + 1) * step), 2)
        out.append({"word": tok, "start": ws, "end": we})
    return out


def _looks_like_english_translation(orig_text, candidate_text, source_lang):
    """Detect if an LLM accidentally translated non-English speech into English prose instead of transliterating."""
    if source_lang == "en" or not _has_non_latin_script(orig_text):
        return False
    orig_words = [w for w in orig_text.split() if _has_non_latin_script(w)]
    if not orig_words:
        return False
    # Common pure-English function words that should NOT dominate a pure Indic sentence transliteration
    eng_markers = {
        "the", "is", "are", "was", "were", "welcome", "everyone", "greetings",
        "hello", "here", "thank", "you", "today", "going", "about", "this", "that",
        "with", "from", "have", "please", "subscribe", "video", "speaking",
    }
    cand_tokens = [re.sub(r"[^a-zA-Z]", "", t).lower() for t in candidate_text.split()]
    cand_tokens = [t for t in cand_tokens if t]
    if not cand_tokens:
        return True
    orig_ascii_words = {re.sub(r"[^a-zA-Z]", "", w).lower() for w in orig_text.split() if not _has_non_latin_script(w)}
    suspicious = [t for t in cand_tokens if t in eng_markers and t not in orig_ascii_words]
    # If >= 45% of words look like English translation markers (and weren't already English code-switches)
    return (len(suspicious) / len(cand_tokens)) >= 0.45 and len(suspicious) >= 2


def transliterate_cues_phonetic(cues, source_lang="auto", gemini_json_fn=None):
    """
    Convert cues to natural Romanized phonetic text (Mode A).
    Uses Gemini Phonetic Normalizer when available (with strict anti-translation guard),
    and guarantees 100% offline Indic/Unicode phonetic transliteration fallback.
    Returns (updated_cues, engine_label).
    """
    if not cues:
        return [], "none"

    lang_label = LANGUAGE_CODE_TO_NAME.get(source_lang, source_lang or "spoken language")
    llm_map = {}
    engine_used = "offline-phonetic-engine"

    # Batch through Gemini for natural spoken Romanization (e.g. Vunna, Prathi, Namaskaram, Swagat)
    if gemini_json_fn is not None and any(_has_non_latin_script(c.get("original_text") or c.get("text", "")) for c in cues):
        batch_size = 25
        for i in range(0, len(cues), batch_size):
            chunk = cues[i:i + batch_size]
            items_payload = [
                {"id": c.get("id") or f"cue_{i + j + 1}", "text": c.get("original_text") or c.get("text", "")}
                for j, c in enumerate(chunk)
            ]
            prompt = f"""You are a phonetic transliteration engine for video captions (NOT a translator).
Source spoken language: {lang_label} (may contain occasional English loanwords).

TASK:
Convert each item's "text" into natural conversational ROMANIZED PHONETIC spelling using standard English A-Z letters that represent how the speaker actually pronounces the words.

STRICT RULES:
1. NEVER translate meaning into English. Keep the exact original spoken words and language, written in English letters.
   - Good Telugu example: "ఇక్కడ ఉన్న ప్రతి ఒక్కరికీ నమస్కారం" -> "Ekkada Vunna Prathi Okkariki Namaskaram"
   - Bad (FORBIDDEN translation): "Greetings to everyone here"
   - Good Hindi example: "आप सभी का स्वागत है" -> "Aap Sabhi Ka Swagat Hai"
   - Good Tamil example: "அனைவருக்கும் வணக்கம்" -> "Anaivarukkum Vanakkam"
   - Good Kannada example: "ಎಲ್ಲರಿಗೂ ನಮಸ್ಕಾರ" -> "Ellarigu Namaskara"
   - Good Malayalam example: "എല്ലാവർക്കും സ്വാഗതം" -> "Ellavarkkum Swagatham"
2. Keep already-English words unchanged (code-switching).
3. Avoid academic diacritics (no ā, ī, ḍ, ṭ, ṇ). Use clean readable spelling.
4. Preserve punctuation and aim for the same word boundaries so word timings align cleanly.

INPUT JSON:
{json.dumps(items_payload, ensure_ascii=False)}

Return ONLY valid JSON in this exact format:
{{"items": [{{"id": "cue_1", "romanized": "..."}}]}}"""
            try:
                parsed, model_used = gemini_json_fn(prompt)
                if isinstance(parsed, dict) and isinstance(parsed.get("items"), list):
                    for row in parsed["items"]:
                        cid = str(row.get("id", "")).strip()
                        rom = str(row.get("romanized", "")).strip()
                        if cid and rom:
                            llm_map[cid] = rom
                    if model_used:
                        engine_used = f"phonetic-hybrid ({model_used})"
            except Exception as e:
                print(f"⚠️ Gemini phonetic transliteration batch failed: {e}")

    out_cues = []
    for idx_c, c in enumerate(cues):
        orig_txt = (c.get("original_text") or c.get("text") or "").strip()
        orig_words = c.get("original_words") or c.get("words") or []
        cid = c.get("id") or f"cue_{idx_c + 1}"

        rom_txt = llm_map.get(cid, "")
        if rom_txt:
            rom_txt = _strip_latin_diacritics(rom_txt)
        if not rom_txt or _has_non_latin_script(rom_txt) or _looks_like_english_translation(orig_txt, rom_txt, source_lang):
            # Fallback to deterministic word-by-word phonetic engine
            if orig_words:
                rom_words_txt = [_romanize_indic_word(str(w.get("word", "")).strip()) for w in orig_words]
                rom_txt = re.sub(r"\s+", " ", " ".join(rom_words_txt)).strip()
            else:
                rom_txt = romanize_phonetic_text(orig_txt)

        # Ensure word-level timings remain aligned
        new_words = _distribute_word_timings(
            rom_txt,
            c["start"],
            c["end"],
            source_words=orig_words,
        )
        updated = dict(c)
        updated["id"] = cid
        updated["original_text"] = orig_txt
        updated["original_words"] = orig_words
        updated["transliterated_text"] = rom_txt
        updated["transliterated_words"] = new_words
        updated["text"] = rom_txt
        updated["words"] = new_words
        out_cues.append(updated)

    return out_cues, engine_used


def translate_cues(cues, target_language="en", source_lang="auto", gemini_json_fn=None, google_translator=None):
    """Translate cues into target_language (Mode C) while keeping original & transliterated variants intact."""
    if not cues:
        return [], "none"

    tgt_name = LANGUAGE_CODE_TO_NAME.get(target_language, target_language or "English")
    src_name = LANGUAGE_CODE_TO_NAME.get(source_lang, source_lang or "auto")
    trans_map = {}
    engine_used = "fallback"

    if gemini_json_fn is not None:
        batch_size = 25
        for i in range(0, len(cues), batch_size):
            chunk = cues[i:i + batch_size]
            items_payload = [
                {"id": c.get("id") or f"cue_{i + j + 1}", "text": c.get("original_text") or c.get("text", "")}
                for j, c in enumerate(chunk)
            ]
            prompt = f"""Translate each spoken video caption accurately from {src_name} into natural {tgt_name}.
Keep translations concise and natural for video subtitles.

INPUT JSON:
{json.dumps(items_payload, ensure_ascii=False)}

Return ONLY valid JSON:
{{"items": [{{"id": "cue_1", "translated": "..."}}]}}"""
            try:
                parsed, model_used = gemini_json_fn(prompt)
                if isinstance(parsed, dict) and isinstance(parsed.get("items"), list):
                    for row in parsed["items"]:
                        cid = str(row.get("id", "")).strip()
                        tr = str(row.get("translated", "")).strip()
                        if cid and tr:
                            trans_map[cid] = tr
                    if model_used:
                        engine_used = f"gemini-translate ({model_used})"
            except Exception as e:
                print(f"⚠️ Gemini translation failed: {e}")

    out_cues = []
    for idx_c, c in enumerate(cues):
        orig_txt = (c.get("original_text") or c.get("text") or "").strip()
        cid = c.get("id") or f"cue_{idx_c + 1}"
        tr_txt = trans_map.get(cid, "")
        if not tr_txt and google_translator is not None and orig_txt:
            try:
                res = google_translator.translate(orig_txt, dest=target_language or "en")
                tr_txt = (res.text or "").strip()
                if engine_used == "fallback":
                    engine_used = "googletrans"
            except Exception:
                tr_txt = ""
        if not tr_txt:
            tr_txt = orig_txt

        new_words = _distribute_word_timings(tr_txt, c["start"], c["end"])
        updated = dict(c)
        updated["id"] = cid
        updated["translated_text"] = tr_txt
        updated["translated_words"] = new_words
        updated["text"] = tr_txt
        updated["words"] = new_words
        out_cues.append(updated)

    return out_cues, engine_used


# ---------------------------------------------------------------------------
# Whisper Audio Analysis, Language Detection & Cue Segmentation
# ---------------------------------------------------------------------------

def _split_segment_into_cues(seg, max_chars_per_line=38, max_words_per_cue=8):
    """Break a Whisper segment into clean, non-overlapping cues using word timestamps."""
    words = seg.get("words") or []
    seg_start = float(seg.get("start", 0.0))
    seg_end = max(seg_start + 0.25, float(seg.get("end", seg_start + 1.0)))
    raw_text = (seg.get("text") or "").strip()

    if not words:
        if not raw_text:
            return []
        return [{
            "start": round(seg_start, 2),
            "end": round(seg_end, 2),
            "text": raw_text,
            "words": _distribute_word_timings(raw_text, seg_start, seg_end),
        }]

    cues = []
    buf = []
    max_cue_chars = max(24, min(90, int(max_chars_per_line) * 2))

    def flush():
        if not buf:
            return
        txt = " ".join(str(w.get("word", "")).strip() for w in buf if str(w.get("word", "")).strip()).strip()
        if not txt:
            buf.clear()
            return
        s = round(float(buf[0]["start"]), 2)
        e = round(max(float(buf[-1]["end"]), s + 0.22), 2)
        cleaned_words = [
            {
                "word": str(w.get("word", "")).strip(),
                "start": round(float(w["start"]), 2),
                "end": round(max(float(w["end"]), float(w["start"]) + 0.05), 2),
            }
            for w in buf
            if str(w.get("word", "")).strip()
        ]
        cues.append({"start": s, "end": e, "text": txt, "words": cleaned_words})
        buf.clear()

    for w in words:
        wt = str(w.get("word", "")).strip()
        if not wt:
            continue
        if buf:
            gap = float(w["start"]) - float(buf[-1]["end"])
            cand_len = sum(len(str(x.get("word", "")).strip()) + 1 for x in buf) + len(wt)
            ends_sentence = str(buf[-1].get("word", "")).strip().endswith((".", "?", "!", "।"))
            if gap > 0.65 or len(buf) >= max_words_per_cue or cand_len > max_cue_chars or ends_sentence:
                flush()
        buf.append(w)
    flush()
    return cues


def normalize_cue_timings(cues, max_duration=None):
    """Ensure chronological order, valid duration within media bounds, and zero overlapping segments."""
    ordered = sorted(cues or [], key=lambda x: (float(x.get("start", 0.0)), float(x.get("end", 0.0))))
    out = []
    cap = float(max_duration) if (max_duration is not None and float(max_duration) > 0.25) else None
    for idx, c in enumerate(ordered):
        s = max(0.0, float(c.get("start", 0.0)))
        e = float(c.get("end", s + 0.5))
        if cap is not None:
            if s >= cap - 0.08:
                continue
            e = min(cap, e)
        e = max(s + 0.16, e)
        if out and s < out[-1]["end"]:
            # Resolve boundary overlap cleanly around midpoint without shifting later cues forward
            mid = round((out[-1]["end"] + s) / 2.0, 2)
            if mid - out[-1]["start"] >= 0.16 and e - mid >= 0.16:
                out[-1]["end"] = mid
                s = mid
            elif out[-1]["end"] < e - 0.16:
                s = out[-1]["end"]
            else:
                s = round(max(out[-1]["start"] + 0.16, out[-1]["end"] - 0.01), 2)
                if s < out[-1]["end"] and s - out[-1]["start"] >= 0.16:
                    out[-1]["end"] = s
                e = max(s + 0.16, e)
                if cap is not None:
                    e = min(cap, e)
        if e - s < 0.12:
            continue
        item = dict(c)
        item["id"] = item.get("id") or f"cue_{idx + 1}"
        item["start"] = round(s, 2)
        item["end"] = round(e, 2)
        if isinstance(item.get("words"), list) and item["words"]:
            fixed_w = []
            for w in item["words"]:
                ws = max(item["start"], min(item["end"] - 0.04, float(w.get("start", item["start"]))))
                we = max(ws + 0.04, min(item["end"], float(w.get("end", ws + 0.08))))
                fixed_w.append({"word": str(w.get("word", "")).strip(), "start": round(ws, 2), "end": round(we, 2)})
            item["words"] = [fw for fw in fixed_w if fw["word"]]
        out.append(item)
    return out


def detect_speech_regions(
    audio_arr,
    sr=16000,
    frame_ms=20,
    merge_gap_sec=0.45,
    pad_sec=0.12,
    min_speech_sec=0.14,
):
    """
    Vectorized waveform RMS speech-activity detector (full duration, 0%..100%).
    Distinguishes real spoken speech from silence across any audio length without external VAD deps.
    """
    if audio_arr is None or len(audio_arr) == 0:
        return []
    total_dur = len(audio_arr) / float(sr)
    frame_len = max(80, int(round(sr * (frame_ms / 1000.0))))
    n_frames = len(audio_arr) // frame_len
    if n_frames == 0:
        peak = float(np.max(np.abs(audio_arr)))
        return [(0.0, round(total_dur, 2))] if peak >= 0.005 else []

    trimmed = audio_arr[: n_frames * frame_len].reshape(n_frames, frame_len)
    rms = np.sqrt(np.mean(trimmed * trimmed, axis=1))
    max_rms = float(np.max(rms)) if len(rms) else 0.0
    if max_rms < 0.003:
        return []

    noise_floor = float(np.percentile(rms, 15))
    hi_energy = float(np.percentile(rms, 85))
    thresh = max(0.0045, min(0.032, max(noise_floor * 2.6, hi_energy * 0.10)))
    if thresh >= max_rms * 0.75:
        thresh = max(0.0035, max_rms * 0.25)

    active = rms >= thresh
    frame_dur = frame_len / float(sr)

    raw_intervals = []
    in_seg = False
    seg_s = 0
    for i, flag in enumerate(active):
        if flag and not in_seg:
            in_seg = True
            seg_s = i
        elif not flag and in_seg:
            in_seg = False
            raw_intervals.append((seg_s * frame_dur, i * frame_dur))
    if in_seg:
        raw_intervals.append((seg_s * frame_dur, n_frames * frame_dur))

    if not raw_intervals:
        return []

    # Merge short intra-sentence pauses & pad boundaries
    merged = []
    for s, e in raw_intervals:
        ps = max(0.0, s - pad_sec)
        pe = min(total_dur, e + pad_sec)
        if merged and ps - merged[-1][1] <= merge_gap_sec:
            merged[-1] = (merged[-1][0], max(merged[-1][1], pe))
        else:
            merged.append((ps, pe))

    return [
        (round(s, 2), round(e, 2))
        for s, e in merged
        if (e - s) >= min_speech_sec
    ]


def _interval_overlap(a0, a1, b0, b1):
    return max(0.0, min(a1, b1) - max(a0, b0))


def _chunk_speech_duration(c_start, c_end, speech_regions):
    return sum(_interval_overlap(c_start, c_end, rs, re_) for rs, re_ in speech_regions)


def plan_audio_chunks(total_dur, speech_regions, chunk_sec=24.0, overlap_sec=1.5):
    """
    Build continuous pause-aware overlapping chunks spanning [0.0 .. total_dur].
    Guarantees 100% coverage of all detected speech regions across short and long videos.
    """
    dur = float(total_dur or 0.0)
    if dur <= 0.15:
        return []
    if dur <= chunk_sec + 2.0:
        sp_d = _chunk_speech_duration(0.0, dur, speech_regions) if speech_regions else dur
        if speech_regions and sp_d < 0.12:
            return []
        return [{"idx": 0, "start": 0.0, "end": round(dur, 2), "speech_dur": round(sp_d, 2)}]

    chunks = []
    t = 0.0
    idx = 0
    while t < dur - 0.15:
        raw_end = min(dur, t + chunk_sec)
        chosen_end = raw_end
        did_pause_split = False

        if raw_end < dur - 0.5 and speech_regions:
            # Look for a pause gap between speech regions inside [raw_end - 4.5, raw_end + 1.5]
            win_lo = max(t + 6.0, raw_end - 4.5)
            win_hi = min(dur - 0.5, raw_end + 1.5)
            best_gap_mid = None
            best_dist = 999.0
            for k in range(len(speech_regions) - 1):
                gap_s = speech_regions[k][1]
                gap_e = speech_regions[k + 1][0]
                if gap_e - gap_s >= 0.25:
                    mid = (gap_s + gap_e) / 2.0
                    if win_lo <= mid <= win_hi:
                        d = abs(mid - raw_end)
                        if d < best_dist:
                            best_dist = d
                            best_gap_mid = mid
            if best_gap_mid is not None:
                chosen_end = round(best_gap_mid, 2)
                did_pause_split = True

        sp_d = _chunk_speech_duration(t, chosen_end, speech_regions) if speech_regions else (chosen_end - t)
        # Skip chunks that contain pure digital silence
        if not speech_regions or sp_d >= 0.12:
            chunks.append({
                "idx": idx,
                "start": round(t, 2),
                "end": round(chosen_end, 2),
                "speech_dur": round(sp_d, 2),
            })
            idx += 1

        if chosen_end >= dur - 0.05:
            break
        t = chosen_end if did_pause_split else max(t + 4.0, chosen_end - overlap_sec)

    return chunks


def _anchor_cues_to_speech(cues, speech_regions, total_dur):
    """
    Tighten cue start/end to real speech activity bounds and drop false hallucinations in dead silence.
    Never shrinks real speech below 0.2s.
    """
    if not speech_regions or not cues:
        return cues
    anchored = []
    for c in cues:
        cs = max(0.0, float(c.get("start", 0.0)))
        ce = min(total_dur, max(cs + 0.18, float(c.get("end", cs + 0.5))))
        overlaps = [(max(cs, rs), min(ce, re_)) for rs, re_ in speech_regions if _interval_overlap(cs, ce, rs, re_) > 0.05]
        if not overlaps:
            # Allow slight edge jitter (+/- 0.35s) to snap to adjacent speech region if cue text is non-empty
            adj = [(rs, re_) for rs, re_ in speech_regions if _interval_overlap(cs - 0.35, ce + 0.35, rs, re_) > 0.08]
            if not adj:
                continue  # Pure silence hallucination -> reject
            nc = dict(c)
            anchored.append(nc)
            continue

        # Trim long dead silence on either end (> 0.6s outside detected speech)
        first_sp_s = overlaps[0][0]
        last_sp_e = overlaps[-1][1]
        if first_sp_s - cs > 0.60 and (last_sp_e - first_sp_s) >= 0.25:
            cs = round(max(0.0, first_sp_s - 0.12), 2)
        if ce - last_sp_e > 0.60 and (last_sp_e - cs) >= 0.25:
            ce = round(min(total_dur, last_sp_e + 0.15), 2)

        nc = dict(c)
        nc["start"] = round(cs, 2)
        nc["end"] = round(max(cs + 0.18, ce), 2)
        anchored.append(nc)
    return anchored


def _norm_text_for_dedup(txt):
    return re.sub(r"[^a-z0-9\u0900-\u0d7f]+", " ", (txt or "").lower()).strip()


def _merge_chunk_cues(cues):
    """Merge cues across overlapping chunk boundaries without duplicating repeated words/phrases."""
    from difflib import SequenceMatcher

    if not cues:
        return []
    ordered = sorted(cues, key=lambda x: (float(x.get("start", 0.0)), float(x.get("end", 0.0))))
    merged = []
    for c in ordered:
        txt = (c.get("text") or "").strip()
        if not txt:
            continue
        if merged:
            prev = merged[-1]
            ps, pe = float(prev["start"]), float(prev["end"])
            cs, ce = float(c["start"]), float(c["end"])
            # Overlap or near-simultaneous boundary cue from chunk overlap window
            if cs < pe - 0.08:
                p_norm = _norm_text_for_dedup(prev.get("original_text") or prev.get("text"))
                c_norm = _norm_text_for_dedup(c.get("original_text") or c.get("text"))
                sim = SequenceMatcher(None, p_norm, c_norm).ratio() if (p_norm and c_norm) else 0.0
                if sim >= 0.62 or (p_norm and c_norm and (p_norm in c_norm or c_norm in p_norm)):
                    # Keep the longer / better-covered utterance
                    if len(c_norm) > len(p_norm) and (ce - cs) >= (pe - ps) * 0.8:
                        merged[-1] = dict(c)
                    else:
                        prev["end"] = round(max(pe, ce), 2)
                    continue
        merged.append(dict(c))
    return merged


def _detect_language_multiwindow(model, audio_arr, speech_regions, sr=16000):
    """Detect spoken language across up to 3 active speech windows (start/mid/end) instead of only first 30s."""
    import whisper

    total_len = len(audio_arr)
    if total_len == 0:
        return "en", 0.0

    samples_to_check = []
    if speech_regions:
        pick_indices = sorted({0, len(speech_regions) // 2, len(speech_regions) - 1})
        for pi in pick_indices[:3]:
            rs, _ = speech_regions[pi]
            s_idx = max(0, int(rs * sr))
            seg = audio_arr[s_idx : s_idx + 30 * sr]
            if len(seg) >= sr * 0.5:
                samples_to_check.append(seg)
    if not samples_to_check:
        samples_to_check.append(audio_arr[: 30 * sr])

    agg_probs = {}
    for seg in samples_to_check:
        try:
            pad = whisper.pad_or_trim(seg)
            mel = whisper.log_mel_spectrogram(pad).to(model.device)
            _, probs = model.detect_language(mel)
            for k, v in probs.items():
                agg_probs[k] = agg_probs.get(k, 0.0) + float(v)
        except Exception:
            continue

    if not agg_probs:
        return "en", 0.0
    n_win = max(1, len(samples_to_check))
    best_lang = max(agg_probs, key=agg_probs.get)
    return best_lang, round(agg_probs[best_lang] / n_win, 3)


def _transcribe_whisper_chunk(
    model,
    audio_arr,
    sr,
    chunk_start,
    chunk_end,
    whisper_lang,
    use_fp16,
    max_chars_per_line=38,
):
    """Run Whisper transcription cleanly on a single [chunk_start, chunk_end] audio slice."""
    s_idx = max(0, int(round(chunk_start * sr)))
    e_idx = min(len(audio_arr), int(round(chunk_end * sr)))
    if e_idx - s_idx < int(0.15 * sr):
        return [], None

    slice_arr = audio_arr[s_idx:e_idx]
    with _whisper_infer_lock:
        result = model.transcribe(
            slice_arr,
            task="transcribe",
            language=whisper_lang,
            word_timestamps=True,
            fp16=use_fp16,
            condition_on_previous_text=False,
            no_speech_threshold=0.72,
            compression_ratio_threshold=2.4,
            logprob_threshold=-1.0,
            verbose=False,
        )

    cues = []
    chunk_dur = chunk_end - chunk_start
    for seg in (result.get("segments") or []):
        # Skip extreme no-speech hallucinations if segment has practically zero text
        txt_raw = (seg.get("text") or "").strip()
        if not txt_raw:
            continue
        if float(seg.get("no_speech_prob", 0.0)) > 0.85 and len(txt_raw) < 4:
            continue

        rel_s = max(0.0, min(chunk_dur - 0.1, float(seg.get("start", 0.0))))
        rel_e = max(rel_s + 0.18, min(chunk_dur, float(seg.get("end", rel_s + 0.8))))
        adj_words = []
        for w in (seg.get("words") or []):
            wt = str(w.get("word", "")).strip()
            if not wt:
                continue
            ws = max(0.0, min(chunk_dur - 0.05, float(w.get("start", rel_s))))
            we = max(ws + 0.05, min(chunk_dur, float(w.get("end", ws + 0.12))))
            adj_words.append({
                "word": wt,
                "start": round(chunk_start + ws, 2),
                "end": round(chunk_start + we, 2),
            })

        seg_abs = {
            "start": round(chunk_start + rel_s, 2),
            "end": round(chunk_start + rel_e, 2),
            "text": txt_raw,
            "words": adj_words,
        }
        for piece in _split_segment_into_cues(seg_abs, max_chars_per_line=max_chars_per_line):
            piece["id"] = f"wc_{int(round(chunk_start))}_{len(cues) + 1}"
            piece["original_text"] = piece["text"]
            piece["original_words"] = piece["words"]
            cues.append(piece)

    return cues, (result.get("language") or None)


def validate_captions_result(
    cues,
    source_video_duration,
    extracted_audio_duration,
    speech_regions,
    expected_chunks,
    completed_chunks,
    failed_chunk_ranges,
):
    """
    Phase 6 Completeness & Synchronization Validator.
    Verifies chunk completion, timeline bounds, chronology, overlaps, and speech coverage.
    """
    ordered = sorted(cues or [], key=lambda x: (float(x.get("start", 0.0)), float(x.get("end", 0.0))))
    media_dur = float(source_video_duration or extracted_audio_duration or 0.0)
    if media_dur <= 0.0:
        media_dur = float(extracted_audio_duration or 0.0)

    negative_count = 0
    out_of_bounds_count = 0
    overlap_count = 0
    non_monotonic_count = 0
    duplicate_count = 0

    prev_start = -1.0
    prev_end = -1.0
    prev_norm = ""
    for c in ordered:
        cs = float(c.get("start", 0.0))
        ce = float(c.get("end", 0.0))
        if cs < 0.0 or ce <= cs:
            negative_count += 1
        if media_dur > 0.0 and ce > media_dur + 0.65:
            out_of_bounds_count += 1
        if cs < prev_start - 0.01:
            non_monotonic_count += 1
        if prev_end > 0.0 and cs < prev_end - 0.02:
            overlap_count += 1
        norm_t = _norm_text_for_dedup(c.get("text"))
        if prev_norm and norm_t == prev_norm and cs - prev_end <= 0.4:
            duplicate_count += 1
        prev_start = cs
        prev_end = max(prev_end, ce)
        prev_norm = norm_t

    total_speech_dur = round(sum(max(0.0, re_ - rs) for rs, re_ in speech_regions), 2)
    covered_speech = 0.0
    missing_intervals = []
    for rs, re_ in speech_regions:
        reg_dur = re_ - rs
        if reg_dur <= 0.0:
            continue
        cov = sum(_interval_overlap(rs - 0.2, re_ + 0.2, float(c["start"]), float(c["end"])) for c in ordered)
        cov = min(reg_dur, cov)
        covered_speech += cov
        # Flag significant spoken blocks >= 1.8s whose speech isn't covered (< 25%)
        if reg_dur >= 1.8 and (cov / reg_dur) < 0.25:
            missing_intervals.append({
                "start": round(rs, 2),
                "end": round(re_, 2),
                "duration": round(reg_dur, 2),
            })

    speech_coverage_ratio = (
        round(covered_speech / total_speech_dur, 3) if total_speech_dur > 0.2 else (1.0 if not ordered else 1.0)
    )
    earliest_ts = round(float(ordered[0]["start"]), 2) if ordered else None
    latest_ts = round(float(ordered[-1]["end"]), 2) if ordered else None
    transcription_span = round((latest_ts - earliest_ts), 2) if (earliest_ts is not None and latest_ts is not None) else 0.0

    issues = []
    if failed_chunk_ranges:
        issues.append(f"{len(failed_chunk_ranges)} audio chunk(s) failed transcription")
    if completed_chunks < expected_chunks:
        issues.append(f"Processed {completed_chunks}/{expected_chunks} chunks")
    if total_speech_dur >= 1.5 and len(ordered) == 0:
        issues.append("Audio contains speech energy but zero caption segments were produced")
    incomplete_coverage = total_speech_dur >= 3.0 and speech_coverage_ratio < 0.55 and len(missing_intervals) > 0
    if incomplete_coverage:
        issues.append(
            f"Incomplete speech coverage ({round(speech_coverage_ratio * 100, 1)}% of {total_speech_dur}s spoken audio)"
        )
    large_missing = [m for m in missing_intervals if m["duration"] >= 3.5]
    if large_missing:
        issues.append(
            f"{len(large_missing)} extended speech interval(s) missing captions (e.g. {large_missing[0]['start']}s–{large_missing[0]['end']}s)"
        )
    if negative_count > 0 or non_monotonic_count > 0:
        issues.append("Invalid or out-of-order timestamps detected")

    audio_truncated = (
        media_dur >= 2.0
        and extracted_audio_duration > 0.0
        and (media_dur - extracted_audio_duration) > max(2.0, media_dur * 0.12)
    )
    if audio_truncated:
        issues.append(
            f"Extracted audio ({extracted_audio_duration:.2f}s) shorter than video ({media_dur:.2f}s)"
        )

    is_complete = (
        len(failed_chunk_ranges) == 0
        and completed_chunks >= expected_chunks
        and negative_count == 0
        and non_monotonic_count == 0
        and not audio_truncated
        and not incomplete_coverage
        and not (total_speech_dur >= 1.5 and len(ordered) == 0)
        and len(large_missing) == 0
    )

    return {
        "is_complete": is_complete,
        "issues": issues,
        "source_video_duration": round(media_dur, 2),
        "extracted_audio_duration": round(float(extracted_audio_duration or 0.0), 2),
        "transcription_duration": transcription_span,
        "cue_count": len(ordered),
        "expected_chunks": expected_chunks,
        "completed_chunks": completed_chunks,
        "failed_chunks": len(failed_chunk_ranges),
        "failed_chunk_ranges": failed_chunk_ranges,
        "earliest_timestamp": earliest_ts,
        "latest_timestamp": latest_ts,
        "speech_regions_count": len(speech_regions),
        "total_speech_duration": total_speech_dur,
        "covered_speech_duration": round(covered_speech, 2),
        "speech_coverage_ratio": speech_coverage_ratio,
        "missing_speech_intervals": missing_intervals[:15],
        "overlapping_cues_count": overlap_count,
        "out_of_bounds_cues_count": out_of_bounds_count,
        "negative_timestamp_count": negative_count,
        "non_monotonic_count": non_monotonic_count,
        "duplicate_cues_count": duplicate_count,
    }


def _load_pcm16_wav_as_float32(wav_path):
    """Read 16 kHz mono 16-bit PCM WAV directly into float32 numpy array (no external ffmpeg PATH lookup)."""
    with wave.open(wav_path, "rb") as wf:
        frames = wf.readframes(wf.getnframes())
        audio = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    return audio


def _slice_wav_bytes(audio_path, start_sec, end_sec):
    """Read a [start_sec, end_sec] slice from a 16kHz mono PCM16 WAV file and return valid WAV bytes."""
    import io
    with wave.open(audio_path, "rb") as wf:
        sr = wf.getframerate()
        sw = wf.getsampwidth()
        nch = wf.getnchannels()
        total_frames = wf.getnframes()
        s_frame = max(0, min(total_frames, int(round(start_sec * sr))))
        e_frame = max(s_frame + 1, min(total_frames, int(round(end_sec * sr))))
        wf.setpos(s_frame)
        pcm = wf.readframes(e_frame - s_frame)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out_wf:
        out_wf.setnchannels(nch)
        out_wf.setsampwidth(sw)
        out_wf.setframerate(sr)
        out_wf.writeframes(pcm)
    return buf.getvalue()


def _split_text_into_timed_cues(orig_text, rom_text, start_s, end_s, max_chars_per_line=38, id_prefix="cue"):
    """Split a long utterance into clean timed caption cues respecting max_chars_per_line * 2."""
    orig_tokens = (orig_text or "").strip().split()
    rom_tokens = (rom_text or "").strip().split()
    tokens = rom_tokens or orig_tokens
    if not tokens:
        return []
    max_cue_chars = max(24, min(84, int(max_chars_per_line or 38) * 2))
    groups = []
    cur = []
    cur_len = 0
    for idx, tok in enumerate(tokens):
        add = len(tok) + (1 if cur else 0)
        ends_sent = tok.endswith((".", "?", "!", "।"))
        if cur and (cur_len + add > max_cue_chars or len(cur) >= 9):
            groups.append(cur)
            cur = [idx]
            cur_len = len(tok)
        else:
            cur.append(idx)
            cur_len += add
            if ends_sent and len(cur) >= 3:
                groups.append(cur)
                cur = []
                cur_len = 0
    if cur:
        groups.append(cur)

    total_toks = len(tokens)
    dur = max(0.3, float(end_s) - float(start_s))
    cues = []
    for g_idx, idxs in enumerate(groups):
        f0 = idxs[0] / total_toks
        f1 = (idxs[-1] + 1) / total_toks
        cs = round(float(start_s) + f0 * dur, 2)
        ce = round(max(cs + 0.25, float(start_s) + f1 * dur), 2)

        r_slice = " ".join(rom_tokens[i] for i in idxs if i < len(rom_tokens)).strip()
        if len(orig_tokens) == len(rom_tokens) and orig_tokens:
            o_slice = " ".join(orig_tokens[i] for i in idxs).strip()
        elif orig_tokens:
            oi0 = int(round(f0 * len(orig_tokens)))
            oi1 = max(oi0 + 1, int(round(f1 * len(orig_tokens))))
            o_slice = " ".join(orig_tokens[oi0:oi1]).strip()
        else:
            o_slice = r_slice

        r_clean = _strip_latin_diacritics(r_slice)
        words = _distribute_word_timings(r_clean or o_slice, cs, ce)
        orig_words = _distribute_word_timings(o_slice, cs, ce)
        cues.append({
            "id": f"{id_prefix}_{g_idx + 1}",
            "start": cs,
            "end": ce,
            "text": r_clean or o_slice,
            "original_text": o_slice,
            "original_words": orig_words,
            "transliterated_text": r_clean or o_slice,
            "transliterated_words": words,
            "words": words,
        })
    return cues


def _transcribe_with_gemini_audio(
    audio_path,
    audio_arr,
    model,
    chunks,
    speech_regions,
    acoustic_windows,
    req_lang,
    use_fp16,
    max_chars_per_line,
    gemini_audio_fn,
    gemini_json_fn=None,
    progress_cb=None,
):
    """
    Transcribe EVERY planned chunk across the full timeline using Gemini Multimodal Audio,
    with per-chunk retry and automatic local Whisper fallback if any single chunk fails,
    preventing silent truncation or whole-video abort.
    """
    sr = 16000
    total_dur = len(audio_arr) / float(sr) if audio_arr is not None else 0.0
    if total_dur <= 0.0:
        with wave.open(audio_path, "rb") as wf:
            total_dur = wf.getnframes() / float(wf.getframerate() or 16000)

    lang_hint = (
        f"Expected language hint: {LANGUAGE_CODE_TO_NAME.get(req_lang, req_lang)} ({req_lang})."
        if req_lang else "Auto-detect the primary spoken language accurately."
    )

    all_cues = []
    detected_code = req_lang or ""
    detected_name = ""
    models_used = []
    completed_chunks = 0
    failed_chunk_ranges = []
    n_chunks = max(1, len(chunks))

    for idx_pos, ch in enumerate(chunks):
        c_idx = ch["idx"]
        c_start = float(ch["start"])
        c_end = float(ch["end"])
        chunk_dur = max(0.2, c_end - c_start)

        if progress_cb:
            pct = 48 + int(round((idx_pos / n_chunks) * 38))
            progress_cb(
                pct,
                f"Transcribing chunk {idx_pos + 1}/{n_chunks} ({int(c_start)}s–{int(c_end)}s)...",
            )

        wav_bytes = _slice_wav_bytes(audio_path, c_start, c_end)
        rel_windows = [
            {
                "start": round(max(0.0, w["start"] - c_start), 2),
                "end": round(min(chunk_dur, max(0.2, w["end"] - c_start)), 2),
            }
            for w in acoustic_windows
            if _interval_overlap(c_start, c_end, w["start"], w["end"]) > 0.1
        ]
        # Fallback hint using waveform speech_regions inside chunk if Whisper missed soft/regional speech
        if not rel_windows:
            rel_windows = [
                {
                    "start": round(max(0.0, rs - c_start), 2),
                    "end": round(min(chunk_dur, re_ - c_start), 2),
                }
                for rs, re_ in speech_regions
                if _interval_overlap(c_start, c_end, rs, re_) > 0.1
            ]

        prompt = f"""Listen carefully to this ENTIRE spoken audio clip from start 0.0s to end {round(chunk_dur, 2)}s.
{lang_hint}

Active speech regions in this clip (seconds relative to clip start 0.0s): {json.dumps(rel_windows[:30])}

TASK:
1. Identify the spoken language (e.g., "te" Telugu, "hi" Hindi, "ta" Tamil, "kn" Kannada, "ml" Malayalam, "en" English).
2. Transcribe EVERY spoken utterance from 0.0s through {round(chunk_dur, 2)}s—do NOT stop early or omit the ending—in:
   - "original_text": exact native script (e.g. "ఇక్కడ ఉన్న ప్రతి ఒక్కరికీ నమస్కారం")
   - "romanized_text": natural conversational PHONETIC TRANSLITERATION using plain A-Z English letters representing the speaker's exact pronunciation.

STRICT RULES FOR romanized_text:
- NEVER translate meaning into English! Keep the exact original spoken words written phonetically in English letters.
- Telugu example: "ఇక్కడ ఉన్న ప్రతి ఒక్కరికీ నమస్కారం" -> "Ekkada Vunna Prathi Okkariki Namaskaram" (NOT "Greetings to everyone here").
- Hindi example: "आप सभी का स्वागत है" -> "Aap Sabhi Ka Swagat Hai".
- Tamil example: "அனைவருக்கும் வணக்கம்" -> "Anaivarukkum Vanakkam".
- Kannada example: "ಎಲ್ಲರಿಗೂ ನಮಸ್ಕಾರ" -> "Ellarigu Namaskara".
- Malayalam example: "എല്ലാവർക്കും സ്വാഗതം" -> "Ellavarkkum Swagatham".
- NO academic diacritics (never use ā, ī, ū, ḍ, ṭ, ṇ, ś, ṣ). Use plain readable spelling (aa, ee, oo, th, dh, sh, ch).
- Keep naturally spoken English words unchanged.
- Do NOT fabricate captions during silent gaps.
- Provide accurate "start" and "end" timestamps (in seconds relative to clip start, between 0.0 and {round(chunk_dur, 2)}).

Return ONLY valid JSON:
{{"language_code": "te", "language_name": "Telugu", "segments": [{{"start": 0.0, "end": 3.2, "original_text": "...", "romanized_text": "..."}}]}}"""

        parsed = None
        model_used = None
        for _attempt in range(2):
            parsed_try, m_try = gemini_audio_fn(wav_bytes, "audio/wav", prompt)
            if isinstance(parsed_try, dict) and isinstance(parsed_try.get("segments"), list):
                parsed = parsed_try
                model_used = m_try
                break

        chunk_cues = []
        if parsed is not None:
            if not detected_code and parsed.get("language_code"):
                detected_code = str(parsed["language_code"]).strip().lower()
            if not detected_name and parsed.get("language_name"):
                detected_name = str(parsed["language_name"]).strip()
            if model_used:
                models_used.append(model_used)

            for s_idx, seg in enumerate(parsed["segments"]):
                orig_t = str(seg.get("original_text") or "").strip()
                rom_t = _strip_latin_diacritics(str(seg.get("romanized_text") or "").strip())
                if not orig_t and not rom_t:
                    continue
                if _looks_like_english_translation(orig_t, rom_t, detected_code or "auto") or _has_non_latin_script(rom_t):
                    rom_t = romanize_phonetic_text(orig_t)

                raw_rel_s = max(0.0, min(chunk_dur - 0.12, float(seg.get("start", 0.0))))
                raw_end_val = seg.get("end")
                if raw_end_val is None:
                    # Estimate bounded phrase span rather than stretching to full chunk duration
                    est_span = max(0.5, min(4.5, len((rom_t or orig_t).split()) * 0.42))
                    raw_rel_e = min(chunk_dur, raw_rel_s + est_span)
                else:
                    raw_rel_e = min(chunk_dur, max(raw_rel_s + 0.2, float(raw_end_val)))

                abs_s = round(c_start + raw_rel_s, 2)
                abs_e = round(min(total_dur, c_start + raw_rel_e), 2)
                split_cues = _split_text_into_timed_cues(
                    orig_t,
                    rom_t or romanize_phonetic_text(orig_t),
                    abs_s,
                    abs_e,
                    max_chars_per_line=max_chars_per_line,
                    id_prefix=f"g{c_idx}_{s_idx}",
                )
                chunk_cues.extend(split_cues)

        # Verify Gemini didn't silently truncate a speech-heavy chunk or return None; recover locally with Whisper
        chunk_speech_dur = float(ch.get("speech_dur") or 0.0)
        covered_in_chunk = sum(
            _interval_overlap(c_start, c_end, float(c["start"]), float(c["end"]))
            for c in chunk_cues
        )
        chunk_needs_recovery = (parsed is None) or (chunk_speech_dur >= 3.0 and covered_in_chunk < chunk_speech_dur * 0.30)

        if chunk_needs_recovery and model is not None:
            w_lang = req_lang or (detected_code if detected_code and detected_code != "auto" else None)
            if w_lang in ("te", "kn", "ml"):
                w_lang = None
            w_cues, w_det_lang = _transcribe_whisper_chunk(
                model,
                audio_arr,
                sr,
                c_start,
                c_end,
                whisper_lang=w_lang,
                use_fp16=use_fp16,
                max_chars_per_line=max_chars_per_line,
            )
            if w_cues:
                w_translit, _ = transliterate_cues_phonetic(
                    w_cues,
                    source_lang=req_lang or detected_code or w_det_lang or "auto",
                    gemini_json_fn=gemini_json_fn,
                )
                if not chunk_cues:
                    chunk_cues = w_translit
                else:
                    # Fill uncovered speech tail with recovered Whisper segments
                    chunk_cues = _merge_chunk_cues(chunk_cues + w_translit)
                models_used.append("whisper-chunk-recovery")

        final_cov = sum(
            _interval_overlap(c_start, c_end, float(c["start"]), float(c["end"]))
            for c in chunk_cues
        )
        if chunk_cues and not (chunk_speech_dur >= 3.0 and final_cov < chunk_speech_dur * 0.25):
            all_cues.extend(chunk_cues)
            completed_chunks += 1
        elif chunk_speech_dur >= 1.2:
            if chunk_cues:
                all_cues.extend(chunk_cues)
            # Explicit failure when a speech-bearing chunk yields zero/severely truncated transcription
            failed_chunk_ranges.append({
                "chunk_idx": c_idx,
                "start": round(c_start, 2),
                "end": round(c_end, 2),
                "speech_duration": round(chunk_speech_dur, 2),
            })
        else:
            completed_chunks += 1

    merged_cues = _merge_chunk_cues(all_cues)
    merged_cues = _anchor_cues_to_speech(merged_cues, speech_regions, total_dur)
    merged_cues = normalize_cue_timings(merged_cues, max_duration=total_dur)
    for idx, c in enumerate(merged_cues):
        c["id"] = f"cue_{idx + 1}"

    eng_summary = sorted(set(models_used))
    engine_str = (
        f"hybrid-whisper+gemini-audio ({', '.join(eng_summary)})"
        if eng_summary
        else "hybrid-whisper+gemini-audio"
    )

    final_lang = detected_code or req_lang or "te"
    return {
        "detected_language": final_lang,
        "detected_language_name": detected_name or LANGUAGE_CODE_TO_NAME.get(final_lang, final_lang.upper()),
        "cues": merged_cues,
        "engine": engine_str,
        "completed_chunks": completed_chunks,
        "failed_chunk_ranges": failed_chunk_ranges,
    }


def analyze_and_transcribe_audio(
    audio_path,
    language="auto",
    mode="transliteration",
    target_language="en",
    max_chars_per_line=38,
    gemini_json_fn=None,
    gemini_audio_fn=None,
    google_translator=None,
    progress_cb=None,
    source_duration=None,
):
    """
    Full-Timeline Synchronized Speech Recognition + Phonetic Transliteration pipeline:
    1. Detects all spoken speech regions across 0%..100% of extracted 16kHz PCM audio via RMS energy VAD.
    2. Detects language across multiple active speech windows (start/mid/end).
    3. Splits audio into pause-aligned overlapping chunks spanning every speech region in full.
    4. Runs Gemini Multimodal Audio (for regional/multilingual speech) or chunked Whisper DTW transcription
       with per-chunk fallback & deduplication, anchoring cue bounds to actual speech regions.
    5. Validates transcription completeness, chunk accounting, and timestamp invariants before returning.
    """
    import torch

    model = get_whisper_model("small")
    use_fp16 = torch.cuda.is_available()
    req_lang = None if (not language or language == "auto") else language.strip().lower()

    audio_arr = _load_pcm16_wav_as_float32(audio_path)
    sr = 16000
    extracted_dur = round(len(audio_arr) / float(sr), 2)
    media_dur = round(float(source_duration or extracted_dur), 2)

    if progress_cb:
        progress_cb(22, "Scanning audio waveform & speech activity...")

    speech_regions = detect_speech_regions(audio_arr, sr=sr)

    # Pure silence check: never fabricate or loop on silent videos
    if not speech_regions:
        validation = validate_captions_result(
            [],
            source_video_duration=media_dur,
            extracted_audio_duration=extracted_dur,
            speech_regions=[],
            expected_chunks=0,
            completed_chunks=0,
            failed_chunk_ranges=[],
        )
        return {
            "detected_language": req_lang or "none",
            "detected_language_name": LANGUAGE_CODE_TO_NAME.get(req_lang, "No Speech Detected"),
            "language_confidence": 1.0,
            "mode": mode,
            "engine": "silence-detected",
            "cues": [],
            "validation": validation,
        }

    detected_lang = req_lang or "en"
    lang_confidence = 1.0 if req_lang else 0.0
    if req_lang is None:
        if progress_cb:
            progress_cb(30, "Detecting spoken language across active speech...")
        detected_lang, lang_confidence = _detect_language_multiwindow(model, audio_arr, speech_regions, sr=sr)

    if progress_cb:
        lang_disp = LANGUAGE_CODE_TO_NAME.get(detected_lang, detected_lang)
        progress_cb(38, f"Planning full-timeline chunks for {lang_disp}...")

    chunks = plan_audio_chunks(extracted_dur, speech_regions, chunk_sec=24.0, overlap_sec=1.5)
    expected_chunks = len(chunks)

    # Acoustic window pre-pass via chunked Whisper when running Gemini Multimodal (or primary Whisper path)
    indic_langs = {"te", "hi", "ta", "kn", "ml", "mr", "bn", "gu", "pa", "or"}
    should_use_gemini_audio = (
        gemini_audio_fn is not None
        and (
            (req_lang in indic_langs)
            or (req_lang is None and (detected_lang != "en" or lang_confidence < 0.88))
        )
    )

    completed_chunks = 0
    failed_chunk_ranges = []
    hybrid_res = None

    if should_use_gemini_audio:
        if progress_cb:
            progress_cb(45, f"Transcribing {expected_chunks} audio chunk(s) with multilingual speech AI...")
        acoustic_hints = [{"start": rs, "end": re_} for rs, re_ in speech_regions]
        hybrid_res = _transcribe_with_gemini_audio(
            audio_path,
            audio_arr,
            model,
            chunks,
            speech_regions,
            acoustic_hints,
            req_lang,
            use_fp16,
            max_chars_per_line,
            gemini_audio_fn,
            gemini_json_fn=gemini_json_fn,
            progress_cb=progress_cb,
        )

    if hybrid_res is not None and hybrid_res.get("cues"):
        detected_lang = hybrid_res["detected_language"]
        detected_name = hybrid_res["detected_language_name"]
        if req_lang is None and lang_confidence < 0.85:
            lang_confidence = 0.96
        translit_cues = hybrid_res["cues"]
        translit_engine = hybrid_res["engine"]
        completed_chunks = hybrid_res["completed_chunks"]
        failed_chunk_ranges = hybrid_res["failed_chunk_ranges"]
    else:
        # Full-timeline chunked Whisper transcription (prevents long-audio stall/truncation)
        whisper_lang = req_lang or detected_lang
        if whisper_lang in ("te", "kn", "ml") and req_lang is None:
            whisper_lang = None
        raw_cues = []
        n_chunks = max(1, expected_chunks)
        for idx_pos, ch in enumerate(chunks):
            if progress_cb:
                pct = 45 + int(round((idx_pos / n_chunks) * 35))
                progress_cb(
                    pct,
                    f"Transcribing speech chunk {idx_pos + 1}/{n_chunks} ({int(ch['start'])}s–{int(ch['end'])}s)...",
                )
            try:
                c_list, det_chunk_lang = _transcribe_whisper_chunk(
                    model,
                    audio_arr,
                    sr,
                    ch["start"],
                    ch["end"],
                    whisper_lang=whisper_lang,
                    use_fp16=use_fp16,
                    max_chars_per_line=max_chars_per_line,
                )
                if not req_lang and det_chunk_lang and lang_confidence < 0.5:
                    detected_lang = det_chunk_lang
                if c_list:
                    raw_cues.extend(c_list)
                    completed_chunks += 1
                elif float(ch.get("speech_dur") or 0.0) >= 1.5:
                    failed_chunk_ranges.append({
                        "chunk_idx": ch["idx"],
                        "start": ch["start"],
                        "end": ch["end"],
                        "speech_duration": ch["speech_dur"],
                    })
                else:
                    completed_chunks += 1
            except Exception as exc:
                print(f"⚠️ Whisper chunk {ch['idx']} failed ({ch['start']}s–{ch['end']}s): {exc}")
                failed_chunk_ranges.append({
                    "chunk_idx": ch["idx"],
                    "start": ch["start"],
                    "end": ch["end"],
                    "speech_duration": ch.get("speech_dur", 0.0),
                    "error": str(exc),
                })

        raw_cues = _merge_chunk_cues(raw_cues)
        raw_cues = _anchor_cues_to_speech(raw_cues, speech_regions, extracted_dur)
        raw_cues = normalize_cue_timings(raw_cues, max_duration=extracted_dur)
        for idx, c in enumerate(raw_cues):
            c["id"] = f"cue_{idx + 1}"

        detected_name = LANGUAGE_CODE_TO_NAME.get(detected_lang, detected_lang.upper())
        if progress_cb:
            progress_cb(83, "Generating phonetic transliteration..." if mode == "transliteration" else "Formatting captions...")

        translit_cues, translit_engine = transliterate_cues_phonetic(
            raw_cues,
            source_lang=detected_lang,
            gemini_json_fn=gemini_json_fn,
        )

    mode_engine = translit_engine
    if mode == "original":
        final_cues = []
        for c in translit_cues:
            item = dict(c)
            item["text"] = item.get("original_text") or item.get("text", "")
            item["words"] = item.get("original_words") or item.get("words", [])
            final_cues.append(item)
        mode_engine = f"{translit_engine} (native)"
    elif mode == "translation":
        final_cues, mode_engine = translate_cues(
            translit_cues,
            target_language=target_language or "en",
            source_lang=detected_lang,
            gemini_json_fn=gemini_json_fn,
            google_translator=google_translator,
        )
    else:
        final_cues = translit_cues

    if progress_cb:
        progress_cb(94, "Validating caption completeness & audio sync...")

    final_cues = normalize_cue_timings(final_cues, max_duration=extracted_dur)
    for idx, c in enumerate(final_cues):
        c["id"] = f"cue_{idx + 1}"

    validation = validate_captions_result(
        final_cues,
        source_video_duration=media_dur,
        extracted_audio_duration=extracted_dur,
        speech_regions=speech_regions,
        expected_chunks=expected_chunks,
        completed_chunks=completed_chunks,
        failed_chunk_ranges=failed_chunk_ranges,
    )

    return {
        "detected_language": detected_lang,
        "detected_language_name": detected_name,
        "language_confidence": lang_confidence,
        "mode": mode,
        "engine": mode_engine,
        "cues": final_cues,
        "validation": validation,
    }


# ---------------------------------------------------------------------------
# Subtitle Wrapping, Export Writers (SRT / VTT / TXT / ASS) & FFmpeg Burn-in
# ---------------------------------------------------------------------------

def wrap_caption_lines(text, max_chars_per_line=38):
    """Wrap caption text neatly without breaking words across lines."""
    words = (text or "").strip().split()
    if not words:
        return ""
    limit = max(16, min(72, int(max_chars_per_line or 38)))
    lines = []
    cur = []
    cur_len = 0
    for w in words:
        add_len = len(w) + (1 if cur else 0)
        if cur and cur_len + add_len > limit:
            lines.append(" ".join(cur))
            cur = [w]
            cur_len = len(w)
        else:
            cur.append(w)
            cur_len += add_len
    if cur:
        lines.append(" ".join(cur))
    return "\n".join(lines)


def _fmt_srt_time(seconds):
    ms_total = int(round(max(0.0, float(seconds)) * 1000))
    h, rem = divmod(ms_total, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def _fmt_vtt_time(seconds):
    ms_total = int(round(max(0.0, float(seconds)) * 1000))
    h, rem = divmod(ms_total, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f"{h:02}:{m:02}:{s:02}.{ms:03}"


def _fmt_ass_time(seconds):
    cs_total = int(round(max(0.0, float(seconds)) * 100))
    h, rem = divmod(cs_total, 360000)
    m, rem = divmod(rem, 6000)
    s, cs = divmod(rem, 100)
    return f"{h}:{m:02}:{s:02}.{cs:02}"


def _hex_to_ass(hex_color, opacity=1.0):
    cleaned = (hex_color or "#FFFFFF").strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(c * 2 for c in cleaned)
    if len(cleaned) != 6 or not re.match(r"^[0-9a-fA-F]{6}$", cleaned):
        cleaned = "FFFFFF"
    r, g, b = cleaned[0:2].upper(), cleaned[2:4].upper(), cleaned[4:6].upper()
    alpha = int(round((1.0 - max(0.0, min(1.0, float(opacity)))) * 255))
    return f"&H{alpha:02X}{b}{g}{r}"


def write_captions_srt(cues, path, max_chars_per_line=38):
    with open(path, "w", encoding="utf-8") as f:
        for idx, c in enumerate(cues, 1):
            wrapped = wrap_caption_lines(c.get("text", ""), max_chars_per_line)
            f.write(f"{idx}\n{_fmt_srt_time(c['start'])} --> {_fmt_srt_time(c['end'])}\n{wrapped}\n\n")


def write_captions_vtt(cues, path, max_chars_per_line=38):
    with open(path, "w", encoding="utf-8") as f:
        f.write("WEBVTT\n\n")
        for idx, c in enumerate(cues, 1):
            wrapped = wrap_caption_lines(c.get("text", ""), max_chars_per_line)
            f.write(f"{idx}\n{_fmt_vtt_time(c['start'])} --> {_fmt_vtt_time(c['end'])}\n{wrapped}\n\n")


def write_captions_txt(cues, path, field="text"):
    lines = []
    for c in cues:
        val = (c.get(field) or c.get("text") or "").strip()
        if val:
            lines.append(val)
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def _hex_to_rgba_tuple(hex_color, opacity=1.0):
    cleaned = (hex_color or "#FFFFFF").strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(c * 2 for c in cleaned)
    if len(cleaned) != 6 or not re.match(r"^[0-9a-fA-F]{6}$", cleaned):
        cleaned = "FFFFFF"
    r = int(cleaned[0:2], 16)
    g = int(cleaned[2:4], 16)
    b = int(cleaned[4:6], 16)
    a = int(round(max(0.0, min(1.0, float(opacity))) * 255))
    return (r, g, b, a)


def _resolve_caption_font_path(font_family, weight=700, italic=False):
    """Resolve exact TTF font from backend/fonts/ (all 15 Google Fonts) or Windows/OS system fonts."""
    fonts_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fonts")
    slug = (font_family or "Arial").strip().lower().replace(" ", "_")
    target_style = "italic" if italic else "normal"
    try:
        wt = int(weight or 700)
    except Exception:
        wt = 700

    if os.path.isdir(fonts_dir):
        candidates = []
        for fn in os.listdir(fonts_dir):
            if not fn.lower().endswith(".ttf"):
                continue
            if fn.lower().startswith(slug + "_"):
                parts = fn[:-4].split("_")
                f_style = parts[-1]
                try:
                    f_wt = int(parts[-2])
                except Exception:
                    f_wt = 400
                style_penalty = 0 if f_style == target_style else 1000
                wt_diff = abs(f_wt - wt)
                candidates.append((style_penalty + wt_diff, os.path.join(fonts_dir, fn)))
        if candidates:
            candidates.sort(key=lambda x: x[0])
            return candidates[0][1]

    # OS fallback font map
    win_fonts = r"C:\Windows\Fonts"
    is_bold = wt >= 700
    fallback_map = {
        "arial": ("arialbd.ttf" if is_bold else "arial.ttf"),
        "impact": "impact.ttf",
        "verdana": ("verdanab.ttf" if is_bold else "verdana.ttf"),
        "georgia": ("georgiab.ttf" if is_bold else "georgia.ttf"),
        "trebuchet ms": ("trebucbd.ttf" if is_bold else "trebuc.ttf"),
        "courier new": ("courbd.ttf" if is_bold else "cour.ttf"),
        "tahoma": ("tahomabd.ttf" if is_bold else "tahoma.ttf"),
        "segoe ui": ("segoeuib.ttf" if is_bold else "segoeui.ttf"),
    }
    pick = fallback_map.get((font_family or "arial").lower(), "arialbd.ttf" if is_bold else "arial.ttf")
    p = os.path.join(win_fonts, pick)
    if os.path.exists(p):
        return p
    for alt in ["arialbd.ttf", "arial.ttf", "DejaVuSans-Bold.ttf", "DejaVuSans.ttf"]:
        ap = os.path.join(win_fonts, alt)
        if os.path.exists(ap):
            return ap
    return None


def _measure_word_width(draw, text, font, letter_px=0.0):
    if not text:
        return 0.0
    if abs(letter_px) < 0.25:
        bbox = draw.textbbox((0, 0), text, font=font)
        return float(max(0, bbox[2] - bbox[0]))
    total = 0.0
    for idx, ch in enumerate(text):
        bb = draw.textbbox((0, 0), ch, font=font)
        total += max(0, bb[2] - bb[0])
        if idx < len(text) - 1:
            total += letter_px
    return total


def _draw_spaced_text(draw, x, y, text, font, fill, letter_px=0.0, stroke_w=0, stroke_fill=None):
    if abs(letter_px) < 0.25:
        draw.text(
            (x, y),
            text,
            font=font,
            fill=fill,
            stroke_width=stroke_w,
            stroke_fill=stroke_fill if stroke_w > 0 else None,
        )
        return
    cx = float(x)
    for ch in text:
        draw.text(
            (cx, y),
            ch,
            font=font,
            fill=fill,
            stroke_width=stroke_w,
            stroke_fill=stroke_fill if stroke_w > 0 else None,
        )
        bb = draw.textbbox((0, 0), ch, font=font)
        cx += max(0, bb[2] - bb[0]) + letter_px


def _render_caption_frame_rgba(
    cue,
    cue_idx,
    style_cfg,
    video_w,
    video_h,
    active_word_idx=-1,
    anim_progress=1.0,
):
    """
    Single-Source-of-Truth RGBA caption frame renderer using exact same coordinate,
    font scaling, highlight, outline, shadow, glow, glitch, and box rules as CaptionOverlayPreview.tsx.
    """
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

    eff = dict(style_cfg or {})
    if isinstance(cue.get("styleOverride"), dict):
        eff.update(cue["styleOverride"])

    canvas = Image.new("RGBA", (video_w, video_h), (0, 0, 0, 0))
    raw_txt = (cue.get("text") or "").strip()
    if not raw_txt:
        return canvas

    uppercase = bool(eff.get("uppercase", False))
    disp_txt = raw_txt.upper() if uppercase else raw_txt

    # Identical scaling to CaptionOverlayPreview.tsx: min(w, h) / 400
    min_dim = max(120, min(video_w, video_h))
    scale = min_dim / 400.0
    logical_fs = float(eff.get("fontSize", 28))
    font_px = max(14, int(round(logical_fs * scale)))

    font_family = eff.get("fontFamily", "Arial")
    font_wt = int(eff.get("fontWeight", 800 if eff.get("bold", True) else 500) or 700)
    italic = bool(eff.get("italic", False))
    font_path = _resolve_caption_font_path(font_family, weight=font_wt, italic=italic)

    try:
        font = ImageFont.truetype(font_path, font_px) if font_path else ImageFont.load_default()
        pop_font_px = max(14, int(round(font_px * (1.0 + 0.13 * float(eff.get("animationIntensity", 1.0) or 1.0)))))
        pop_font = ImageFont.truetype(font_path, pop_font_px) if font_path else font
        badge_font_px = max(10, int(round(font_px * 0.42)))
        badge_font = ImageFont.truetype(font_path, badge_font_px) if font_path else font
    except Exception:
        font = ImageFont.load_default()
        pop_font = font
        badge_font = font

    x_pct = max(6.0, min(94.0, float(eff.get("xPercent", 50.0))))
    y_pct = max(8.0, min(92.0, float(eff.get("yPercent", 84.0))))
    width_pct = max(24.0, min(94.0, float(eff.get("captionWidthPercent", 86.0))))
    box_max_w = max(80.0, (width_pct / 100.0) * video_w)

    width_ratio_factor = width_pct / 86.0
    base_max_chars = int(eff.get("maxCharsPerLine", 34) or 34)
    scaled_chars = max(12, int(round(base_max_chars * width_ratio_factor)))
    effective_max_chars = min(scaled_chars, 30) if video_h > video_w else scaled_chars

    letter_px = float(eff.get("letterSpacing", 0.0) or 0.0) * font_px
    line_spacing = max(0.95, min(2.0, float(eff.get("lineSpacing", 1.2) or 1.2)))

    # Wrap words respecting both effective_max_chars and actual pixel width box_max_w
    dummy_draw = ImageDraw.Draw(canvas)
    space_w = max(4.0, _measure_word_width(dummy_draw, " ", font, 0.0) + letter_px)
    tokens = disp_txt.split()

    lines_tokens = []
    cur_line = []
    cur_chars = 0
    cur_px = 0.0
    for idx, tok in enumerate(tokens):
        w_px = _measure_word_width(dummy_draw, tok, font, letter_px)
        add_chars = len(tok) + (1 if cur_line else 0)
        add_px = w_px + (space_w if cur_line else 0.0)
        if cur_line and (cur_chars + add_chars > effective_max_chars or cur_px + add_px > box_max_w * 0.94):
            lines_tokens.append(cur_line)
            cur_line = [(idx, tok)]
            cur_chars = len(tok)
            cur_px = w_px
        else:
            cur_line.append((idx, tok))
            cur_chars += add_chars
            cur_px += add_px
    if cur_line:
        lines_tokens.append(cur_line)

    if not lines_tokens:
        return canvas

    line_h = int(round(font_px * line_spacing))
    line_widths = []
    for lt in lines_tokens:
        lw = sum(_measure_word_width(dummy_draw, t, font, letter_px) for _, t in lt) + max(0, len(lt) - 1) * space_w
        line_widths.append(lw)

    speaker_labels = bool(eff.get("speakerLabels", False))
    badge_h = int(round(badge_font_px * 1.65)) if speaker_labels else 0
    badge_gap = int(round(font_px * 0.28)) if speaker_labels else 0

    bg_opacity = max(0.0, min(1.0, float(eff.get("bgOpacity", 0.0) or 0.0)))
    has_bg_box = bg_opacity > 0.03
    pad_x = int(round(font_px * 0.48)) if has_bg_box else int(round(font_px * 0.18))
    pad_y = int(round(font_px * 0.28)) if has_bg_box else int(round(font_px * 0.12))

    content_w = max(line_widths) if line_widths else 100.0
    if speaker_labels:
        content_w = max(content_w, badge_font_px * 4.5)
    content_h = len(lines_tokens) * line_h + badge_h + badge_gap

    box_w = int(round(content_w + pad_x * 2))
    box_h = int(round(content_h + pad_y * 2))

    # Entrance animation transform
    anim_type = eff.get("animation", "none")
    anim_int = float(eff.get("animationIntensity", 1.0) or 1.0)
    p = max(0.0, min(1.0, float(anim_progress)))
    scale_mult = 1.0
    alpha_mult = 1.0
    dy_offset = 0.0
    if p < 1.0:
        if anim_type == "pop":
            scale_mult = 0.84 + 0.22 * p if p < 0.65 else 1.06 - 0.06 * ((p - 0.65) / 0.35)
            alpha_mult = 0.3 + 0.7 * p
        elif anim_type == "fade":
            alpha_mult = p
        elif anim_type == "slide":
            dy_offset = (1.0 - p) * (14.0 * scale * anim_int)
            alpha_mult = p
        elif anim_type in ("scale-in", "arcade"):
            scale_mult = 1.22 - 0.22 * p
            alpha_mult = p

    # Render caption box into an oversized local patch for shadow/glow/scaling
    margin_extra = int(round(max(24, font_px * 0.9)))
    patch_w = box_w + margin_extra * 2
    patch_h = box_h + margin_extra * 2
    patch = Image.new("RGBA", (patch_w, patch_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(patch)

    bx0, by0 = margin_extra, margin_extra
    bx1, by1 = bx0 + box_w, by0 + box_h

    if has_bg_box:
        bg_rgba = _hex_to_rgba_tuple(eff.get("bgColor", "#000000"), bg_opacity)
        radius = int(round(float(eff.get("bgRadius", 10) or 10) * max(0.7, scale * 0.75)))
        draw.rounded_rectangle([bx0, by0, bx1, by1], radius=radius, fill=bg_rgba)

    align_mode = eff.get("align", "center")
    text_rgba = _hex_to_rgba_tuple(eff.get("textColor", "#FFFFFF"), 1.0)
    hi_color_hex = eff.get("highlightColor", "#FACC15")
    sec_color_hex = eff.get("secondaryHighlightColor") or hi_color_hex
    hi_text_rgba = _hex_to_rgba_tuple(eff.get("highlightTextColor", "#090D16"), 1.0)
    outline_rgba = _hex_to_rgba_tuple(eff.get("outlineColor", "#000000"), 1.0)
    outline_w = max(0, int(round(float(eff.get("outlineWidth", 0) or 0) * 0.55 * scale)))
    shadow_depth = max(0.0, float(eff.get("shadowDepth", 0) or 0) * scale)
    glow_color = eff.get("glowColor")
    glow_intensity = float(eff.get("glowIntensity", 0) or 0) * scale
    highlight_mode = eff.get("highlightMode", "word-color")
    word_highlight = bool(eff.get("wordHighlight", True)) and highlight_mode != "none"

    is_speaker2 = speaker_labels and (cue_idx % 2 == 1)
    speaker_hex = sec_color_hex if is_speaker2 else hi_color_hex

    # Optional speaker badge
    cur_y = by0 + pad_y
    if speaker_labels:
        tag_str = "GUEST" if is_speaker2 else "HOST"
        tw_b = _measure_word_width(draw, tag_str, badge_font, 0.0)
        pill_w = int(round(tw_b + badge_font_px * 1.1))
        pill_h = badge_h
        if align_mode == "left":
            px_b = bx0 + pad_x
        elif align_mode == "right":
            px_b = bx1 - pad_x - pill_w
        else:
            px_b = int(round(bx0 + (box_w - pill_w) / 2.0))
        draw.rounded_rectangle(
            [px_b, cur_y, px_b + pill_w, cur_y + pill_h],
            radius=pill_h // 2,
            fill=_hex_to_rgba_tuple(speaker_hex, 1.0),
        )
        draw.text(
            (px_b + (pill_w - tw_b) / 2.0, cur_y + (pill_h - badge_font_px) * 0.35),
            tag_str,
            font=badge_font,
            fill=(8, 16, 24, 255),
        )
        cur_y += badge_h + badge_gap

    # Prepare shadow & glow layers for text
    text_layer = Image.new("RGBA", (patch_w, patch_h), (0, 0, 0, 0))
    t_draw = ImageDraw.Draw(text_layer)
    shadow_layer = Image.new("RGBA", (patch_w, patch_h), (0, 0, 0, 0))
    s_draw = ImageDraw.Draw(shadow_layer)
    glow_layer = Image.new("RGBA", (patch_w, patch_h), (0, 0, 0, 0))
    g_draw = ImageDraw.Draw(glow_layer)

    is_glitch = anim_type == "glitch"

    for l_idx, lt in enumerate(lines_tokens):
        lw = line_widths[l_idx]
        if align_mode == "left":
            lx = float(bx0 + pad_x)
        elif align_mode == "right":
            lx = float(bx1 - pad_x - lw)
        else:
            lx = float(bx0 + (box_w - lw) / 2.0)
        ly = float(cur_y + l_idx * line_h)

        cx = lx
        for w_global_idx, tok in lt:
            w_px = _measure_word_width(t_draw, tok, font, letter_px)
            is_active = word_highlight and (w_global_idx == active_word_idx)

            active_hex = (
                sec_color_hex
                if (eff.get("secondaryHighlightColor") and w_global_idx % 2 == 1)
                else (speaker_hex if is_speaker2 else hi_color_hex)
            )
            active_rgba = _hex_to_rgba_tuple(active_hex, 1.0)

            use_font = font
            draw_y = ly
            draw_x = cx
            if is_active and highlight_mode == "word-scale":
                use_font = pop_font
                pop_w = _measure_word_width(t_draw, tok, pop_font, letter_px)
                draw_x = cx - (pop_w - w_px) / 2.0
                draw_y = ly - (pop_font_px - font_px) * 0.45

            if is_active and highlight_mode == "word-pill":
                pill_pad_x = max(4, int(round(font_px * 0.22)))
                pill_pad_y = max(2, int(round(font_px * 0.1)))
                t_draw.rounded_rectangle(
                    [
                        cx - pill_pad_x,
                        ly - pill_pad_y,
                        cx + w_px + pill_pad_x,
                        ly + font_px * 1.12 + pill_pad_y,
                    ],
                    radius=max(4, int(round(font_px * 0.22))),
                    fill=active_rgba,
                )
                _draw_spaced_text(t_draw, draw_x, draw_y, tok, use_font, hi_text_rgba, letter_px=letter_px)
            else:
                if shadow_depth > 0.3:
                    _draw_spaced_text(
                        s_draw,
                        draw_x + shadow_depth,
                        draw_y + shadow_depth,
                        tok,
                        use_font,
                        (0, 0, 0, 220),
                        letter_px=letter_px,
                        stroke_w=outline_w,
                        stroke_fill=(0, 0, 0, 220),
                    )
                if glow_color and glow_intensity > 0.5:
                    _draw_spaced_text(
                        g_draw,
                        draw_x,
                        draw_y,
                        tok,
                        use_font,
                        _hex_to_rgba_tuple(glow_color, 0.9),
                        letter_px=letter_px,
                    )
                if is_glitch:
                    c_left = _hex_to_rgba_tuple(glow_color or "#00F5D4", 0.9)
                    c_right = _hex_to_rgba_tuple(sec_color_hex or "#FF2A85", 0.9)
                    off_g = max(2, int(round(2.5 * scale)))
                    _draw_spaced_text(t_draw, draw_x - off_g, draw_y, tok, use_font, c_left, letter_px=letter_px)
                    _draw_spaced_text(t_draw, draw_x + off_g, draw_y, tok, use_font, c_right, letter_px=letter_px)

                if is_active and highlight_mode == "gradient-karaoke":
                    # Create horizontal gradient masked by active word alpha
                    grad_w = max(8, int(round(w_px + outline_w * 2 + 12)))
                    grad_h = max(8, int(round(font_px * 1.6 + outline_w * 2)))
                    mask_img = Image.new("RGBA", (grad_w, grad_h), (0, 0, 0, 0))
                    m_draw = ImageDraw.Draw(mask_img)
                    _draw_spaced_text(
                        m_draw,
                        outline_w + 4,
                        outline_w + 2,
                        tok,
                        use_font,
                        (255, 255, 255, 255),
                        letter_px=letter_px,
                        stroke_w=outline_w,
                        stroke_fill=(255, 255, 255, 255),
                    )
                    c_start = _hex_to_rgba_tuple(active_hex, 1.0)
                    c_end = _hex_to_rgba_tuple(sec_color_hex or "#A855F7", 1.0)
                    grad_img = Image.new("RGBA", (grad_w, grad_h), c_start)
                    g_pix = grad_img.load()
                    for gx in range(grad_w):
                        t = gx / max(1, grad_w - 1)
                        r = int(round(c_start[0] + (c_end[0] - c_start[0]) * t))
                        g = int(round(c_start[1] + (c_end[1] - c_start[1]) * t))
                        b = int(round(c_start[2] + (c_end[2] - c_start[2]) * t))
                        for gy in range(grad_h):
                            g_pix[gx, gy] = (r, g, b, 255)
                    alpha_ch = mask_img.split()[3]
                    grad_img.putalpha(alpha_ch)
                    text_layer.alpha_composite(grad_img, (int(round(draw_x - outline_w - 4)), int(round(draw_y - outline_w - 2))))
                else:
                    word_fill = active_rgba if is_active else text_rgba
                    _draw_spaced_text(
                        t_draw,
                        draw_x,
                        draw_y,
                        tok,
                        use_font,
                        word_fill,
                        letter_px=letter_px,
                        stroke_w=outline_w,
                        stroke_fill=outline_rgba,
                    )

            cx += w_px + space_w

    if shadow_depth > 0.3:
        shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=max(1.0, shadow_depth * 0.45)))
        patch.alpha_composite(shadow_layer)
    if glow_color and glow_intensity > 0.5:
        glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=max(1.5, glow_intensity * 0.45)))
        patch.alpha_composite(glow_layer)
    patch.alpha_composite(text_layer)

    if abs(scale_mult - 1.0) > 0.01:
        nw = max(4, int(round(patch.width * scale_mult)))
        nh = max(4, int(round(patch.height * scale_mult)))
        patch = patch.resize((nw, nh), Image.Resampling.BICUBIC)

    if alpha_mult < 0.99:
        r_c, g_c, b_c, a_c = patch.split()
        a_c = a_c.point(lambda v: int(round(v * alpha_mult)))
        patch = Image.merge("RGBA", (r_c, g_c, b_c, a_c))

    cx_target = int(round((x_pct / 100.0) * video_w))
    cy_target = int(round((y_pct / 100.0) * video_h + dy_offset))
    paste_x = max(-patch.width + 8, min(video_w - 8, cx_target - patch.width // 2))
    paste_y = max(-patch.height + 8, min(video_h - 8, cy_target - patch.height // 2))
    canvas.alpha_composite(patch, (paste_x, paste_y))
    return canvas


def _build_overlay_ffconcat(cues, style_cfg, video_w, video_h, total_duration, tmp_dir):
    """
    Build timeline of transparent PNG caption overlays + drift-free ffconcat manifest.
    Tracks cumulative written duration (`emitted_t`) so rounding never drifts across long videos.
    """
    from PIL import Image

    os.makedirs(tmp_dir, exist_ok=True)
    blank_path = os.path.join(tmp_dir, "blank.png")
    Image.new("RGBA", (video_w, video_h), (0, 0, 0, 0)).save(blank_path, "PNG")

    ordered = normalize_cue_timings(cues)
    dur_total = max(0.5, float(total_duration or (ordered[-1]["end"] if ordered else 1.0)))
    segments = []  # list of (file_path, duration_sec)

    emitted_t = 0.0
    frame_counter = 0

    def _emit_segment(fpath, target_end):
        nonlocal emitted_t
        d = round(max(0.0, float(target_end) - emitted_t), 3)
        if d >= 0.016:
            segments.append((fpath, d))
            emitted_t = round(emitted_t + d, 3)

    for c_idx, cue in enumerate(ordered):
        cs = max(emitted_t, float(cue["start"]))
        ce = max(cs + 0.16, float(cue["end"]))
        if cs - emitted_t >= 0.016:
            _emit_segment(blank_path, cs)

        eff = dict(style_cfg or {})
        if isinstance(cue.get("styleOverride"), dict):
            eff.update(cue["styleOverride"])

        raw_txt = (cue.get("text") or "").strip()
        tokens = raw_txt.split()
        words = cue.get("words") or []
        word_highlight = bool(eff.get("wordHighlight", True)) and eff.get("highlightMode", "word-color") != "none"

        # Build word windows across [cs, ce]
        if word_highlight and tokens:
            if len(words) == len(tokens):
                w_windows = [
                    (
                        i,
                        max(cs, float(words[i]["start"])),
                        min(ce, max(float(words[i]["start"]) + 0.05, float(words[i]["end"]))),
                    )
                    for i in range(len(tokens))
                ]
            else:
                step = (ce - cs) / len(tokens)
                w_windows = [(i, cs + i * step, cs + (i + 1) * step) for i in range(len(tokens))]
        else:
            w_windows = [(-1, cs, ce)]

        # Optional entrance animation steps over first min(0.24, cue_dur)
        anim_type = eff.get("animation", "none")
        anim_dur_s = min(0.24, max(0.0, float(eff.get("animationDuration", 220) or 220) / 1000.0))
        has_entrance = anim_type in ("pop", "fade", "slide", "scale-in", "arcade") and (ce - cs) >= 0.35

        # Collect change boundaries inside [cs, ce]
        cuts = {round(cs, 3), round(ce, 3)}
        for _, ws, we in w_windows:
            cuts.add(round(max(cs, min(ce, ws)), 3))
            cuts.add(round(max(cs, min(ce, we)), 3))
        if has_entrance:
            for k in (0.25, 0.55, 0.85, 1.0):
                cuts.add(round(min(ce, cs + anim_dur_s * k), 3))

        pts = sorted(cuts)
        for p_idx in range(len(pts) - 1):
            t1 = pts[p_idx + 1]
            # Guarantee cumulative emitted_t catches up to t1 (no lost micro-intervals!)
            if (t1 - emitted_t) < 0.016 and p_idx < len(pts) - 2:
                continue
            t0 = emitted_t
            dt = t1 - t0
            if dt < 0.016:
                continue
            t_mid = (t0 + t1) / 2.0
            active_w = -1
            for wi, ws, we in w_windows:
                if ws - 0.01 <= t_mid <= we + 0.01:
                    active_w = wi
                    break
            anim_prog = 1.0
            if has_entrance and (t_mid - cs) < anim_dur_s:
                anim_prog = max(0.15, (t_mid - cs) / max(0.05, anim_dur_s))

            img = _render_caption_frame_rgba(
                cue,
                c_idx,
                style_cfg,
                video_w,
                video_h,
                active_word_idx=active_w,
                anim_progress=anim_prog,
            )
            frame_counter += 1
            png_path = os.path.join(tmp_dir, f"cap_{frame_counter:05d}.png")
            img.save(png_path, "PNG")
            _emit_segment(png_path, t1)

    if dur_total - emitted_t >= 0.016:
        _emit_segment(blank_path, dur_total)

    if not segments:
        segments.append((blank_path, dur_total))

    concat_path = os.path.join(tmp_dir, "overlay.ffconcat")
    with open(concat_path, "w", encoding="utf-8") as cf:
        cf.write("ffconcat version 1.0\n")
        for fpath, d in segments:
            safe_p = os.path.basename(fpath)
            cf.write(f"file '{safe_p}'\n")
            cf.write(f"duration {max(0.016, d):.3f}\n")
        # Repeat last file without duration per ffconcat spec
        cf.write(f"file '{os.path.basename(segments[-1][0])}'\n")
    return concat_path


ALLOWED_CAPTION_FONTS = {
    "Arial", "Impact", "Verdana", "Georgia", "Trebuchet MS", "Courier New", "Tahoma", "Segoe UI",
    "Anton", "Bebas Neue", "Oswald", "Montserrat", "Poppins", "Inter", "Roboto",
    "Archivo Black", "Barlow Condensed", "League Spartan", "Outfit", "DM Sans",
    "Playfair Display", "Space Grotesk", "Orbitron",
}

ASPECT_RATIO_MAP = {
    "9:16": (9, 16),
    "16:9": (16, 9),
    "1:1": (1, 1),
    "4:5": (4, 5),
    "4:3": (4, 3),
    "3:4": (3, 4),
    "2:3": (2, 3),
    "3:2": (3, 2),
    "21:9": (21, 9),
}


def compute_export_dimensions(
    src_w,
    src_h,
    aspect_ratio="original",
    resolution="original",
    custom_w=9,
    custom_h=16,
):
    """Compute even target (out_w, out_h) matching selected aspect_ratio and resolution without distortion."""
    sw = max(2, int(src_w or 1080))
    sh = max(2, int(src_h or 1920))

    if not aspect_ratio or aspect_ratio == "original":
        rw, rh = sw, sh
    elif aspect_ratio == "custom":
        rw = max(1, int(custom_w or 9))
        rh = max(1, int(custom_h or 16))
    elif aspect_ratio in ASPECT_RATIO_MAP:
        rw, rh = ASPECT_RATIO_MAP[aspect_ratio]
    else:
        rw, rh = sw, sh

    ratio = rw / float(rh)

    if resolution == "1080p":
        short_side = 1080
    elif resolution == "720p":
        short_side = 720
    else:
        short_side = min(sw, sh)
        if aspect_ratio == "original":
            return (sw // 2) * 2, (sh // 2) * 2

    if ratio >= 1.0:
        out_h = max(240, (short_side // 2) * 2)
        out_w = max(240, int(round(out_h * ratio / 2.0) * 2))
    else:
        out_w = max(240, (short_side // 2) * 2)
        out_h = max(240, int(round(out_w / ratio / 2.0) * 2))
    return out_w, out_h


def write_captions_ass(cues, ass_path, video_w=1080, video_h=1920, style=None):
    """Write multi-layer ASS subtitles (used for Indic/complex scripts) with fixed translucent box + text outline/shadow."""
    cfg = style if isinstance(style, dict) else {}
    font_family = cfg.get("fontFamily", "Arial")
    if font_family not in ALLOWED_CAPTION_FONTS:
        font_family = "Arial"

    raw_font_size = float(cfg.get("fontSize", 28))
    scale_ref = min(video_w, video_h)
    font_size = max(18, min(140, int(round(raw_font_size * (scale_ref / 400.0)))))

    bold_flag = -1 if (cfg.get("bold", True) or int(cfg.get("fontWeight", 700)) >= 700) else 0
    italic_flag = -1 if cfg.get("italic", False) else 0
    uppercase = bool(cfg.get("uppercase", False))

    text_ass = _hex_to_ass(cfg.get("textColor", "#FFFFFF"), 1.0)
    highlight_ass = _hex_to_ass(cfg.get("highlightColor", "#FACC15"), 1.0)
    sec_highlight_ass = _hex_to_ass(cfg.get("secondaryHighlightColor") or cfg.get("highlightColor", "#FACC15"), 1.0)
    word_highlight = bool(cfg.get("wordHighlight", True))
    highlight_mode = cfg.get("highlightMode", "word-color")
    animation = cfg.get("animation", "karaoke" if word_highlight else "none")
    use_karaoke = (word_highlight and highlight_mode != "none") or animation == "karaoke"

    primary_col = highlight_ass if use_karaoke else text_ass
    secondary_col = text_ass if use_karaoke else "&H000000FF"

    outline_col = _hex_to_ass(cfg.get("outlineColor", "#000000"), 1.0)
    outline_w = max(0.0, min(12.0, float(cfg.get("outlineWidth", 3))))
    shadow_depth = max(0.0, min(10.0, float(cfg.get("shadowDepth", 2))))

    bg_opacity = max(0.0, min(1.0, float(cfg.get("bgOpacity", 0.0))))
    # In ASS BorderStyle=3, OutlineColour is the box fill color! Keep a separate Box layer below BorderStyle=1 text.
    bg_box_ass = _hex_to_ass(cfg.get("bgColor", "#000000"), bg_opacity)

    align_mode = cfg.get("align", "center")
    x_pct = max(6.0, min(94.0, float(cfg.get("xPercent", 50.0))))
    y_pct = max(8.0, min(92.0, float(cfg.get("yPercent", 84.0))))

    # Preview anchors centered at (xPercent, yPercent) with translate(-50%, -50%)
    ass_align = 4 if align_mode == "left" else (6 if align_mode == "right" else 5)
    x_px = int(round((x_pct / 100.0) * video_w))
    y_px = int(round((y_pct / 100.0) * video_h))
    margin_lr = max(24, int(video_w * 0.06))
    margin_v = max(24, int(video_h * 0.05))
    max_chars = max(12, min(72, int(cfg.get("maxCharsPerLine", 34))))
    if video_h > video_w:
        max_chars = min(max_chars, 30)
    letter_spacing_em = float(cfg.get("letterSpacing", 0.0) or 0.0)
    extra_spacing = round(letter_spacing_em * font_size * 0.35, 2)
    speaker_labels = bool(cfg.get("speakerLabels", False))

    header = (
        "[Script Info]\n"
        "ScriptType: v4.00+\n"
        f"PlayResX: {video_w}\n"
        f"PlayResY: {video_h}\n"
        "WrapStyle: 0\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Default,{font_family},{font_size},{primary_col},{secondary_col},{outline_col},&H80000000,"
        f"{bold_flag},{italic_flag},0,0,100,100,{extra_spacing},0,1,{outline_w},{shadow_depth},"
        f"{ass_align},{margin_lr},{margin_lr},{margin_v},1\n"
        f"Style: BgBox,{font_family},{font_size},{bg_box_ass},{bg_box_ass},{bg_box_ass},&HFF000000,"
        f"{bold_flag},{italic_flag},0,0,100,100,{extra_spacing},0,3,{max(10, int(round(font_size * 0.25)))},0,"
        f"{ass_align},{margin_lr},{margin_lr},{margin_v},1\n\n"
        "[Events]\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )

    def _esc(s):
        return s.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")

    with open(ass_path, "w", encoding="utf-8") as f:
        f.write(header)
        for cue_idx, cue in enumerate(cues):
            raw = (cue.get("text") or "").strip()
            if not raw:
                continue
            if speaker_labels:
                raw = f"{'GUEST: ' if cue_idx % 2 == 1 else 'HOST: '}{raw}"
            wrapped_lines = wrap_caption_lines(raw, max_chars).split("\n")

            if bg_opacity > 0.03:
                plain_box_body = r"\N".join(_esc(ln.upper() if uppercase else ln) for ln in wrapped_lines)
                f.write(
                    f"Dialogue: 0,{_fmt_ass_time(cue['start'])},{_fmt_ass_time(cue['end'])},BgBox,,0,0,0,,"
                    f"{{\\an{ass_align}\\pos({x_px},{y_px})}}{plain_box_body}\n"
                )

            anim_tag = ""
            if animation == "fade":
                anim_tag = r"\fad(140,140)"
            elif animation in ("pop", "bounce", "pulse"):
                anim_tag = r"\t(0,110,\fscx112\fscy112)\t(110,220,\fscx100\fscy100)"
            elif animation in ("scale-in", "arcade"):
                anim_tag = r"\t(0,140,\fscx118\fscy118)\t(140,260,\fscx100\fscy100)"
            elif animation == "slide":
                anim_tag = rf"\move({x_px},{min(video_h - 10, y_px + 26)},{x_px},{y_px},0,180)"

            if use_karaoke:
                cue_words = cue.get("words") or []
                tokens = raw.split()
                word_durs = []
                if cue_words and len(cue_words) == len(tokens):
                    for w_obj in cue_words:
                        dur_cs = max(8, int(round((float(w_obj["end"]) - float(w_obj["start"])) * 100)))
                        word_durs.append(dur_cs)
                else:
                    total_cs = max(15, int(round((float(cue["end"]) - float(cue["start"])) * 100)))
                    per_cs = max(8, total_cs // max(1, len(tokens)))
                    word_durs = [per_cs] * len(tokens)

                idx_cursor = 0
                line_strs = []
                for line in wrapped_lines:
                    ltoks = line.split()
                    lparts = []
                    for tok in ltoks:
                        dur_cs = word_durs[idx_cursor] if idx_cursor < len(word_durs) else 18
                        col_tag = ""
                        if speaker_labels and cue_idx % 2 == 1:
                            col_tag = rf"\1c{sec_highlight_ass}"
                        elif cfg.get("secondaryHighlightColor") and idx_cursor % 2 == 1:
                            col_tag = rf"\1c{sec_highlight_ass}"
                        idx_cursor += 1
                        disp = tok.upper() if uppercase else tok
                        lparts.append(f"{{{col_tag}\\kf{dur_cs}}}{_esc(disp)}")
                    line_strs.append(" ".join(lparts))
                body = r"\N".join(line_strs)
            else:
                body = r"\N".join(_esc(ln.upper() if uppercase else ln) for ln in wrapped_lines)

            pos_tag = "" if animation == "slide" else rf"\pos({x_px},{y_px})"
            override = f"{{\\an{ass_align}{pos_tag}{anim_tag}}}"
            f.write(
                f"Dialogue: 1,{_fmt_ass_time(cue['start'])},{_fmt_ass_time(cue['end'])},Default,,0,0,0,,{override}{body}\n"
            )


def burn_captions_video(
    input_path,
    ass_path,
    output_path,
    ffmpeg_exe=None,
    resolution="original",
    quality="high",
    src_w=1080,
    src_h=1920,
    out_w=None,
    out_h=None,
    aspect_ratio="original",
    fit_mode="crop",
    has_audio=True,
    cues=None,
    style=None,
    duration=0.0,
):
    """
    WYSIWYG caption video export:
    - For Latin/Romanized/English captions: renders pixel-exact RGBA PNG overlays with Google Fonts
      and composites via ffconcat overlay (matching Live Caption Overlay Preview 1:1).
    - For Indic/non-Latin scripts: uses libass with fontsdir + fixed 2-layer ASS.
    Preserves original audio untouched (-c:a copy) and applies non-distorting aspect reframing.
    """
    import shutil
    import tempfile

    exe = ffmpeg_exe or "ffmpeg"
    work_dir = os.path.dirname(os.path.abspath(output_path))
    inp_rel = os.path.relpath(os.path.abspath(input_path), work_dir)
    ass_name = os.path.basename(ass_path)
    out_name = os.path.basename(output_path)

    tw = int(out_w or src_w)
    th = int(out_h or src_h)
    needs_reframe = (aspect_ratio and aspect_ratio != "original") or (tw != src_w or th != src_h)

    crf_map = {"high": "17", "balanced": "21", "compact": "25"}
    crf = crf_map.get(quality, "17")

    use_pil_overlay = (
        isinstance(cues, list)
        and len(cues) > 0
        and not any(_has_non_latin_script(c.get("text", "")) for c in cues)
    )

    tmp_overlay_dir = None
    try:
        cmd = [exe, "-y", "-i", inp_rel]

        if use_pil_overlay:
            tmp_overlay_dir = tempfile.mkdtemp(prefix="cap_ov_", dir=work_dir)
            concat_path = _build_overlay_ffconcat(cues, style or {}, tw, th, duration, tmp_overlay_dir)
            concat_rel = os.path.relpath(concat_path, work_dir)
            cmd.extend(["-f", "concat", "-safe", "0", "-i", concat_rel])

            if needs_reframe and aspect_ratio != "original" and fit_mode == "blur_fill":
                fc = (
                    f"[0:v]split[bg_in][fg_in];"
                    f"[bg_in]scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},boxblur=24:6,setsar=1[bg];"
                    f"[fg_in]scale={tw}:{th}:force_original_aspect_ratio=decrease,setsar=1[fg];"
                    f"[bg][fg]overlay=(W-w)/2:(H-h)/2[base];"
                    f"[1:v]fps=30,format=rgba[cap];"
                    f"[base][cap]overlay=0:0:eof_action=pass:format=auto[v_out]"
                )
            elif needs_reframe and aspect_ratio != "original" and fit_mode == "pad":
                fc = (
                    f"[0:v]scale={tw}:{th}:force_original_aspect_ratio=decrease,"
                    f"pad={tw}:{th}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[base];"
                    f"[1:v]fps=30,format=rgba[cap];"
                    f"[base][cap]overlay=0:0:eof_action=pass:format=auto[v_out]"
                )
            elif needs_reframe:
                fc = (
                    f"[0:v]scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},setsar=1[base];"
                    f"[1:v]fps=30,format=rgba[cap];"
                    f"[base][cap]overlay=0:0:eof_action=pass:format=auto[v_out]"
                )
            else:
                fc = (
                    f"[1:v]fps=30,format=rgba[cap];"
                    f"[0:v][cap]overlay=0:0:eof_action=pass:format=auto[v_out]"
                )
            cmd.extend(["-filter_complex", fc, "-map", "[v_out]"])
            if has_audio:
                cmd.extend(["-map", "0:a?"])
        else:
            fonts_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fonts")
            ass_filter = f"ass={ass_name}"
            if os.path.isdir(fonts_dir):
                esc_fonts = fonts_dir.replace("\\", "/").replace(":", "\\:")
                ass_filter = f"ass={ass_name}:fontsdir='{esc_fonts}'"

            if needs_reframe and aspect_ratio != "original" and fit_mode == "blur_fill":
                fc = (
                    f"[0:v]split[bg_in][fg_in];"
                    f"[bg_in]scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},boxblur=24:6,setsar=1[bg];"
                    f"[fg_in]scale={tw}:{th}:force_original_aspect_ratio=decrease,setsar=1[fg];"
                    f"[bg][fg]overlay=(W-w)/2:(H-h)/2,{ass_filter}[v_out]"
                )
                cmd.extend(["-filter_complex", fc, "-map", "[v_out]"])
                if has_audio:
                    cmd.extend(["-map", "0:a?"])
            else:
                vf_parts = []
                if needs_reframe:
                    if aspect_ratio != "original" and fit_mode == "pad":
                        vf_parts.append(
                            f"scale={tw}:{th}:force_original_aspect_ratio=decrease,pad={tw}:{th}:(ow-iw)/2:(oh-ih)/2:black,setsar=1"
                        )
                    else:
                        vf_parts.append(
                            f"scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},setsar=1"
                        )
                vf_parts.append(ass_filter)
                cmd.extend(["-vf", ",".join(vf_parts)])

        cmd.extend([
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", crf,
            "-pix_fmt", "yuv420p",
        ])
        if has_audio:
            cmd.extend(["-c:a", "copy"])
        else:
            cmd.append("-an")

        cmd.extend(["-movflags", "+faststart", out_name])
        proc = subprocess.run(cmd, cwd=work_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=300)
        if proc.returncode != 0 or not os.path.exists(output_path):
            raise RuntimeError(proc.stderr[-600:] if proc.stderr else "FFmpeg caption burn-in failed")
        return output_path
    finally:
        if tmp_overlay_dir and os.path.isdir(tmp_overlay_dir):
            shutil.rmtree(tmp_overlay_dir, ignore_errors=True)
