# Minh chứng: Phản hồi học tập an toàn

**Yêu cầu:** chỉ đưa gợi ý chắc chắn khi đủ tín hiệu; nếu không, phát mẫu chuẩn để người học tự so và đọc lại; mở rộng sang âm tiết khác sau khi đã kiểm chứng.
**Minh chứng:** demo ca "chưa chắc", kiểm thử một số âm tiết ngoài tập huấn luyện.

Mọi số liệu dưới đây chạy lại được bằng các script trong `scripts/` (ghi ở từng mục).

---

## 1. Bé Lạc trả lời theo 3 kiểu

| Kiểu | Khi nào | Bé Lạc làm gì | Ảnh |
|---|---|---|---|
| **1. Chắc chắn** | Đủ phiếu, giọng rõ hơn tiếng nền | Khen, hoặc nói "nghe giống thanh X hơn" (ngưỡng chặt hơn) | `anh/1-khen-dung.jpg`, `anh/3-ket-luan-sau-2-lan.jpg` |
| **2. Chưa chắc** | Có giọng nhưng chưa đủ căn cứ | **Không chỉ cách sửa**; tự phát giọng mẫu; nút "So mẫu và giọng mình", "Nghe giọng mình", "Đọc lại"; mời đọc thêm 1 lần | `anh/2-chua-chac-phat-mau.jpg`, `anh/4-hai-lan-van-chua-chac.jpg` |
| **3. Chưa nghe rõ** | Chỉ có tiếng nền, quá nhỏ | Không chấm điểm, chỉ mời đọc lại | `anh/5-chua-nghe-ro.jpg` |

Chữ chưa kiểm chứng (bo, hoa) luôn ở kiểu 2: `anh/6-chu-dang-kiem-chung.jpg`.

**Khi nào được kết luận** (cả ba điều kiện):
1. **Đủ phiếu:** khen khi ≥ 6/9 phiếu cùng một thanh (mẫu giọng người thật tính 2 phiếu); nói "nghe giống thanh khác" chỉ khi **toàn bộ 9 mẫu** cùng một thanh khác.
2. **Giọng rõ:** tỉ lệ tín hiệu/nhiễu ≥ 15 dB.
3. **Đường cao độ tin cậy** (đủ khung có tiếng, độ rõ cao độ đạt ngưỡng).

Đọc lại cùng thanh trong 2 phút sau một lần "chưa chắc": **gộp phiếu 2 lần** (18 phiếu), khen khi ≥ 14/18, nói "nghe giống thanh khác" chỉ khi 18/18.

---

## 2. Ngưỡng chọn bằng số liệu, không tự đặt

Script: `scripts/calibrate-confidence.ts` (kết quả đầy đủ: `reports/calibration.txt`).
Cách đo: kiểm chứng bỏ-một-giọng trên bộ mẫu học round 5 (464 mẫu, 26 giọng). Mọi mẫu đều là **đọc đúng**, nên khi app chắc chắn mà đoán khác thanh, đó là một lần **báo sai một phát âm đúng**.

**Một lần đọc:**

| Ngưỡng để nói "bạn đọc sai" | Báo sai phát âm đúng |
|---|---|
| 7/9 (trước) | 36/464 (8%) |
| 8/9 | 14/464 (3%) |
| **9/9 (đang dùng)** | **3/464 (1%)** |

Khi thanh dẫn đầu có 7/9 phiếu, thanh đoán chỉ đúng 63%; 8/9 đúng 74%; 9/9 đúng 88%.
Kiểm tra ổn định (k = 7/9/11) không thêm vào, vì khi đã có ≥ 7/9 phiếu thì kết quả luôn ổn định.

**Gộp 2 lần đọc** (613 cặp cùng giọng, cùng thanh, khác chữ):

| Phiếu gộp | Thanh đoán đúng |
|---|---|
| 18/18 | 100% |
| 17/18 | 100% |
| 14–16/18 | 86–90% |
| 13/18 | 65% |

Ngưỡng đang dùng: khen ≥ 14/18 (đúng 92%), báo "thanh khác" 18/18: **0 lần báo sai** trên 613 cặp.

---

## 3. Kiểm thử file khó

Script: `scripts/test-edge-cases.ts` (bảng đầy đủ: `reports/edge-cases.md`).
Từ 99 lượt đọc thật trong bộ kiểm tra, tự tạo 9 loại file khó; mỗi lượt chạy đúng luồng của app. Mọi file là phát âm đúng.

