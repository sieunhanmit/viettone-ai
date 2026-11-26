"""Lập minh chứng kiểm thử từ kết quả chấm của v1 (reports/v1) và v2 (reports):
  - nhật ký từng lượt (nhãn thật / AI đoán / kết luận app), CSV mở được bằng Excel
  - ma trận nhầm lẫn (có cột Nền) và tỷ lệ đúng theo thanh, cặp thanh hay nhầm
  - bảng trước/sau cải tiến trên cùng bộ kiểm thử
Chạy (từ Viettone-AI-main):  python scripts/evidence-report.py
Kết quả: reports/evidence/nhat-ky-kiem-thu.csv và reports/evidence/minh-chung.md
"""
import csv, os, math
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V1 = os.path.join(ROOT, "reports", "v1", "f0-knn-test-results.csv")
V2 = os.path.join(ROOT, "reports", "f0-knn-test-results.csv")
OUT = os.path.join(ROOT, "reports", "evidence")
os.makedirs(OUT, exist_ok=True)

TONES = ["Thanh ngang", "Thanh sắc", "Thanh huyền", "Thanh hỏi", "Thanh ngã", "Thanh nặng"]
SHORT = {t: t.replace("Thanh ", "").capitalize() for t in TONES}
NO_F0 = "(không có F0)"  # app không nghe được tiếng nói -> cột "Nền"
SUBSETS = {"that": "Người thật (người mới)", "tts": "Giọng máy giữ riêng"}
BADGE_WRONG = "Gợi ý cải thiện"          # app khẳng định "nghe giống thanh khác"
BADGE_UNSURE = {"Chưa đủ chắc chắn", "Cần lắng nghe kỹ hơn"}


