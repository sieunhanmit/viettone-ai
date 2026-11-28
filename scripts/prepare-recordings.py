"""
Chuẩn bị file thu âm (m4a/mp3/wav từ điện thoại) trước khi đưa vào data:
  1. Đổi sang WAV PCM 16-bit, một kênh, 48 kHz (cùng tần số với dữ liệu học).
  2. Giảm tiếng ồn nền (lọc phổ, lấy mẫu tiếng ồn từ đoạn yên lặng nhất của chính file).
  3. Cắt khoảng trống đầu và cuối (giữ lề 0,1 giây để không mất phụ âm đầu / đuôi thanh).
  4. Chuẩn hoá âm lượng (đỉnh -3 dBFS).

File gốc KHÔNG bị sửa. Kết quả ghi ra 2 nơi:
  - <out>/      : bản đã làm sạch (dùng để chấm chữ mới)
  - <out>_goc/  : bản chỉ đổi định dạng, giữ nguyên tiếng ồn và khoảng trống
                  (để so: app thật nghe tiếng chưa làm sạch, nên cần biết kết quả trên cả hai)

Chạy (từ thư mục Viettone-AI-main):
  python scripts/prepare-recordings.py --in ../new-data --out ../data/test/moi
Thư mục vào phải có 6 thư mục con "Thanh ngang", "Thanh sắc", ... như hướng dẫn thu âm.
"""
import argparse
import csv
import os
import re
import sys
import unicodedata
import wave

import av
import numpy as np
import noisereduce as nr

SR = 48000  # cùng tần số với dữ liệu dựng bộ mẫu (round 1–4 đều 48 kHz)
TONES = ["Thanh ngang", "Thanh sắc", "Thanh huyền", "Thanh hỏi", "Thanh ngã", "Thanh nặng"]
AUDIO_EXT = (".m4a", ".mp3", ".wav", ".aac", ".ogg", ".webm", ".3gp", ".amr", ".flac")
# Hai kiểu tên được chấp nhận:
#   "chữ__TenNguoiDoc__01"         (theo hướng dẫn)
#   "chữ - Tên người đọc"          (kiểu nhóm đang đặt, ví dụ "bò - Hà"), lần 2: "bò - Hà 2" hoặc "bò - Hà (2)"
NAME_RE = re.compile(r"^(?P<word>[^_]+)__(?P<speaker>[A-Za-z0-9]+)__(?P<take>\d+)$")
NAME_RE_DASH = re.compile(r"^(?P<word>\S+)\s*-\s*(?P<speaker>.+?)(?:\s*\(?(?P<take>\d+)\)?)?$")


def ascii_name(name):
    """'Hà' → 'Ha', 'Gia Huy' → 'GiaHuy' (tên người đọc trong tên file đầu ra)"""
    s = unicodedata.normalize("NFD", name.replace("đ", "d").replace("Đ", "D"))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return "".join(part[:1].upper() + part[1:] for part in re.split(r"\s+", s.strip()) if part)


class Parsed:
    def __init__(self, word, speaker, take):
        self.word, self.speaker, self.take = word, speaker, take

    def group(self, k):
        return getattr(self, k)


def parse_name(stem):
    m = NAME_RE.match(stem)
    if m:
        return Parsed(m.group("word"), m.group("speaker"), f"{int(m.group('take')):02d}")
    m = NAME_RE_DASH.match(stem)
    if m:
        return Parsed(m.group("word").lower(), ascii_name(m.group("speaker")), f"{int(m.group('take') or 1):02d}")
    # Chỉ có chữ, không ghi tên người đọc (ví dụ "bõ.m4a"): gán người đọc "KhongTen"
    if re.fullmatch(r"\S+", stem):
        return Parsed(stem.lower(), "KhongTen", "01")
    return None


def nfc(s):
    return unicodedata.normalize("NFC", s)


TONE_MARKS = {"̀", "́", "̃", "̉", "̣"}  # huyền, sắc, ngã, hỏi, nặng


def base_syllable(word):
    """Bỏ dấu thanh (giữ â, ă, ơ...): 'nạ' → 'na', 'mẽ' → 'me'"""
    return nfc("".join(c for c in unicodedata.normalize("NFD", word) if c not in TONE_MARKS))


def decode(path):
    """Giải mã mọi định dạng PyAV/FFmpeg hỗ trợ → mảng float32 một kênh 44,1 kHz"""
    with av.open(path) as f:
        stream = next(s for s in f.streams if s.type == "audio")
        res = av.AudioResampler(format="flt", layout="mono", rate=SR)
        chunks = []
        for frame in f.decode(stream):
            for out in res.resample(frame):
                chunks.append(out.to_ndarray().reshape(-1))
        for out in res.resample(None):
            chunks.append(out.to_ndarray().reshape(-1))
    return np.concatenate(chunks).astype(np.float32) if chunks else np.zeros(0, np.float32)


FRAME = int(0.02 * SR)  # 20 ms
HOP = int(0.01 * SR)    # 10 ms


