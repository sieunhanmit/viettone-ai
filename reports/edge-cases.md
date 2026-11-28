# Kiểm thử file khó (tự tạo từ lượt đọc thật)

99 lượt đọc trong data/test (giọng máy giữ riêng + giọng người thật), mỗi lượt tạo 9 phiên bản, chạy đúng luồng của app.
Mọi file đều là phát âm đúng thanh mục tiêu, nên "Báo sai" là lỗi cần tránh.

Trước: báo "sai" khi ≥ 5/9 phiếu, không xét tiếng ồn. Sau: báo "sai" khi ≥ 9/9 phiếu, cần SNR ≥ 15 dB.

Mỗi ô: trước → sau.

| Loại file khó | Số lượt | SNR trung vị | Khen đúng (1a) | **Báo sai (1b)** | Chưa chắc (2) | Chưa nghe rõ (3) |
|---|---|---|---|---|---|---|
| Đọc rõ | 99 | 60 dB | 17 → 17 | **17 → 0** | 65 → 82 | 0 → 0 |
| Đọc nhỏ (×0,2) | 99 | 60 dB | 14 → 14 | **16 → 0** | 53 → 69 | 16 → 16 |
| Rất nhỏ, xa micro (×0,03 + nhiễu) | 99 | 0 dB | 0 → 0 | **0 → 0** | 0 → 0 | 99 → 99 |
| Tiếng quạt nhẹ (SNR 20 dB) | 99 | 25 dB | 15 → 15 | **13 → 0** | 71 → 84 | 0 → 0 |
| Tiếng quạt vừa (SNR 10 dB) | 99 | 16 dB | 14 → 12 | **13 → 0** | 72 → 87 | 0 → 0 |
| Tiếng quạt to (SNR 5 dB) | 99 | 12 dB | 12 → 0 | **10 → 0** | 75 → 97 | 2 → 2 |
| Người nói chuyện phía sau (−10 dB) | 99 | 60 dB | 17 → 17 | **32 → 3** | 50 → 79 | 0 → 0 |
| Đọc nhanh (×0,7 thời lượng) | 99 | 60 dB | 16 → 16 | **14 → 1** | 69 → 82 | 0 → 0 |
| Không nói gì (nhiễu nền nhỏ) | 99 | 0 dB | 0 → 0 | **0 → 0** | 0 → 0 | 99 → 99 |
| **Tổng** | 891 | | 105 → 91 | **115 → 4** | 455 → 580 | 216 → 216 |