def load(p):
    with open(p, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


v1, v2 = load(V1), load(V2)
key = lambda r: (r["subset"], r["file"])
v1map = {key(r): r for r in v1}
assert set(v1map) == {key(r) for r in v2}, "v1 và v2 phải chấm cùng một bộ kiểm thử"


def wilson(k, n, z=1.96):
    if n == 0:
        return (0, 0)
    p = k / n
    c = (p + z * z / (2 * n)) / (1 + z * z / n)
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return (c - h, c + h)


pct = lambda k, n: f"{100 * k / n:.0f}%" if n else "—"


def matrix_md(rows, title):
    cols = TONES + [NO_F0]
    lines = [f"**{title}** ({len(rows)} lượt)", "",
             "| Nhãn thật ↓ / AI đoán → | " + " | ".join(SHORT[t] for t in TONES) + " | Nền | Tỷ lệ đúng |",
             "|---|" + "---|" * (len(cols) + 1)]
    for t in TONES:
        R = [r for r in rows if r["truth"] == t]
        cells = []
        for c in cols:
            n = sum(1 for r in R if r["predicted"] == c)
            cells.append(f"**{n}**" if c == t else (str(n) if n else "·"))
        ok = sum(1 for r in R if r["predicted"] == t)
        lines.append(f"| {SHORT[t]} | " + " | ".join(cells) + f" | {ok}/{len(R)} = {pct(ok, len(R))} |")
    ok = sum(1 for r in rows if r["correct"] == "true")
    lo, hi = wilson(ok, len(rows))
    lines += ["", f"Tỷ lệ đúng chung: {ok}/{len(rows)} = {pct(ok, len(rows))} (khoảng tin cậy 95%: {lo*100:.0f}–{hi*100:.0f}%). Ô in đậm trên đường chéo là số lượt đúng; “·” là 0.", ""]
    return lines


def top_pairs(rows, n=4):
    c = Counter((r["truth"], r["predicted"]) for r in rows if r["correct"] != "true")
    return c.most_common(n)


def metrics(rows):
    n = len(rows)
    ok = sum(r["correct"] == "true" for r in rows)
    def tone(t):
        R = [r for r in rows if r["truth"] == t]
        return sum(r["correct"] == "true" for r in R), len(R)
    wrong = sum(r["badge"] == BADGE_WRONG for r in rows)
    unsure = sum(r["badge"] in BADGE_UNSURE for r in rows)
    return {"all": (ok, n), "hoi": tone("Thanh hỏi"), "nga": tone("Thanh ngã"), "wrong": (wrong, n), "unsure": (unsure, n)}


# ------------------------------------------------------------------ nhật ký từng lượt
log_path = os.path.join(OUT, "nhat-ky-kiem-thu.csv")
with open(log_path, "w", encoding="utf-8-sig", newline="") as f:
    w = csv.writer(f)
    w.writerow(["STT", "Bộ kiểm thử", "File", "Người nói", "Từ", "Nhãn thật",
                "AI đoán (v2)", "Đúng (v2)", "Phiếu bầu (v2)", "Kết luận app (v2)", "Điểm F0 (v2)",
                "AI đoán (v1)", "Đúng (v1)", "Kết luận app (v1)"])
    for i, r in enumerate(sorted(v2, key=lambda r: (r["subset"] != "that", r["truth"], r["file"])), 1):
        o = v1map[key(r)]
        w.writerow([i, SUBSETS[r["subset"]], r["file"], r["speaker"], r["word"], r["truth"],
                    r["predicted"], "Đúng" if r["correct"] == "true" else "Sai", r["votes"], r["badge"], r["f0Score"],
                    o["predicted"], "Đúng" if o["correct"] == "true" else "Sai", o["badge"]])

# ------------------------------------------------------------------ báo cáo markdown
md = ["# Minh chứng kiểm thử nhận diện thanh điệu", "",
      "Bộ kiểm thử không dùng để huấn luyện: 24 lượt giọng người thật (1 người, chưa có trong dữ liệu học) và 75 lượt của 3 giọng máy giữ riêng. "
      "Nhãn thật lấy từ thư mục; nhãn AI do mô hình trả về. “Trước cải tiến” = mô hình F0 v1, “sau cải tiến” = F0 v2 (đang dùng trong app). "
      "Nhật ký đầy đủ: `nhat-ky-kiem-thu.csv`.", ""]

md += ["## 1. Ma trận nhầm lẫn và tỷ lệ đúng theo thanh (sau cải tiến, v2)", ""]
for sub, label in SUBSETS.items():
    md += matrix_md([r for r in v2 if r["subset"] == sub], label)
md += matrix_md(v2, "Gộp cả hai bộ")

md += ["## 2. Cặp thanh hay bị nhầm nhất (v2)", ""]
for sub, label in list(SUBSETS.items()) + [("all", "Gộp cả hai bộ")]:
    rows = v2 if sub == "all" else [r for r in v2 if r["subset"] == sub]
    pairs = ", ".join(f"{SHORT[a].lower()} → {SHORT.get(b, b).lower()} ({n} lượt)" for (a, b), n in top_pairs(rows))
    md.append(f"- **{label}:** {pairs}")
md.append("")

md += ["## 3. So sánh trước/sau trên cùng bộ kiểm thử", ""]
labels = [("all", "Tỷ lệ đúng chung"), ("hoi", "Tỷ lệ đúng thanh hỏi"), ("nga", "Tỷ lệ đúng thanh ngã"),
          ("wrong", "Tỷ lệ báo sai một phát âm đúng"), ("unsure", "Tỷ lệ lượt trả lời “chưa chắc”")]
for sub, label in list(SUBSETS.items()) + [("all", "Gộp cả hai bộ")]:
    A = metrics(v1 if sub == "all" else [r for r in v1 if r["subset"] == sub])
    B = metrics(v2 if sub == "all" else [r for r in v2 if r["subset"] == sub])
    md += [f"**{label}**", "", "| Chỉ số (trên cùng tập kiểm thử) | Trước cải tiến (v1) | Sau cải tiến (v2) |", "|---|---|---|"]
    for k, name in labels:
        (a, an), (b, bn) = A[k], B[k]
        md.append(f"| {name} | {a}/{an} = {pct(a, an)} | {b}/{bn} = {pct(b, bn)} |")
    # so từng lượt
    rows2 = v2 if sub == "all" else [r for r in v2 if r["subset"] == sub]
    only1 = sum(1 for r in rows2 if v1map[key(r)]["correct"] == "true" and r["correct"] != "true")
    only2 = sum(1 for r in rows2 if v1map[key(r)]["correct"] != "true" and r["correct"] == "true")
    md += ["", f"So từng lượt: {only1} lượt chỉ v1 đúng, {only2} lượt chỉ v2 đúng.", ""]

md += ["Định nghĩa: “báo sai một phát âm đúng” = người học đọc đúng thanh mục tiêu nhưng app khẳng định “nghe giống thanh khác” (huy hiệu “Gợi ý cải thiện”). "
       "“Chưa chắc” = huy hiệu “Chưa đủ chắc chắn” hoặc “Cần lắng nghe kỹ hơn”. Mọi file kiểm thử được coi là phát âm đúng thanh của thư mục chứa nó.", ""]

md_path = os.path.join(OUT, "minh-chung.md")
open(md_path, "w", encoding="utf-8").write("\n".join(md))
print("\n".join(md))
print(f"\nĐã ghi {os.path.relpath(log_path, ROOT)} và {os.path.relpath(md_path, ROOT)}")