def frame_rms(x, frame=FRAME, hop=HOP):
    n = max(0, 1 + (len(x) - frame) // hop)
    if n == 0:
        return np.zeros(0)
    idx = np.arange(frame)[None, :] + hop * np.arange(n)[:, None]
    return np.sqrt(np.mean(x[idx] ** 2, axis=1))


def snr_db(x):
    r = frame_rms(x)
    if len(r) == 0:
        return 0.0
    floor = max(np.percentile(r, 15), 1e-5)
    speech = r[r >= max(0.018, floor * 3)]
    return float(min(60.0, 20 * np.log10(speech.mean() / floor))) if len(speech) else 0.0


def denoise(x):
    """Lọc phổ: mẫu tiếng ồn = 0,3 giây yên lặng nhất trong file (nếu có)"""
    r = frame_rms(x)
    if len(r) < 40:
        return x
    win = 30  # 30 khung × 10 ms = 0,3 s
    sums = np.convolve(r, np.ones(win), mode="valid")
    start = int(np.argmin(sums)) * HOP
    noise = x[start:start + win * HOP + FRAME]
    return nr.reduce_noise(y=x, sr=SR, y_noise=noise, stationary=True, prop_decrease=0.85).astype(np.float32)


def trim(x, pad_s=0.10):
    """Cắt khoảng trống đầu/cuối theo năng lượng, giữ lề pad_s giây"""
    r = frame_rms(x)
    if len(r) == 0:
        return x, False
    floor = np.percentile(r, 15)
    thr = max(0.01, floor * 3, r.max() * 0.06)
    active = np.where(r >= thr)[0]
    if len(active) < 5:
        return x, False
    a = max(0, active[0] * HOP - int(pad_s * SR))
    b = min(len(x), active[-1] * HOP + FRAME + int(pad_s * SR))
    return x[a:b], True


def normalize(x, peak_db=-3.0):
    p = float(np.max(np.abs(x))) if len(x) else 0.0
    return x * (10 ** (peak_db / 20) / p) if p > 1e-4 else x


def write_wav(path, x):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pcm = np.clip(x, -1, 1)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((pcm * 32767).astype("<i2").tobytes())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="inp", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--no-denoise", action="store_true", help="chỉ đổi định dạng và cắt khoảng trống")
    args = ap.parse_args()
    out_raw = args.out.rstrip("/\\") + "_goc"

    rows, problems = [], []
    for tone in TONES:
        src_dir = None
        if os.path.isdir(args.inp):
            for d in os.listdir(args.inp):
                if nfc(d).lower() == tone.lower():
                    src_dir = os.path.join(args.inp, d)
        if not src_dir:
            problems.append(f"Thiếu thư mục '{tone}'")
            continue
        for fn in sorted(os.listdir(src_dir)):
            if not fn.lower().endswith(AUDIO_EXT):
                continue
            stem = nfc(os.path.splitext(fn)[0]).strip()
            m = parse_name(stem)
            if not m:
                problems.append(f"{tone}/{fn}: tên chưa đúng mẫu 'chữ - Tên' hoặc 'chữ__TenNguoiDoc__01'")
            # Tên file đầu ra theo quy ước của công cụ chấm: chữ__NguoiDoc__lần
            out_stem = f"{m.word}__{m.speaker}__{m.take}" if m else re.sub(r"\s+", "_", stem)
            src = os.path.join(src_dir, fn)
            try:
                x = decode(src)
            except Exception as e:  # noqa: BLE001
                problems.append(f"{tone}/{fn}: không đọc được ({e})")
                continue
            dur0 = len(x) / SR
            snr0 = snr_db(x)
            # Bản gốc: chỉ đổi định dạng
            write_wav(os.path.join(out_raw, tone, out_stem + ".wav"), x)
            # Bản làm sạch
            y = x if args.no_denoise else denoise(x)
            y, found = trim(y)
            y = normalize(y)
            dur1 = len(y) / SR
            snr1 = snr_db(np.concatenate([np.zeros(int(0.2 * SR), np.float32), y]))
            note = ""
            if not found:
                note = "không thấy giọng đọc"
            elif dur1 < 0.25:
                note = "quá ngắn"
            elif dur1 > 2.5:
                note = "dài bất thường (có thể có 2 chữ trong 1 file)"
            if note:
                problems.append(f"{tone}/{fn}: {note}")
            write_wav(os.path.join(args.out, tone, out_stem + ".wav"), y)
            rows.append({
                "thanh": tone, "file_goc": fn, "file": out_stem + ".wav",
                "chu": m.group("word") if m else "", "nguoi_doc": m.group("speaker") if m else "",
                "lan": m.group("take") if m else "",
                "do_dai_goc_s": f"{dur0:.2f}", "do_dai_sau_s": f"{dur1:.2f}",
                "snr_goc_db": f"{snr0:.0f}", "ghi_chu": note,
            })

    os.makedirs(args.out, exist_ok=True)
    rep = os.path.join(args.out, "_bao-cao-xu-ly.csv")
    with open(rep, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()) if rows else ["thanh"])
        w.writeheader()
        w.writerows(rows)

    # Tóm tắt: đủ 2 lần đọc cho mỗi chữ × thanh × người chưa
    have = {}
    for r in rows:
        if r["chu"]:
            have.setdefault((r["nguoi_doc"], base_syllable(r["chu"])), set()).add((r["thanh"], r["lan"]))
    print(f"Đã xử lý {len(rows)} file → {args.out} (đã làm sạch) và {out_raw} (giữ nguyên)")
    for (spk, word), s in sorted(have.items()):
        tones_ok = {t for t, _ in s}
        missing = [t.replace("Thanh ", "") for t in TONES if t not in tones_ok]
        takes = len(s)
        flag = "" if not missing and takes >= 12 else "  ← còn thiếu"
        print(f"  {spk:12} {word:6} {takes:2} file" + (f", thiếu thanh: {', '.join(missing)}" if missing else "") + flag)
    if problems:
        print("\nCần xem lại:")
        for p in problems:
            print("  - " + p)
    print(f"\nBáo cáo từng file: {rep}")


if __name__ == "__main__":
    sys.exit(main())
