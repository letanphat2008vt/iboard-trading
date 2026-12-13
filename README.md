# iBoard Paper Trading Simulator (Sàn HOSE — Chuẩn SSI iBoard)

Ứng dụng web giao dịch chứng khoán ảo (Paper Trading) dành cho nhà đầu tư Việt Nam, thiết kế theo giao diện **SSI iBoard Dark Mode** mật độ cao, đồng bộ **dữ liệu giá & sổ lệnh thật từ SSI** và tuân thủ chặt chẽ quy định khớp lệnh **sàn HOSE**.

## Tính năng nổi bật

1. **Giao diện & Hệ màu chuẩn chứng khoán Việt Nam (SSI iBoard)**
   - Hệ màu chính xác: **Trần (`#d946ef`)**, **Sàn (`#06b6d4`)**, **Tham chiếu (`#facc15`)**, **Tăng (`#22c55e`)**, **Giảm (`#ef4444`)**.
   - **Thanh chỉ số (Header Ticker)**: `VN-INDEX`, `VN30`, `HNX-INDEX`, `UPCOM` kèm điểm số, biến động, GTGD, độ rộng thị trường, sparkline, đồng hồ ICT và trạng thái phiên (`Đang giao dịch` / `Nghỉ trưa` / `Đóng cửa` / `Mô phỏng ngoài giờ`).
   - **Bảng giá điện tử (Price Board)**: Đủ 3 bước giá Mua (Giá/KL 3-2-1), Khớp lệnh (Giá, KL, +/-, %), 3 bước giá Bán (Giá/KL 1-2-3), Tổng KL, Cao, Thấp. Hỗ trợ rổ `VN30`, các nhóm ngành, tìm kiếm toàn bộ ~400+ mã HOSE, hiệu ứng nháy màu (**flash highlight**) khi giá/KL đổi, và **click trực tiếp vào bước giá** để điền nhanh vào phiếu lệnh.
   - **Biểu đồ kỹ thuật (TradingView Lightweight Charts)**: Biểu đồ nến + Volume, khung thời gian `1m`, `5m`, `15m`, `1H`, `1D`, tích hợp chỉ báo `MA20`, `MA50`, `RSI(14)`, `MACD(12,26,9)`.

2. **Dữ liệu thị trường thật & Chế độ luyện tập ngoài giờ**
   - **Backend Proxy (`server/`)**: Node.js Express + WebSocket (`ws`) kết nối trực tiếp tới nguồn dữ liệu thật SSI iBoard (tránh CORS), đẩy dữ liệu bảng giá, chỉ số và lịch sử nến real-time về Frontend.
   - **Chế độ mô phỏng ngoài giờ**: Lấy giá đóng cửa thật gần nhất từ SSI làm gốc, chạy thuật toán tạo biến động giá & độ sâu sổ lệnh thực tế (tuân thủ biên độ ±7% và bước giá 10/50/100đ) để bạn luyện tập vào buổi tối hoặc cuối tuần.

3. **Logic khớp lệnh chuẩn sàn HOSE**
   - Tùy chỉnh số vốn ảo ban đầu bất kỳ (10 triệu, 50 triệu, 100 triệu, 500 triệu, 1 tỷ...), nạp thêm tiền ảo, hoặc Reset tài khoản.
   - Biên độ ±7% (không cho đặt ngoài Trần/Sàn), lô chẵn bội số **100 CP**, bước giá HOSE (**10đ** `< 10,000đ`, **50đ** `10,000đ–49,950đ`, **100đ** `>= 50,000đ`).
   - Hỗ trợ lệnh `LO`, `MP`, `ATO`, `ATC`. Lệnh Mua `LO` khớp khi giá đặt `>= Giá Bán 1`; Bán `LO` khớp khi giá đặt `<= Giá Mua 1`; hỗ trợ **Sửa lệnh** và **Hủy lệnh** chờ khớp.
   - **Chu kỳ thanh toán T+2.5** (bật/tắt trong Cài đặt): Theo dõi rõ KL `Khả dụng` vs `Chờ về (T0 / T1 / T2)` kèm nút `+1 ngày GD (T+)` để thực hành swing trading ngoài giờ.
   - Phí giao dịch mặc định `0.15%` (tùy chỉnh được) và Thuế TNCN `0.10%` khi bán.

