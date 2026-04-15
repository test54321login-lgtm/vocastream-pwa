# ═══════════════════════════════════════════════════════════════════════════
# VocaStream — Natural Voice Engine (Kaggle Notebook)
# Run this ONCE per session. Copy the printed ngrok URL to Vercel env vars.
# ═══════════════════════════════════════════════════════════════════════════

# ── CELL 1: Install dependencies ───────────────────────────────────────────
!pip install flask flask-cors pyngrok transformers scipy torch -q

# ── CELL 2: Full server code ───────────────────────────────────────────────
import os, torch, uuid, re
import scipy.io.wavfile as wavfile
from flask import Flask, request, send_file, jsonify
from flask_cors import CORS
from pyngrok import ngrok
from transformers import VitsModel, AutoTokenizer

app = Flask(__name__)
CORS(app)  # Allow all origins

# ── Security: Internal secret key (must match Vercel proxy) ───────────────
INTERNAL_SECRET = "SELLSHOUT_INTERNAL_SECRET_99"
WORKING_DIR     = "/kaggle/working/"
device          = "cuda" if torch.cuda.is_available() else "cpu"

print(f"🖥️  Device: {device}")

# ── Model registry (4 languages) ──────────────────────────────────────────
# NOTE: Odia (ory) uses Facebook MMS model
MODELS = {
    "english": "facebook/mms-tts-eng",
    "hindi":   "facebook/mms-tts-hin",
    "bengali": "facebook/mms-tts-ben",
    "odia":    "facebook/mms-tts-ory",   # Odia language added
}

model_cache = {}

def load_model(lang):
    """Load and cache model — downloads on first call, instant after."""
    if lang not in model_cache:
        model_id = MODELS.get(lang, MODELS["english"])
        print(f"📦 Loading {lang} model ({model_id})...")
        tokenizer = AutoTokenizer.from_pretrained(model_id)
        model     = VitsModel.from_pretrained(model_id).to(device)
        model.eval()  # inference mode
        model_cache[lang] = (tokenizer, model)
        print(f"✅ {lang} model ready")
    return model_cache[lang]

# ── Pre-load English on startup so first request is fast ──────────────────
print("🔥 Pre-loading English model...")
load_model("english")
print("✅ Server ready!\n")


# ═══════════════════════════════════════════════════════════════════════════
# ROUTE: POST /generate-internal
# Accepts: form data — text (str), lang (str)
# Returns: audio/wav binary
# ═══════════════════════════════════════════════════════════════════════════
@app.route('/generate-internal', methods=['POST'])
def generate_voice():

    # ── Security check ────────────────────────────────────────────────────
    if request.headers.get('X-Internal-Key') != INTERNAL_SECRET:
        print("⛔ Unauthorized request blocked")
        return jsonify({"error": "Unauthorized"}), 403

    try:
        # ── Parse request ─────────────────────────────────────────────────
        # Supports both form data and JSON body
        if request.is_json:
            data = request.get_json()
            text = data.get('text', '').strip()
            lang = data.get('lang', data.get('language', 'english')).strip().lower()
        else:
            text = request.form.get('text', '').strip()
            lang = request.form.get('lang', 'english').strip().lower()

        # Normalize language codes → model keys
        lang_map = {
            'en':      'english',
            'english': 'english',
            'hi':      'hindi',
            'hindi':   'hindi',
            'bn':      'bengali',
            'bengali': 'bengali',
            'or':      'odia',
            'ori':     'odia',
            'ory':     'odia',
            'odia':    'odia',
            'odiya':   'odia',
        }
        lang = lang_map.get(lang, 'english')

        print(f"📥 Request: lang={lang}, text_len={len(text)}, text_preview={text[:60]}...")

        if not text:
            return jsonify({"error": "Text is empty"}), 400

        # Enforce max length (safety)
        text = text[:5000]

        # ── Clean text for TTS ─────────────────────────────────────────────
        # Remove content that trips up TTS models
        clean = text
        clean = re.sub(r'https?://\S+', '', clean)       # URLs
        clean = re.sub(r'\[.*?\]|\(.*?\)', '', clean)     # brackets
        clean = re.sub(r'[#*_~`|]', '', clean)            # markdown symbols
        clean = re.sub(r'\s+', ' ', clean).strip()        # collapse spaces

        if not clean:
            return jsonify({"error": "No speakable text after cleaning"}), 400

        # ── Generate audio ─────────────────────────────────────────────────
        tokenizer, model = load_model(lang)

        inputs = tokenizer(clean, return_tensors="pt").to(device)

        with torch.no_grad():
            output = model(**inputs).waveform

        # ── Save and return WAV ────────────────────────────────────────────
        filename  = f"{uuid.uuid4()}.wav"
        filepath  = os.path.join(WORKING_DIR, filename)
        audio_arr = output.cpu().float().numpy().squeeze()

        wavfile.write(filepath, rate=model.config.sampling_rate, data=audio_arr)

        print(f"✅ Generated: {filename} ({os.path.getsize(filepath)} bytes)")

        return send_file(
            filepath,
            mimetype="audio/wav",
            as_attachment=False,
            download_name=filename
        )

    except Exception as e:
        import traceback
        traceback.print_exc()
        print(f"❌ Error: {str(e)}")
        return jsonify({"error": str(e)}), 500


# ── CELL 3: Health check route ─────────────────────────────────────────────
@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        "status":          "ok",
        "device":          device,
        "loaded_models":   list(model_cache.keys()),
        "available_langs": list(MODELS.keys())
    })


# ── CELL 4: Start ngrok + Flask ────────────────────────────────────────────
# Replace with your ngrok auth token from https://dashboard.ngrok.com
NGROK_TOKEN = "3B7pCxjSNMFUKHiXGtx3BHFqD0z_71ki1SwoJkeSGC4WxsAfD"

ngrok.set_auth_token(NGROK_TOKEN)

# Kill any existing tunnels first
ngrok.kill()

# Start fresh tunnel
tunnel     = ngrok.connect(5000, bind_tls=True)
public_url = tunnel.public_url

print(f"\n{'='*60}")
print(f"✅  VOCASTREAM ENGINE IS LIVE")
print(f"{'='*60}")
print(f"\n🔗 Endpoint URL (copy this to Vercel):")
print(f"\n   {public_url}/generate-internal\n")
print(f"{'='*60}")
print(f"⚙️  Add to Vercel env vars:")
print(f"   NGROK_TTS_URL = {public_url}/generate-internal")
print(f"{'='*60}\n")

# Start Flask (blocking — keep notebook alive)
app.run(port=5000, host='0.0.0.0', debug=False, use_reloader=False)
