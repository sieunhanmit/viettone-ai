# Minh chứng kiểm thử nhận diện thanh điệu

Bộ kiểm thử không dùng để huấn luyện: 24 lượt giọng người thật (1 người, chưa có trong dữ liệu học) và 75 lượt của 3 giọng máy giữ riêng. Nhãn thật lấy từ thư mục; nhãn AI do mô hình trả về. “Trước cải tiến” = mô hình F0 v1, “sau cải tiến” = F0 v2 (đang dùng trong app). Nhật ký đầy đủ: `nhat-ky-kiem-thu.csv`.

## 1. Ma trận nhầm lẫn và tỷ lệ đúng theo thanh (sau cải tiến, v2)

**Người thật (người mới)** (24 lượt)

| Nhãn thật ↓ / AI đoán → | Ngang | Sắc | Huyền | Hỏi | Ngã | Nặng | Nền | Tỷ lệ đúng |
|---|---|---|---|---|---|---|---|---|
| Ngang | **5** | · | · | · | · | · | · | 5/5 = 100% |
| Sắc | · | **1** | · | 2 | · | · | · | 1/3 = 33% |
| Huyền | 1 | · | **1** | · | · | 1 | · | 1/3 = 33% |
| Hỏi | · | · | · | **0** | 3 | · | · | 0/3 = 0% |
| Ngã | · | 2 | · | 2 | **2** | · | · | 2/6 = 33% |
| Nặng | · | 1 | 1 | · | · | **2** | · | 2/4 = 50% |

Tỷ lệ đúng chung: 11/24 = 46% (khoảng tin cậy 95%: 28–65%). Ô in đậm trên đường chéo là số lượt đúng; “·” là 0.

**Giọng máy giữ riêng** (75 lượt)

| Nhãn thật ↓ / AI đoán → | Ngang | Sắc | Huyền | Hỏi | Ngã | Nặng | Nền | Tỷ lệ đúng |
|---|---|---|---|---|---|---|---|---|
| Ngang | **9** | · | 1 | 2 | · | 1 | · | 9/13 = 69% |
| Sắc | 1 | **10** | · | 1 | 1 | · | · | 10/13 = 77% |
| Huyền | 2 | · | **4** | 3 | · | 4 | · | 4/13 = 31% |
| Hỏi | 1 | 1 | 2 | **5** | · | 2 | · | 5/11 = 45% |
| Ngã | · | 9 | · | 2 | **2** | 1 | · | 2/14 = 14% |
| Nặng | 3 | · | 3 | 2 | · | **3** | · | 3/11 = 27% |

Tỷ lệ đúng chung: 33/75 = 44% (khoảng tin cậy 95%: 33–55%). Ô in đậm trên đường chéo là số lượt đúng; “·” là 0.

**Gộp cả hai bộ** (99 lượt)

| Nhãn thật ↓ / AI đoán → | Ngang | Sắc | Huyền | Hỏi | Ngã | Nặng | Nền | Tỷ lệ đúng |
|---|---|---|---|---|---|---|---|---|
| Ngang | **14** | · | 1 | 2 | · | 1 | · | 14/18 = 78% |
| Sắc | 1 | **11** | · | 3 | 1 | · | · | 11/16 = 69% |
| Huyền | 3 | · | **5** | 3 | · | 5 | · | 5/16 = 31% |
| Hỏi | 1 | 1 | 2 | **5** | 3 | 2 | · | 5/14 = 36% |
| Ngã | · | 11 | · | 4 | **4** | 1 | · | 4/20 = 20% |
| Nặng | 3 | 1 | 4 | 2 | · | **5** | · | 5/15 = 33% |

Tỷ lệ đúng chung: 44/99 = 44% (khoảng tin cậy 95%: 35–54%). Ô in đậm trên đường chéo là số lượt đúng; “·” là 0.

## 2. Cặp thanh hay bị nhầm nhất (v2)

- **Người thật (người mới):** hỏi → ngã (3 lượt), ngã → hỏi (2 lượt), ngã → sắc (2 lượt), sắc → hỏi (2 lượt)
- **Giọng máy giữ riêng:** ngã → sắc (9 lượt), huyền → nặng (4 lượt), huyền → hỏi (3 lượt), nặng → ngang (3 lượt)
- **Gộp cả hai bộ:** ngã → sắc (11 lượt), huyền → nặng (5 lượt), ngã → hỏi (4 lượt), nặng → huyền (4 lượt)