| | Trước (ngưỡng cũ) | Sau (ngưỡng mới) |
|---|---|---|
| **Báo sai một phát âm đúng** | **46** | **4** |
| Khen đúng | 53 | 43 |
| Chưa chắc | 576 | 628 |
| Chưa nghe rõ | 216 | 216 |

Loại "người nói chuyện phía sau": báo sai 22 → 3. "Không nói gì" và "rất nhỏ": 100% rơi vào kiểu 3.

---

## 4. Trước / sau trên bộ kiểm tra cố định

Script: `npm run eval:f0-knn` (`reports/f0-knn-test-results.csv`).

**75 lượt giọng máy giữ riêng (không trùng giọng với dữ liệu học):**

| Chỉ số | Trước (round 4, ngưỡng cũ) | Sau (round 5, ngưỡng mới) |
|---|---|---|
| Đoán đúng thanh | 33/75 (44%) | 34/75 (45%) |
| Khen | 4 | 3 |
| **Báo sai phát âm đúng** | **2** | **0** |
| Chưa chắc | 69 (92%) | 72 (96%) |

Bộ 24 lượt người thật cũ: báo sai 2 → 0. Từ round 5, giọng này **trùng** với người đọc trong dữ liệu học mới, nên không còn dùng để đo độ chính xác với người mới (kiểm tra người thật mới sẽ làm sau).

---

## 5. Thêm giọng người thật vào dữ liệu học (round 5)

Dữ liệu mới: 3 người đọc (Hà, Huy, và một bạn chưa ghi tên), 80 file m4a, đã đổi sang WAV, giảm ồn, cắt khoảng trống (`scripts/prepare-recordings.py`).
Chia trước khi xem kết quả:
- **Chữ để học:** na, va, me → thêm vào bộ mẫu (round 5 = round 4 + 48 file giọng thật).
- **Chữ giữ riêng:** bo, hoa → không bao giờ đưa vào học, dùng để kiểm thử ngoài tập huấn luyện.

**Giọng thật, giấu từng người khi chấm** (chữ na, va, me):

| Chữ | Số lượt | Đoán đúng | Khen | Báo sai | Chưa chắc |
|---|---|---|---|---|---|
| na | 16 | 10 (63%) | 5 | 0 | 11 |
| va | 16 | 8 (50%) | 4 | 0 | 12 |
| me | 16 | 8 (50%) | 6 | 0 | 10 |

---

## 6. Chữ ngoài tập huấn luyện (bo, hoa)

Script: `npx tsx scripts/evaluate-f0-knn.ts --subsets moi,moi_goc` (`reports/round5-tren-chu-moi/`).
32 lượt (3 người × 2 chữ × đủ thanh có thu). **Cùng người đọc với dữ liệu học**, nhưng **chữ chưa từng học**. Giữ nguyên mọi ngưỡng.

| Chữ | Bộ mẫu | Đoán đúng | Khen | Báo sai | Chưa chắc |
|---|---|---|---|---|---|
| bo | round 4 | 10/16 (62%) | 4 | 0 | 12 |
| bo | round 5 | 9/16 (56%) | 5 | **1** | 10 |
| hoa | round 4 | 7/16 (44%) | 3 | 0 | 13 |
| hoa | round 5 | 8/16 (50%) | 4 | **1** | 11 |
| *ma (đối chiếu)* | *round 5, giọng máy giữ riêng* | *4/16 (25%)* | *0* | *0* | *16* |

Hai lượt báo sai đều là **thanh nặng của cùng một người đọc** ("bọ", "họa"): đường cao độ gần như phẳng, giống thanh ngang. Có thể do cách đọc, hoặc do giới hạn chỉ dùng cao độ (thanh nặng đặc trưng bởi ngắt giọng). Cần cô nghe xác nhận lại 2 file này.

Bản giữ nguyên tiếng ồn (không giảm ồn): đúng 16/32, khen 8, báo sai 3 (thêm 1 lượt "hõa" thanh ngã).

---

## 7. Quyết định mở chữ

Luật (chốt trước khi có số): tỉ lệ báo sai **không cao hơn** chữ "ma", và tỉ lệ đúng **không thấp hơn** "ma" quá 10 điểm.

