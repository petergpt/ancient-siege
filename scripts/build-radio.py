"""Render the original radio script offline with Kokoro-82M and export one indexed mono bank."""
import argparse
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx import Kokoro


OPERATORS = [
    ("0-scout", "Finch. Eye is live.", "af_bella", 1.11),
    ("0-warden", "Lock. Chime set.", "bm_george", 1.13),
    ("0-quartermaster", "Pack. Ammo here.", "am_adam", 1.04),
    ("0-medic", "Patch. Hold still.", "bf_alice", 1.05),
    ("0-trickster", "Cue. Echo away.", "am_michael", 1.12),
    ("1-scout", "Rook. Eye is up.", "bm_fable", 1.12),
    ("1-warden", "Latch. Chime armed.", "af_nicole", 1.10),
    ("1-quartermaster", "Mule. Supply is down.", "am_fenrir", 1.08),
    ("1-medic", "Stitch. Patching you.", "bf_emma", 1.09),
    ("1-trickster", "Echo. Sending a decoy.", "af_sky", 1.15),
]
PUBLIC = [
    "Siege begins", "Charge armed", "Charge disarmed", "Ancient breached",
    "Pit active", "Boss down", "Horn of Battle", "Aegis claimed",
    "Aegis reforming", "Structure down",
    "Radiant Ancient exposed", "Dire Ancient exposed",
    "Radiant has one inner tower left", "Dire has one inner tower left",
    "Siege surge. Siege creeps have priority on every wave.",
    "Closing siege. Regular creeps deal fifty percent more structure damage.",
    "Final minute. Start the last plant by thirty-nine twenty-one.",
    "Radiant Ancient armed", "Dire Ancient armed",
    "Radiant Ancient disarmed", "Dire Ancient disarmed",
    "Radiant Ancient detonated", "Dire Ancient detonated",
    "South Tormentor chasm priming", "North Tormentor chasm priming",
]

SITE_LINES = {
    "Radiant Ancient armed": "Radiant Ancient. Charge armed.",
    "Dire Ancient armed": "Dire Ancient. Charge armed.",
    "Radiant Ancient disarmed": "Radiant Ancient. Charge disarmed.",
    "Dire Ancient disarmed": "Dire Ancient. Charge disarmed.",
    "Radiant Ancient detonated": "Radiant Ancient. Charge detonated.",
    "Dire Ancient detonated": "Dire Ancient. Charge detonated.",
}

# Time through the complete place name in each mastered clip, including bank lead.
CHASM_PLACE_END = {
    "en": {"North Tormentor chasm priming": 1.43, "South Tormentor chasm priming": 1.48},
    "es": {"North Tormentor chasm priming": 1.55, "South Tormentor chasm priming": 1.48},
}

# Either operator uniform can be assigned to either side of the battlefield.
AEGIS_HOLDERS = [(side, name) for side in ("Radiant", "Dire")
                 for name in ("Finch", "Lock", "Pack", "Patch", "Cue", "Rook", "Latch", "Mule", "Stitch", "Echo")]

# Spanish callsigns stay recognizable over a mixed-language team channel.
SPANISH = {
    "0-scout": "Finch. Ojo activo.",
    "0-warden": "Lock. Alarma lista.",
    "0-quartermaster": "Pack. Munición aquí.",
    "0-medic": "Patch. No te muevas.",
    "0-trickster": "Cue. Señuelo en marcha.",
    "1-scout": "Rook. Ojo desplegado.",
    "1-warden": "Latch. Alarma armada.",
    "1-quartermaster": "Mule. Suministros listos.",
    "1-medic": "Stitch. Voy a curarte.",
    "1-trickster": "Echo. Envío un señuelo.",
    "Siege begins": "Comienza el asedio.",
    "Charge armed": "Carga armada.",
    "Charge disarmed": "Carga desactivada.",
    "Ancient breached": "Ancestro destruido.",
    "Pit active": "Foso activo.",
    "Boss down": "Jefe abatido.",
    "Horn of Battle": "Cuerno de batalla.",
    "Aegis claimed": "Égida recogida.",
    "Aegis reforming": "La Égida está reviviendo a su portador.",
    "Structure down": "Estructura destruida.",
    "Radiant Ancient exposed": "El Ancestro de Radiant está expuesto.",
    "Dire Ancient exposed": "El Ancestro de Dire está expuesto.",
    "Radiant has one inner tower left": "A Radiant le queda una torre interior.",
    "Dire has one inner tower left": "A Dire le queda una torre interior.",
    "Siege surge. Siege creeps have priority on every wave.": "Asedio reforzado. Las unidades de asedio tienen prioridad en cada oleada.",
    "Closing siege. Regular creeps deal fifty percent more structure damage.": "Asedio final. Las unidades normales infligen un cincuenta por ciento más de daño a las estructuras.",
    "Final minute. Start the last plant by thirty-nine twenty-one.": "Último minuto. Inicia la última carga a más tardar en el minuto treinta y nueve con veintiún segundos.",
    "Radiant Ancient armed": "Ancestro de Radiant. Carga armada.",
    "Dire Ancient armed": "Ancestro de Dire. Carga armada.",
    "Radiant Ancient disarmed": "Ancestro de Radiant. Carga desactivada.",
    "Dire Ancient disarmed": "Ancestro de Dire. Carga desactivada.",
    "Radiant Ancient detonated": "Ancestro de Radiant. La carga ha detonado.",
    "Dire Ancient detonated": "Ancestro de Dire. La carga ha detonado.",
    "South Tormentor chasm priming": "Preparando la sima sur del Tormentor.",
    "North Tormentor chasm priming": "Preparando la sima norte del Tormentor.",
}
for side, name in AEGIS_HOLDERS:
    key = f"{side} {name} holds the Aegis"
    PUBLIC.append(key)
    SITE_LINES[key] = f"{name} of {side} holds the Aegis."
    SPANISH[key] = f"{name} de {side} lleva la Égida."