## 3. So sánh trước/sau trên cùng bộ kiểm thử

**Người thật (người mới)**

| Chỉ số (trên cùng tập kiểm thử) | Trước cải tiến (v1) | Sau cải tiến (v2) |
|---|---|---|
| Tỷ lệ đúng chung | 7/24 = 29% | 11/24 = 46% |
| Tỷ lệ đúng thanh hỏi | 1/3 = 33% | 0/3 = 0% |
| Tỷ lệ đúng thanh ngã | 2/6 = 33% | 2/6 = 33% |
| Tỷ lệ báo sai một phát âm đúng | 3/24 = 12% | 2/24 = 8% |
| Tỷ lệ lượt trả lời “chưa chắc” | 18/24 = 75% | 18/24 = 75% |

So từng lượt: 2 lượt chỉ v1 đúng, 6 lượt chỉ v2 đúng.

**Giọng máy giữ riêng**

| Chỉ số (trên cùng tập kiểm thử) | Trước cải tiến (v1) | Sau cải tiến (v2) |
|---|---|---|
| Tỷ lệ đúng chung | 37/75 = 49% | 33/75 = 44% |
| Tỷ lệ đúng thanh hỏi | 2/11 = 18% | 5/11 = 45% |
| Tỷ lệ đúng thanh ngã | 6/14 = 43% | 2/14 = 14% |
| Tỷ lệ báo sai một phát âm đúng | 15/75 = 20% | 2/75 = 3% |
| Tỷ lệ lượt trả lời “chưa chắc” | 51/75 = 68% | 69/75 = 92% |

So từng lượt: 13 lượt chỉ v1 đúng, 9 lượt chỉ v2 đúng.

**Gộp cả hai bộ**

| Chỉ số (trên cùng tập kiểm thử) | Trước cải tiến (v1) | Sau cải tiến (v2) |
|---|---|---|
| Tỷ lệ đúng chung | 44/99 = 44% | 44/99 = 44% |
| Tỷ lệ đúng thanh hỏi | 3/14 = 21% | 5/14 = 36% |
| Tỷ lệ đúng thanh ngã | 8/20 = 40% | 4/20 = 20% |
| Tỷ lệ báo sai một phát âm đúng | 18/99 = 18% | 4/99 = 4% |
| Tỷ lệ lượt trả lời “chưa chắc” | 69/99 = 70% | 87/99 = 88% |

So từng lượt: 15 lượt chỉ v1 đúng, 15 lượt chỉ v2 đúng.

Định nghĩa: “báo sai một phát âm đúng” = người học đọc đúng thanh mục tiêu nhưng app khẳng định “nghe giống thanh khác” (huy hiệu “Gợi ý cải thiện”). “Chưa chắc” = huy hiệu “Chưa đủ chắc chắn” hoặc “Cần lắng nghe kỹ hơn”. Mọi file kiểm thử được coi là phát âm đúng thanh của thư mục chứa nó.

## 4. Tác dụng của bổ sung dữ liệu (round 3 → round 4, cùng phương pháp v2)

Dựng cùng mô hình v2 từ round 3 (296 mẫu, 19 giọng) và từ round 4 (416 mẫu, 23 giọng: thêm 4 giọng miền Trung), chấm trên cùng bộ kiểm thử. Lưu ý: mỗi lần dựng tự chọn tham số trên dữ liệu học của nó (round 3: thời lượng 2, độ dốc 0,5; round 4: thời lượng 1, độ dốc 0), nên chênh lệch không hoàn toàn chỉ do dữ liệu.

| Chỉ số (trên cùng tập kiểm thử) | Round 3 | Round 4 (+4 giọng Trung) |
|---|---|---|
| Tỷ lệ đúng – người thật (người mới) | 7/24 = 29% | 11/24 = 46% |
| Tỷ lệ đúng – giọng máy giữ riêng | 32/75 = 43% | 33/75 = 44% |
| Tỷ lệ đúng thanh hỏi (gộp) | 6/14 = 43% | 5/14 = 36% |
| Tỷ lệ đúng thanh ngã (gộp) | 2/20 = 10% | 4/20 = 20% |
| Tỷ lệ báo sai một phát âm đúng (gộp) | 1/99 = 1% | 4/99 = 4% |
| Tỷ lệ lượt trả lời “chưa chắc” (gộp) | 94/99 = 95% | 87/99 = 88% |

Mọi chênh lệch đều nằm trong sai số thống kê; bộ người thật chỉ có 24 lượt.