| Chữ | Báo sai | Tỉ lệ đúng | Kết luận trong app |
|---|---|---|---|
| ma | 0% | 25% | Đã kiểm chứng |
| na, va, me | 0% | 50–63% | **Đã kiểm chứng** (giấu từng người) |
| bo, hoa | 6% (1/16) | 50–56% | **Đang kiểm chứng**: cho luyện, Bé Lạc chỉ phát mẫu, không kết luận |

---

## 8. Sửa lỗi tần số lấy mẫu

Phát hiện khi thử bằng giọng thật: cùng một lượt đọc thu ở 44,1 kHz và 48 kHz cho kết quả khác nhau (19/32 lượt đổi kết quả), vì bộ trích cao độ dùng khung cố định theo số mẫu. Dữ liệu học đều 48 kHz, nhưng micro của một số máy chạy 44,1 kHz, và giọng thật mới lúc đầu cũng bị chuyển sang 44,1 kHz.
Đã sửa: app và mọi script đều đưa âm thanh về 48 kHz trước khi chấm (`src/services/audioResample.ts`); giọng thật được xử lý lại ở 48 kHz và dựng lại round 5. Kiểm tra trong trình duyệt: cùng một lượt đọc cho kết quả giống hệt nhau khi micro chạy 44,1 kHz, 48 kHz và khi tải file lên.

## 9. Hạ ngưỡng khen và tăng trọng số giọng thật

Khi thử bằng giọng thật, Bé Lạc hay dừng ở 45–67% và hiếm khi khen. Đã đo trước khi đổi (bỏ-một-giọng, round 5):

| Cách | Khi đọc ĐÚNG được khen | Khi đọc SAI bị khen nhầm | Báo sai phát âm đúng |
|---|---|---|---|
| Khen khi ≥ 7/9 (cũ) | 19% (giọng thật 31%) | 1,6% (giọng thật 0%) | 3/464 |
| **Khen khi ≥ 6/9 (mới)** | **26%** (giọng thật **40%**) | 3,0% (giọng thật 0,8%) | 3/464 |
| Khen khi ≥ 5/9 (không chọn) | 34% | 5,2% | 3/464 |

Giọng người thật tính 2 phiếu (giọng máy 1 phiếu): đoán đúng tăng (chữ giữ riêng 53% → 59%, giọng máy giữ riêng 44% → 47%), không làm tăng báo sai hay khen nhầm.

Kết quả sau khi đổi:

| Bộ kiểm tra | Khen trước → sau | Báo sai trước → sau | Chưa chắc trước → sau |
|---|---|---|---|
| 75 lượt giọng máy giữ riêng | 3 → 9 | 0 → 0 | 96% → 88% |
| Chữ giữ riêng bo, hoa (giọng thật) | 9 → 13 | 2 → 2 | 66% → 53% |
| Bộ file khó (891 lượt) | 43 → 91 | 4 → 4 | 628 → 580 |

Thêm:
- **Câu tiến độ:** khi chưa chắc nhưng thanh dẫn đầu trùng thanh đang luyện, Bé Lạc nói "nghe gần giống thanh … rồi (56%, cần 60%). Đọc thêm 1 lần nữa nhé!". Thanh dẫn đầu khác thì không nói gì thêm (không gợi ý sai).
- **Gộp 2 lần chỉ dùng khi cần:** lần đọc tự đủ chắc thì kết luận ngay; chỉ khi chưa đủ mới gộp với lần trước.

## 10. Giới hạn

- "Chưa chắc" vẫn cao (khoảng 75–96% tùy bộ): đây là đánh đổi để báo sai gần bằng 0. Khi chưa chắc, người học vẫn được nghe mẫu, so giọng và mời đọc lại.
- Chữ giữ riêng dùng cùng người đọc với dữ liệu học; chưa có kiểm tra người thật hoàn toàn mới (sẽ làm sau).
- Giọng thật (giấu từng người) vẫn chỉ được khen khoảng 1/3 số lượt (15/48); phần lớn là "chưa chắc".
- Mỗi chữ mới mới có 1 lần đọc mỗi người; thanh hỏi chỉ có 1 người đọc.
- Giọng mẫu của chữ mới là bản thu của học sinh (bạn Hà), cần cô xác nhận hoặc thay bằng giọng giáo viên.
- App chỉ chấm thanh điệu, chưa kiểm tra phụ âm và vần.