def render(folder, root, language):
    options = ort.SessionOptions()
    options.inter_op_num_threads = 1
    options.intra_op_num_threads = 4
    session = ort.InferenceSession(str(folder / "kokoro-v1.0.int8.onnx"), options,
                                   providers=["CPUExecutionProvider"])
    model = Kokoro.from_session(session, str(folder / "voices-v1.0.bin"))
    available = set(model.get_voices())
    lines = OPERATORS + [(text, SITE_LINES.get(text, text.rstrip(".") + "."), "am_eric", 1.10) for text in PUBLIC]
    cues, bank, cursor = {}, [], 0
    for key, text, voice, speed in lines:
        if voice not in available:
            raise ValueError("Missing voice preset " + voice)
        lang = "en-gb" if voice.startswith("b") else "en-us"
        if language == "es":
            text = SPANISH[key]
            # Retain each operator's timbre while blending a Spanish voice anchor.
            anchor = "ef_dora" if voice[1] == "f" else ("em_alex" if key.startswith("0") else "em_santa")
            voice = .55 * model.get_voice_style(voice) + .45 * model.get_voice_style(anchor)
            lang = "es"
        samples, rate = model.create(text, voice=voice, speed=speed, lang=lang)
        samples = np.asarray(samples, dtype=float)
        hz = np.fft.rfftfreq(len(samples), 1 / rate)
        response = hz / np.sqrt(hz**2 + 150**2) / np.sqrt(1 + (hz / 4800)**6)
        samples = np.fft.irfft(np.fft.rfft(samples) * response, n=len(samples))
        samples = .78 * np.tanh(samples * 2.1 / max(.16, np.max(abs(samples))))
        ramp = max(1, int(.008 * rate))
        samples[:ramp] *= np.linspace(0, 1, ramp)
        samples[-ramp:] *= np.linspace(1, 0, ramp)
        padded = np.concatenate((np.zeros(round(.08 * rate)), samples, np.zeros(round(.14 * rate))))
        cues[key] = {"line": text, "start": round(cursor / rate, 5), "duration": round(len(padded) / rate, 5)}
        if key in CHASM_PLACE_END[language]:
            cues[key]["identifiesAt"] = CHASM_PLACE_END[language][key]
        bank.append(padded)
        cursor += len(padded)
    assets = root / "assets"
    suffix = "-es" if language == "es" else ""
    sf.write(assets / ("siege-radio" + suffix + ".mp3"), np.concatenate(bank), rate, format="MP3",
             bitrate_mode="VARIABLE", compression_level=.72)
    (root / ("client/radio-cues" + suffix + ".js")).write_text("// Generated by scripts/build-radio.py. Offsets are seconds.\n"
        + "export const RADIO_CUES=" + json.dumps(cues, ensure_ascii=False, indent=2) + ";\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("model_directory", type=Path)
    p.add_argument("--language", choices=["en", "es"], default="en")
    p.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1])
    args = p.parse_args()
    (args.output / "assets").mkdir(parents=True, exist_ok=True)
    (args.output / "client").mkdir(parents=True, exist_ok=True)
    render(args.model_directory, args.output, args.language)
