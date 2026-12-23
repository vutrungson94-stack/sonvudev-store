# GTest — đề xuất bảng giá theo ma trận 2 trục (23/12/2026)

> **ĐÃ ĐƯỢC CHỦ SHOP DUYỆT VÀ NIÊM YẾT 23/12/2026** ("tôi chấp nhận bảng giá đề xuất
> của bạn"): 17 SKU GTest đang live trên sonvudev.com (9 SKU cũ giữ giá + 8 SKU mới
> `gtest-personal-full-*`, `gtest-business-core-*`). Đây là bảng giá chính thức, mọi
> thay đổi sau này cần chủ shop duyệt lại.

## Ma trận quyền lợi (2 trục độc lập)

| Tập tính năng \ Phạm vi máy | **1 máy (gắn máy, mang đi mọi nơi)** | **Nhiều máy (không gắn máy, trong tổ chức)** |
|---|---|---|
| **Core** (cơ bản: 1 project, JSON/JUnit, hygiene/secret-scan, runtime smoke) | Cá nhân *(đang bán)* · Trial 30 ngày | **Doanh nghiệp** *(đề xuất thêm)* |
| **Full** (thêm HTML/SARIF, OTLP, workspace `-All`/`-Changed`, `-Parallel > 1`, plugin allowlist SHA-256) | **Cá nhân Full** *(đề xuất thêm)* | Doanh nghiệp Full *(đang bán)* |

Cả 4 ô đều **không yêu cầu quyền Admin, không phụ thuộc LAN/AD hay mạng cố định**;
khách cá nhân tự mua trên máy công ty mang về nhà dùng được mọi mạng.

## Đề xuất giá (VND, chưa áp dụng)

| SKU | Trục tính năng | Trục máy | 1 tháng | 3 tháng | 6 tháng | 12 tháng |
|---|---|---|---:|---:|---:|---:|
| `gtest-personal-*` *(đang niêm yết)* | Core | 1 máy | 49.000 | 129.000 | 239.000 | 399.000 |
| `gtest-personal-full-*` *(đề xuất)* | Full | 1 máy | **89.000** | **229.000** | **429.000** | **719.000** |
| `gtest-business-core-*` *(đề xuất)* | Core | nhiều máy | **79.000** | **209.000** | **389.000** | **659.000** |
| `gtest-company-*` *(đang niêm yết)* | Full | nhiều máy | 129.000 | 349.000 | 649.000 | 1.099.000 |

Lập luận:
- **Cá nhân Full < Doanh nghiệp Full** (89k < 129k ở 1 tháng): trả thêm ~40k cho full tính năng trên đúng 1 máy, rẻ hơn gói nhiều máy; không bắt cá nhân phải mang tên "Công ty".
- **Doanh nghiệp < Doanh nghiệp Full** (79k < 129k): công ty nhiều máy nhưng không cần full chỉ trả cho quyền triển khai nhiều máy, không bị mua dư tính năng.
- Cả hai ô mới đều **cao hơn Cá nhân Core** (49k) và thấp hơn Doanh nghiệp Full, nên không có đường "mua rẻ hơn mà được nhiều hơn"; thứ tự tăng dần đúng 4 góc ma trận.
- Tỷ lệ giữa các mốc 1/3/6/12 tháng đi theo cấu trúc bảng hiện tại (~2,6× / ~4,9× / ~8,2× cho 1 tháng).

## Trạng thái kỹ thuật

Code đã sẵn sàng cho cả 4 ô, không cần đổi kiến trúc:
- `src/license.js`: payload ký mang `scope` (`single`/`company`) và `features` (`core`/`full`) thành hai claim độc lập; `POST /api/license/activate` trả `features`; key cũ không có `features` vẫn giữ nghĩa cũ (Cá nhân = Core, Công ty = Full).
- `GTest/Services/License.cs` + `Services/Editions.cs`: đọc `features` để áp Core/Full, `scope` để gắn 1 máy hay không; `edition=owner` vẫn Full để chạy dogfood.
- Kiểm chứng: 168 file test store xanh (thêm test 4 ô ma trận), 256 test GTest xanh (test âm tính mọi ranh giới).

Đã niêm yết 23/12/2026: 8 SKU mới (`gtest-personal-full-1m/3m/6m/12m`, `gtest-business-core-1m/3m/6m/12m`) trong `data/products.json` (name/SEO VI+EN, ảnh 1200×630 + 1200×1200, AI summaries 7 ngôn ngữ, itemGroupId=`gtest`), `ops:catalog:apply` xong và kiểm chứng `/api/products` live: 17 SKU GTest đúng giá. Nhóm Core dùng tính năng cơ bản (6 dòng), Full dùng đủ (9 dòng), Trial 5 dòng.
