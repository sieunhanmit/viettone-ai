# Kiểm thử file khó (tự tạo từ lượt đọc thật)

99 lượt đọc trong data/test (giọng máy giữ riêng + giọng người thật), mỗi lượt tạo 9 phiên bản, chạy đúng luồng của app.
Mọi file đều là phát âm đúng thanh mục tiêu, nên "Báo sai" là lỗi cần tránh.

Trước: báo "sai" khi ≥ 6/9 phiếu, không xét tiếng ồn. Sau: báo "sai" khi ≥ 9/9 phiếu, cần SNR ≥ 15 dB.

Mỗi ô: trước → sau.

| Loại file khó | Số lượt | SNR trung vị | Khen đúng (1a) | **Báo sai (1b)** | Chưa chắc (2) | Chưa nghe rõ (3) |
|---|---|---|---|---|---|---|
| Đọc rõ | 99 | 60 dB | 8 → 8 | **4 → 0** | 87 → 91 | 0 → 0 |
| Đọc nhỏ (×0,2) | 99 | 60 dB | 8 → 8 | **5 → 0** | 70 → 75 | 16 → 16 |
| Rất nhỏ, xa micro (×0,03 + nhiễu) | 99 | 0 dB | 0 → 0 | **0 → 0** | 0 → 0 | 99 → 99 |
| Tiếng quạt nhẹ (SNR 20 dB) | 99 | 25 dB | 9 → 9 | **3 → 0** | 87 → 90 | 0 → 0 |
| Tiếng quạt vừa (SNR 10 dB) | 99 | 16 dB | 8 → 6 | **3 → 0** | 88 → 93 | 0 → 0 |
| Tiếng quạt to (SNR 5 dB) | 99 | 12 dB | 7 → 0 | **1 → 0** | 89 → 97 | 2 → 2 |
| Người nói chuyện phía sau (−10 dB) | 99 | 60 dB | 12 → 12 | **18 → 1** | 69 → 86 | 0 → 0 |
| Đọc nhanh (×0,7 thời lượng) | 99 | 60 dB | 5 → 5 | **3 → 1** | 91 → 93 | 0 → 0 |
| Không nói gì (nhiễu nền nhỏ) | 99 | 0 dB | 0 → 0 | **0 → 0** | 0 → 0 | 99 → 99 |
| **Tổng** | 891 | | 57 → 48 | **37 → 2** | 581 → 625 | 216 → 216 |