4. **Rèn luyện Tâm lý Giao dịch (Trading Psychology)**
   - Thanh **NAV & Tổng Lãi/Lỗ** nhảy số liên tục theo từng nhịp giá thị trường.
   - **Nhật ký cảm xúc (Emotion & Reason Tag)** trước mỗi lần xác nhận lệnh kèm cảnh báo khi chọn cảm xúc rủi ro (`FOMO`, `Cay cú muốn gỡ`, `Tham lam`...).
   - **Trang Thống kê Hiệu suất**: Biểu đồ **Equity Curve (%) vs VN-INDEX (%)**, Win Rate, Max Drawdown, Profit Factor, và báo cáo trực quan chỉ rõ **trạng thái tâm lý nào khiến bạn mất nhiều tiền nhất**.

---

## Cấu trúc thư mục

```text
├── package.json            # Script chạy song song Backend + Frontend
├── server/                 # Backend Market Data Proxy + WebSocket (Express + ws)
│   ├── index.js            # REST API + WebSocket /ws/market
│   ├── marketProviders.js  # Lấy dữ liệu thật từ SSI iBoard (VN30, HOSE, Indices, Candles)
│   ├── hoseRules.js        # Luật bước giá, biên độ +/-7%, khung giờ phiên HOSE
│   ├── simulatorEngine.js  # Engine mô phỏng ngoài giờ bám giá đóng cửa thật
│   └── seedData.js         # Dữ liệu dự phòng khi mất kết nối mạng
└── client/                 # Frontend React + TypeScript + Tailwind CSS (Vite)
    └── src/
        ├── services/       # MarketDataService (WS + REST) & StorageService (LocalStorage)
        ├── store/          # Engine khớp lệnh ảo, tính NAV real-time, T+2.5
        ├── utils/          # Luật HOSE, tính MA20/MA50/RSI/MACD
        └── components/     # HeaderTicker, PriceBoard, TechnicalChart, OrderPanel, PortfolioTabs, AnalyticsModal...
```

---

## Hướng dẫn cài đặt & Chạy trên máy cá nhân

### Yêu cầu
- **Node.js >= 18** (khuyến nghị LTS v20/v22).

### Bước 1: Cài đặt thư viện cho cả Backend và Frontend
Mở terminal tại thư mục gốc của dự án và chạy:

```bash
npm run install:all
```

### Bước 2: Chạy ứng dụng (Backend + Frontend cùng lúc)
```bash
npm run dev
```

Hoặc chạy riêng từng phần ở 2 cửa sổ terminal:
- **Backend Proxy & WebSocket** (cổng `4000`):
  ```bash
  npm run dev:server
  ```
- **Frontend React + Vite** (cổng `5173`):
  ```bash
  npm run dev:client
  ```

Sau đó mở trình duyệt tại địa chỉ: **http://localhost:5173**

> **Lưu ý:** Dữ liệu tài khoản ảo (số dư, danh mục, sổ lệnh, nhật ký tâm lý) được lưu tự động trong `localStorage` của trình duyệt và hỗ trợ **Xuất / Nhập file sao lưu (.json)** trong mục **Tài khoản** để đồng bộ sang máy khác.

---

## Triển khai lên Internet để mở ở bất kỳ máy nào (24/7)

Ứng dụng đã được cấu hình chạy **gộp 1 server Node.js duy nhất** (`server/index.js` tự phục vụ cả giao diện React từ `client/dist`, REST API và WebSocket `/ws/market`).

### Cách 1: Deploy miễn phí lên Render.com (Khuyên dùng — chạy 24/7)
1. Tạo 1 repository trên **GitHub** và đẩy toàn bộ thư mục dự án lên đó.
2. Đăng nhập [render.com](https://render.com) bằng GitHub → Chọn **New +** → **Blueprint** (hoặc **Web Service**) và chọn repo vừa tạo.
3. Render sẽ tự đọc file `render.yaml` (`Build Command: npm run build:prod`, `Start Command: npm start`, vùng Singapore).
4. Sau ~2 phút, bạn sẽ có đường link cố định dạng `https://iboard-hose-paper-trading.onrender.com` — mở được trên mọi máy tính, điện thoại, ở bất kỳ đâu!

### Cách 2: Chạy chế độ Production trên máy hiện tại (mở được từ điện thoại / máy khác cùng Wi-Fi)
```bash
npm run build
npm start
```
Server sẽ tự in ra địa chỉ LAN dạng `http://192.168.x.x:4000` để điện thoại hoặc laptop cùng mạng Wi-Fi truy cập trực tiếp.

### Cách 3: Deploy bằng Docker (Koyeb / Railway / Fly.io / VPS)
Dự án đã có sẵn `Dockerfile` tối ưu multi-stage — chỉ cần kết nối repo hoặc chạy:
```bash
docker build -t iboard-sim .
docker run -p 4000:4000 iboard-sim
```
